'use strict';
// Hub Home: rosto vivo. A bolinha olha para o cursor e muda de expressão:
//   cursor perto → atenta (olhos um pouco maiores) · em cima → feliz · clique → aperta · arrastando → surpresa
//   3 min sem mexer → sonolenta · aviso chegando → pulinho.
// A posição do cursor vem do Windows (cursor_pos) num ritmo que se adapta, para gastar quase nada:
//   cursor mexendo perto da bolinha → ~15 vezes por segundo · longe → 4 · parado → 1 a cada 1,5 s
//   painel aberto, janela escondida ou jogo → para de perguntar e confere de novo a cada 3 s.
// Só com "Rosto vivo" ligado em Configurações → Recursos. Quem pede menos movimento no Windows recebe só as expressões.
//
// Também cuida do que é contínuo na bolinha, para ela não gastar nada parada: os anéis e o halo só giram "acordados"
// (cursor perto, mouse em cima, aviso chegando) e o piscar é uma piscada curta a cada 3 a 7 s, por timer.

window.RostoVivo = (() => {
  const PERTO = 260, LONGE = 700, SONO_MS = 3 * 60_000;
  /** intervalos (ms) de cada situação */
  const RITMO = { perto: 66, longe: 250, parado: 1500, pausado: 3000 };
  let timer = 0, ligado = false, ultimoX = null, ultimoY = null, paradoDesde = Date.now(), segurando = false;
  let ultimaExp = null, ultimoOlhar = '', avisoAte = 0, emCima = false;
  const svg = () => $('#rosto');
  const menosMovimento = matchMedia('(prefers-reduced-motion: reduce)');

  /** troca a expressão (uma por vez): '', 'atento', 'feliz', 'aperta', 'surpreso', 'sono' */
  function expressao(nome) {
    if (nome !== ultimaExp) {
      ultimaExp = nome;
      const s = svg();
      for (const c of ['atento', 'feliz', 'aperta', 'surpreso', 'sono']) s.classList.toggle(`exp-${c}`, c === nome);
    }
    marcarAcordado();
  }

  /** anéis e halo andam só com a bolinha acordada: cursor perto (alguma expressão), mouse em cima ou aviso recente */
  function marcarAcordado() {
    const acordado = emCima || Date.now() < avisoAte || (!!ultimaExp && ultimaExp !== 'sono');
    svg().classList.toggle('acordado', acordado);
  }

  /** piscada curta a cada 3 a 7 s (só com a bolinha à vista e acordada para piscar) */
  function agendarPiscada() {
    setTimeout(() => {
      const s = svg();
      if (estado.modo === 'bolha' && !document.hidden && !document.documentElement.classList.contains('jogando') && ultimaExp !== 'sono') {
        s.classList.add('piscando');
        setTimeout(() => s.classList.remove('piscando'), 260);
      }
      agendarPiscada();
    }, 3000 + Math.random() * 4000);
  }

  /** desloca o olhar até 2,6 unidades (de 64) na direção do cursor; no rosto em pixel, de um pixel inteiro */
  function olharPara(dx, dy, dist) {
    const s = svg();
    if (menosMovimento.matches) { s.style.setProperty('--ox', '0px'); s.style.setProperty('--oy', '0px'); return; }
    const forca = Math.min(1, dist / 220);
    const ang = Math.atan2(dy, dx);
    let ox = Math.cos(ang) * 2.6 * forca, oy = Math.sin(ang) * 2 * forca;
    if (s.classList.contains('px')) { ox = Math.round(ox / 2.6) * 4; oy = Math.round(oy / 2) * 4; }
    // só mexe no estilo quando o olhar muda de verdade (menos trabalho de desenho)
    const chave = `${ox.toFixed(1)},${oy.toFixed(1)}`;
    if (chave === ultimoOlhar) return;
    ultimoOlhar = chave;
    s.style.setProperty('--ox', `${ox.toFixed(2)}px`);
    s.style.setProperty('--oy', `${oy.toFixed(2)}px`);
  }

  /** um passo: lê o cursor, calcula a distância até o centro da bolinha, escolhe olhar e expressão e devolve
   *  quanto esperar até o próximo */
  async function passo() {
    if (estado.modo !== 'bolha' || document.hidden || document.documentElement.classList.contains('jogando') || !estado.bolhaPos) return RITMO.pausado;
    const [x, y] = await invoke('cursor_pos').catch(() => [0, 0]);
    const mexeu = x !== ultimoX || y !== ultimoY;
    if (mexeu) { paradoDesde = Date.now(); ultimoX = x; ultimoY = y; }
    const r = svg().getBoundingClientRect(), k = devicePixelRatio;
    const cx = estado.bolhaPos.x + (r.left + r.width / 2) * k, cy = estado.bolhaPos.y + (r.top + r.height / 2) * k;
    const dx = x - cx, dy = y - cy, dist = Math.hypot(dx, dy) / k;
    olharPara(dx, dy, dist);
    if (!segurando) {
      const dentro = dist < r.width / 2;
      expressao(Date.now() - paradoDesde > SONO_MS ? 'sono' : dentro ? 'feliz' : dist < PERTO ? 'atento' : '');
    }
    if (segurando) return RITMO.perto;
    if (!mexeu) return Date.now() - paradoDesde > 2000 ? RITMO.parado : RITMO.longe;
    return dist > LONGE ? RITMO.longe : RITMO.perto;
  }

  /** laço com setTimeout (não setInterval): o próximo passo só começa depois do anterior, no ritmo que ele pediu */
  let rodando = false;
  async function laco() {
    if (!ligado || rodando) return; // um passo já em andamento agenda o próximo sozinho
    rodando = true;
    const espera = await passo().catch(() => RITMO.pausado);
    rodando = false;
    clearTimeout(timer);
    if (ligado) timer = setTimeout(laco, espera);
  }

  /** um pulinho quando chega aviso (fica só a expressão se o Windows pede menos movimento) */
  function pular() {
    const b = $('#bolha');
    paradoDesde = Date.now();
    // os anéis giram por alguns segundos quando chega aviso
    avisoAte = Date.now() + 6000;
    marcarAcordado();
    setTimeout(marcarAcordado, 6100);
    if (menosMovimento.matches) return;
    b.classList.remove('pula'); void b.offsetWidth; b.classList.add('pula');
    setTimeout(() => b.classList.remove('pula'), 700);
  }

  /** liga ou desliga conforme R().rostoVivo (chamado ao iniciar e ao mudar a opção) */
  function aplicar() {
    clearTimeout(timer); timer = 0;
    ligado = !!R().rostoVivo && NO_APP;
    if (!ligado) { expressao(''); olharPara(0, 0, 0); return; }
    laco();
  }

  /** acorda o laço na hora (a bolinha voltou, o mouse entrou nela) em vez de esperar o passo lento */
  function acordar() {
    if (!ligado) return;
    clearTimeout(timer);
    laco();
  }

  function iniciar() {
    const b = $('#bolha');
    b.addEventListener('pointerdown', (e) => { if (e.button === 0 && R().rostoVivo) { segurando = true; expressao('aperta'); } });
    b.addEventListener('pointermove', (e) => { if (segurando && e.buttons === 1) expressao('surpreso'); });
    const soltar = () => { if (!segurando) return; segurando = false; expressao('feliz'); paradoDesde = Date.now(); };
    b.addEventListener('pointerup', soltar);
    b.addEventListener('pointerenter', () => { emCima = true; marcarAcordado(); acordar(); });
    b.addEventListener('pointerleave', () => { emCima = false; marcarAcordado(); });
    document.addEventListener('visibilitychange', acordar);
    b.addEventListener('pointercancel', soltar);
    // o arrasto do Windows engole o pointerup: o fim do movimento da janela também solta
    if (NO_APP) W.onMoved(() => { if (segurando) { clearTimeout(iniciar.t); iniciar.t = setTimeout(soltar, 250); } });
    aplicar();
    agendarPiscada();
  }

  return { iniciar, aplicar, pular, acordar };
})();
