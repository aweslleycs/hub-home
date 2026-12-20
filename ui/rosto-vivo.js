'use strict';
// Hub Home: rosto vivo. A bolinha olha para o cursor e muda de expressão:
//   cursor perto → atenta (olhos um pouco maiores) · em cima → feliz · clique → aperta · arrastando → surpresa
//   3 min sem mexer → sonolenta · aviso chegando → pulinho.
// A posição do cursor vem do Windows (cursor_pos), ~15 vezes por segundo, só com a bolinha à vista, fora de jogo e com
// "Rosto vivo" ligado em Configurações → Recursos. Quem pede menos movimento no Windows recebe só as expressões, sem o olhar.

window.RostoVivo = (() => {
  const FPS = 15, PERTO = 260, SONO_MS = 3 * 60_000;
  let timer = 0, ultimoX = null, ultimoY = null, paradoDesde = Date.now(), segurando = false;
  const svg = () => $('#rosto');
  const menosMovimento = matchMedia('(prefers-reduced-motion: reduce)');

  /** troca a expressão (uma por vez): '', 'atento', 'feliz', 'aperta', 'surpreso', 'sono' */
  function expressao(nome) {
    const s = svg();
    for (const c of ['atento', 'feliz', 'aperta', 'surpreso', 'sono']) s.classList.toggle(`exp-${c}`, c === nome);
  }

  /** desloca o olhar até 2,6 unidades (de 64) na direção do cursor; no rosto em pixel, de um pixel inteiro */
  function olharPara(dx, dy, dist) {
    const s = svg();
    if (menosMovimento.matches) { s.style.setProperty('--ox', '0px'); s.style.setProperty('--oy', '0px'); return; }
    const forca = Math.min(1, dist / 220);
    const ang = Math.atan2(dy, dx);
    let ox = Math.cos(ang) * 2.6 * forca, oy = Math.sin(ang) * 2 * forca;
    if (s.classList.contains('px')) { ox = Math.round(ox / 2.6) * 4; oy = Math.round(oy / 2) * 4; }
    s.style.setProperty('--ox', `${ox.toFixed(2)}px`);
    s.style.setProperty('--oy', `${oy.toFixed(2)}px`);
  }

  /** um passo: lê o cursor, calcula a distância até o centro da bolinha e escolhe olhar e expressão */
  async function passo() {
    if (estado.modo !== 'bolha' || document.hidden || document.documentElement.classList.contains('jogando') || !estado.bolhaPos) return;
    const [x, y] = await invoke('cursor_pos').catch(() => [0, 0]);
    if (x !== ultimoX || y !== ultimoY) { paradoDesde = Date.now(); ultimoX = x; ultimoY = y; }
    const r = svg().getBoundingClientRect(), k = devicePixelRatio;
    const cx = estado.bolhaPos.x + (r.left + r.width / 2) * k, cy = estado.bolhaPos.y + (r.top + r.height / 2) * k;
    const dx = x - cx, dy = y - cy, dist = Math.hypot(dx, dy) / k;
    olharPara(dx, dy, dist);
    if (segurando) return;
    const dentro = dist < r.width / 2;
    expressao(Date.now() - paradoDesde > SONO_MS ? 'sono' : dentro ? 'feliz' : dist < PERTO ? 'atento' : '');
  }

  /** um pulinho quando chega aviso (fica só a expressão se o Windows pede menos movimento) */
  function pular() {
    const b = $('#bolha');
    paradoDesde = Date.now();
    if (menosMovimento.matches) return;
    b.classList.remove('pula'); void b.offsetWidth; b.classList.add('pula');
    setTimeout(() => b.classList.remove('pula'), 700);
  }

  /** liga ou desliga conforme R().rostoVivo (chamado ao iniciar e ao mudar a opção) */
  function aplicar() {
    clearInterval(timer); timer = 0;
    const ligado = !!R().rostoVivo && NO_APP;
    if (!ligado) { expressao(''); olharPara(0, 0, 0); return; }
    timer = setInterval(passo, 1000 / FPS);
  }

  function iniciar() {
    const b = $('#bolha');
    b.addEventListener('pointerdown', (e) => { if (e.button === 0 && R().rostoVivo) { segurando = true; expressao('aperta'); } });
    b.addEventListener('pointermove', (e) => { if (segurando && e.buttons === 1) expressao('surpreso'); });
    const soltar = () => { if (!segurando) return; segurando = false; expressao('feliz'); paradoDesde = Date.now(); };
    b.addEventListener('pointerup', soltar);
    b.addEventListener('pointercancel', soltar);
    // o arrasto do Windows engole o pointerup: o fim do movimento da janela também solta
    if (NO_APP) W.onMoved(() => { if (segurando) { clearTimeout(iniciar.t); iniciar.t = setTimeout(soltar, 250); } });
    aplicar();
  }

  return { iniciar, aplicar, pular };
})();
