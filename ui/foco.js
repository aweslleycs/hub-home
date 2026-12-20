'use strict';
// Hub Home: Foco (pomodoro).
// - Começa pelo Início, pela paleta ou pelo chat ("foco 50 min"). Padrão 25 min de foco e 5 de pausa (Configurações).
// - Durante o foco, os avisos dos sites esperam (lembretes e agenda continuam chegando) e a bolinha ganha um anel
//   que se completa até o fim. O anel é redesenhado a cada 15 s: nada de animação contínua.
// - No fim, um balão oferece a pausa ou mais um foco; os avisos segurados saem juntos. Cada foco concluído vai para
//   o Histórico e conta no dia.
// O estado fica em dados.foco, então um foco atravessa o fechamento do Hub (ao abrir de novo, ele continua ou termina).

window.Foco = (() => {
  let timer = 0, relogio = 0;
  /** avisos de sites que chegaram durante o foco (já estão no Histórico) */
  let segurados = [];

  const f = () => (dados.foco ||= { tipo: null, fim: 0, min: 0, hoje: { dia: '', n: 0, min: 0 } });
  const cfg = () => R().foco;
  const ativo = () => f().tipo === 'foco' && f().fim > Date.now();
  const restante = () => Math.max(0, Math.ceil((f().fim - Date.now()) / 60000));

  function comecar(min = cfg().minutos, tipo = 'foco') {
    min = Math.min(240, Math.max(1, Math.round(min)));
    Object.assign(f(), { tipo, min, ini: Date.now(), fim: Date.now() + min * 60_000 });
    gravar();
    agendar();
    if (tipo === 'foco') aviso(`Foco de ${min} min: os avisos dos sites esperam até o fim`);
  }

  /** para antes da hora (sem contar como concluído) */
  function encerrar() {
    if (!f().tipo) return;
    Object.assign(f(), { tipo: null, fim: 0 });
    gravar();
    agendar();
    soltar();
  }

  function agendar() {
    clearTimeout(timer); clearInterval(relogio);
    timer = relogio = 0;
    const { tipo, fim } = f();
    if (tipo && fim <= Date.now()) return terminou();
    if (tipo) {
      // setTimeout aceita no máximo ~24 dias; o foco tem no máximo 4 h
      timer = setTimeout(terminou, fim - Date.now());
      relogio = setInterval(desenhar, 15_000);
    }
    desenhar();
  }

  /** anel da bolinha e linha do Início */
  function desenhar() {
    const { tipo, ini, fim } = f();
    const raiz = document.documentElement;
    raiz.classList.toggle('focando', tipo === 'foco');
    raiz.classList.toggle('pausando', tipo === 'pausa');
    if (tipo) raiz.style.setProperty('--foco-prog', Math.min(1, (Date.now() - ini) / (fim - ini)).toFixed(3));
    const estadoTxt = $('#c-foco-estado'), botao = $('#c-foco');
    if (!estadoTxt) return;
    const h = f().hoje;
    const hojeTxt = h.dia === new Date().toDateString() && h.n ? `Hoje: ${h.n} foco${h.n > 1 ? 's' : ''}, ${h.min} min` : '';
    estadoTxt.textContent = tipo === 'foco' ? `Foco: faltam ${restante()} min` : tipo === 'pausa' ? `Pausa: faltam ${restante()} min` : hojeTxt;
    botao.lastChild.textContent = tipo ? 'Encerrar' : `Foco ${cfg().minutos} min`;
    botao.title = tipo ? 'Encerrar agora' : 'Começar um foco (os avisos dos sites esperam até o fim)';
  }

  function terminou() {
    const { tipo, min } = f();
    Object.assign(f(), { tipo: null, fim: 0 });
    const simbolo = simboloDe('foco');
    if (tipo === 'foco') {
      const h = f().hoje, dia = new Date().toDateString();
      if (h.dia !== dia) Object.assign(h, { dia, n: 0, min: 0 });
      h.n++; h.min += min;
      window.Historico?.registrar({ tipo: 'foco', titulo: `Foco de ${min} min concluído`, corpo: `${h.n}º do dia, ${h.min} min no total` });
      const n = segurados.length;
      const extra = n ? (n === 1 ? ' Chegou 1 aviso enquanto isso.' : ` Chegaram ${n} avisos enquanto isso.`) : '';
      mostrarBalao({ id: 0, site: 'hub', nome: 'Foco', titulo: 'Foco concluído', corpo: `${min} min. Hora de uma pausa?${extra}`, simbolo, semHistorico: true,
        acoes: [{ rotulo: `Pausa de ${cfg().pausa} min`, evento: 'foco-pausa' }, { rotulo: `Mais ${min} min`, evento: 'foco-mais', dados: min }] });
    } else if (tipo === 'pausa') {
      mostrarBalao({ id: 0, site: 'hub', nome: 'Foco', titulo: 'Fim da pausa', corpo: 'Bora voltar?', simbolo, semHistorico: true, expira: 60_000,
        acoes: [{ rotulo: `Foco ${cfg().minutos} min`, evento: 'foco-mais' }] });
    }
    gravar();
    agendar();
    soltar();
  }

  /** chamado por mostrarBalao: durante o foco, aviso de site espera (devolve true se segurou) */
  function segurar(n) {
    if (!ativo() || n.site === 'hub' || n.durante_jogo) return false;
    segurados.push(n);
    return true;
  }

  /** até 3 avisos saem como vieram; mais que isso viram um balão só */
  function soltar() {
    const l = segurados;
    segurados = [];
    if (!l.length) return;
    if (l.length <= 3) return l.forEach((n) => mostrarBalao(n));
    const nomes = [...new Set(l.map((n) => n.nome))].join(', ');
    mostrarBalao({ id: 0, site: 'historico', nome: 'Foco', titulo: `${l.length} avisos durante o foco`, corpo: `De ${nomes}. Estão todos no Histórico.`, simbolo: simboloDe('sino'), semHistorico: true,
      acoes: [{ rotulo: 'Ver no Histórico', evento: 'abrir-historico' }] });
  }

  function iniciar() {
    $('#c-foco').onclick = () => (f().tipo ? encerrar() : comecar());
    registrarAcao('foco-pausa', () => comecar(cfg().pausa, 'pausa'));
    registrarAcao('foco-mais', (min) => comecar(min || cfg().minutos));
    registrarAcao('abrir-historico', () => abrirPagina('historico'));
    agendar();
  }

  return { iniciar, comecar, encerrar, segurar, ativo, desenhar };
})();
