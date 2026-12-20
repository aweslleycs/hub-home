'use strict';
// Hub Home: gravação de tela (a parte nativa está em src-tauri/src/gravar.rs).
// - Botão (Início, paleta, chat): abre a página Gravar tela, com as telas e as janelas abertas (ícone do programa);
//   clicou numa, o Hub recolhe e a gravação começa.
// - Tecla de atalho: grava a janela da frente, sem tirar o foco dela; apertar de novo para.
// - Gravando: ponto vermelho na bolinha e botão vermelho com o tempo no topo do painel (clique para parar).
// - Salvo: balão com Abrir e Mostrar na pasta; o vídeo também fica no Histórico.

window.Gravacao = (() => {
  let ativo = false, inicio = 0, relogio = 0;
  const cfg = () => R().gravacao;

  function aplicar() {
    if (NO_APP) invoke('gravar_config', { som: cfg().som, fps: cfg().fps }).catch(() => {});
  }

  /** botão: abre a lista de telas e janelas (ou para, se já estiver gravando) */
  async function comecar() {
    if (!NO_APP) return aviso('A gravação de tela funciona no app instalado.');
    if (ativo) return parar();
    await abrirPagina('gravar');
  }

  function parar() {
    if (NO_APP && ativo) invoke('gravar_alternar', { alvo: null }).catch(() => {});
  }

  /** escolheu na lista: o painel recolhe (para não aparecer no vídeo) e a gravação começa */
  async function gravarAlvo(o) {
    await recolher();
    invoke('gravar_alternar', { alvo: { tipo: o.tipo, id: o.id } }).catch((e) => aviso(String(e), true));
  }

  async function render() {
    const lista = $('#gr-lista');
    if (!NO_APP) { lista.replaceChildren(el('li', { class: 'vazio-casa', style: 'display:block' }, 'No app instalado, aqui aparecem as telas e as janelas abertas.')); return; }
    const opcoes = await invoke('gravar_opcoes').catch(() => []);
    const linha = (o) => {
      const fig = el('span', { class: 'gr-fig' }, icone(o.tipo === 'tela' ? 'monitor' : 'app'));
      if (o.exe) invoke('icone', { caminho: o.exe }).then((png) => { if (png) fig.replaceChildren(el('img', { src: src(png), alt: '' })); }).catch(() => {});
      const b = el('button', { type: 'button', class: 'gr-item' }, fig,
        el('span', { class: 'gr-txt' }, el('strong', {}, o.titulo), el('small', { class: 'nota' }, [o.detalhe, o.minimizada ? 'minimizada' : ''].filter(Boolean).join(' · '))));
      b.onclick = () => gravarAlvo(o);
      return el('li', {}, b);
    };
    const telas = opcoes.filter((o) => o.tipo === 'tela'), janelas = opcoes.filter((o) => o.tipo === 'janela');
    lista.replaceChildren(
      el('li', { class: 'hi-dia' }, telas.length > 1 ? 'Telas inteiras' : 'Tela inteira'), ...telas.map(linha),
      el('li', { class: 'hi-dia' }, 'Janelas abertas'), ...(janelas.length ? janelas.map(linha) : [el('li', { class: 'vazio-casa', style: 'display:block' }, 'Nenhuma janela aberta.')]));
    lista.querySelector('.gr-item')?.focus();
  }

  const duracao = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`);

  function marcar(sim) {
    ativo = sim;
    document.documentElement.classList.toggle('gravando', sim);
    const b = $('#b-gravando');
    b.hidden = !sim;
    clearInterval(relogio);
    if (!sim) return;
    inicio = Date.now();
    const tique = () => {
      const s = Math.floor((Date.now() - inicio) / 1000);
      b.lastChild.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    };
    tique();
    relogio = setInterval(tique, 1000);
  }

  function aoEvento(g) {
    const simbolo = simboloDe('gravar');
    const jogando = document.documentElement.classList.contains('jogando');
    if (g.estado === 'gravando') {
      marcar(true);
      const tecla = window.Config?.nomeTecla(R().teclas.gravar);
      mostrarBalao({ id: 0, site: 'hub', nome: 'Gravação', titulo: `Gravando ${g.nome || 'a tela'}`, simbolo, durante_jogo: true, expira: 4500, semHistorico: true,
        corpo: `${g.som ? 'Com o som do PC. ' : ''}Para parar: ${tecla ? `${tecla} ou ` : ''}o botão vermelho no topo do Hub.` });
    } else if (g.estado === 'salvo') {
      marcar(false);
      mostrarBalao({ id: 0, site: 'hub', nome: 'Gravação', tipo: 'gravacao', titulo: 'Gravação salva', corpo: `${duracao(g.segundos)} · Vídeos\\Hub Home`, simbolo, durante_jogo: jogando,
        arquivo: g.caminho, expira: jogando ? 6000 : 20_000,
        acoes: [{ rotulo: 'Abrir', evento: 'gravacao-abrir', dados: g.caminho }, { rotulo: 'Mostrar na pasta', evento: 'gravacao-pasta', dados: g.caminho }] });
    } else if (g.estado === 'erro') {
      marcar(false);
      mostrarBalao({ id: 0, site: 'hub', nome: 'Gravação', titulo: 'A gravação não deu certo', corpo: g.erro || '', simbolo, durante_jogo: jogando, semHistorico: true });
    }
    // 'cancelado': a pessoa fechou o seletor, nada a dizer
  }

  async function iniciar() {
    $('#c-gravar').onclick = comecar;
    $('#b-gravando').onclick = parar;
    $('#b-gr-voltar').onclick = voltarPagina;
    $('#b-gr-atualizar').onclick = render;
    registrarAcao('gravacao-abrir', (c) => invoke('abrir', { alvo: c }).catch((e) => aviso(String(e), true)));
    registrarAcao('gravacao-pasta', (c) => invoke('mostrar_na_pasta', { caminho: c }).catch((e) => aviso(String(e), true)));
    if (!NO_APP) return;
    aplicar();
    TAURI.event.listen('gravacao', ({ payload }) => aoEvento(payload));
    // o Hub pode ter sido recarregado no meio de uma gravação
    if (await invoke('gravar_estado').catch(() => false)) marcar(true);
  }

  return { iniciar, comecar, parar, aplicar, render, gravando: () => ativo };
})();
