'use strict';
// Hub Home: Histórico. Guarda, só neste PC, o que aconteceu: avisos dos sites e do Hub, lembretes disparados,
// downloads organizados (com desfazer), avisos do modo jogo e o que o chat criou. Até 300 entradas, as mais
// velhas saem primeiro. Tudo entra por registrar(); o balão (mostrarBalao, em app.js) chama doBalao().

window.Historico = (() => {
  const MAX = 300, DESFAZER_MAX = 20;
  const TIPOS = { tudo: ['Tudo', 'relogio'], aviso: ['Avisos', 'sino'], lembrete: ['Lembretes', 'calendario'], download: ['Downloads', 'download'], jogo: ['Jogo', 'controle'], gravacao: ['Gravações', 'gravar'], foco: ['Foco', 'foco'], chat: ['Chat', 'conversa'] };
  let filtro = 'tudo';

  const lista = () => (dados.historico ||= []);
  const visivel = () => !$('#v-historico').hidden;

  /** guarda uma entrada ({ tipo, titulo, corpo, site?, movidos? }) e devolve o id dela */
  function registrar(e) {
    const item = { id: novoId(), t: Date.now(), ...e };
    const h = lista();
    h.unshift(item);
    if (h.length > MAX) h.length = MAX;
    // o arquivo de dados fica pequeno: só as 20 levas de downloads mais recentes guardam a lista para desfazer
    let levas = 0;
    for (const e of h) if (e.movidos && ++levas > DESFAZER_MAX) { delete e.movidos; e.expirou = true; }
    gravar();
    if (visivel()) render();
    return item.id;
  }

  /** cada aviso que vai para o balão também fica aqui (menos as respostas rápidas das teclas) */
  function doBalao(n) {
    if (n.semHistorico || n.site === 'historico') return;
    const tipo = n.tipo || (n.durante_jogo ? 'jogo' : n.site === 'hub' && /^(Lembrete|Agenda|Rotina)/.test(n.titulo || '') ? 'lembrete' : 'aviso');
    registrar({ tipo, titulo: n.titulo || n.nome, corpo: n.corpo || '', origem: n.nome, site: siteDe(n.site) ? n.site : null, arquivo: n.arquivo });
  }

  /** um lote de downloads organizados (do botão ou do modo automático) */
  function downloads(movidos) {
    const nomes = movidos.map((m) => m.para.split('\\').pop());
    return registrar({
      tipo: 'download',
      titulo: movidos.length === 1 ? `${nomes[0]} organizado` : `${movidos.length} arquivos organizados`,
      corpo: movidos.length === 1 ? `→ ${movidos[0].para.split('\\').slice(-2, -1)[0]}` : nomes.slice(0, 4).join(', ') + (nomes.length > 4 ? '…' : ''),
      movidos,
    });
  }

  async function desfazer(id) {
    const e = lista().find((x) => x.id === id);
    if (!e?.movidos || e.desfeito || !NO_APP) return;
    const n = await invoke('downloads_desfazer', { lista: e.movidos }).catch(() => 0);
    e.desfeito = true;
    gravar();
    aviso(n === e.movidos.length ? 'Arquivos de volta na pasta Downloads' : `${n} de ${e.movidos.length} voltaram (os outros foram mexidos depois)`);
    if (visivel()) render();
  }

  const diaDe = (t) => {
    const d = new Date(t), hoje = new Date();
    const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1);
    if (d.toDateString() === hoje.toDateString()) return 'Hoje';
    if (d.toDateString() === ontem.toDateString()) return 'Ontem';
    const s = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    return s[0].toUpperCase() + s.slice(1);
  };

  function render() {
    $('#hi-filtros').replaceChildren(...Object.entries(TIPOS).map(([k, [nome, ic]]) => {
      const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(filtro === k) }, icone(ic), nome);
      b.onclick = () => { filtro = k; render(); };
      return b;
    }));
    const itens = lista().filter((e) => filtro === 'tudo' || e.tipo === filtro);
    if (!itens.length) {
      $('#hi-lista').replaceChildren(el('li', { class: 'vazio-casa', style: 'display:block' }, filtro === 'tudo' ? 'Nada por aqui ainda. Avisos, lembretes e downloads organizados aparecem nesta lista.' : 'Nada deste tipo por enquanto.'));
      return;
    }
    const linhas = [];
    let dia = '';
    for (const e of itens) {
      const d = diaDe(e.t);
      if (d !== dia) { dia = d; linhas.push(el('li', { class: 'hi-dia' }, d)); }
      const hora = new Date(e.t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const botoes = [];
      if (e.movidos && !e.desfeito) {
        const b = el('button', { type: 'button', class: 'btn btn-texto' }, icone('desfazer'), 'Desfazer');
        b.onclick = () => desfazer(e.id);
        const pasta = el('button', { type: 'button', class: 'btn btn-texto' }, 'Mostrar');
        pasta.onclick = () => invoke('abrir', { alvo: e.movidos[0].para.split('\\').slice(0, -1).join('\\') }).catch(() => {});
        botoes.push(b, pasta);
      } else if (e.desfeito) botoes.push(el('span', { class: 'nota' }, 'desfeito'));
      // gravação de tela: abrir o vídeo ou mostrar na pasta
      if (e.arquivo) {
        const abrir = el('button', { type: 'button', class: 'btn btn-texto' }, icone('play'), 'Abrir');
        abrir.onclick = () => invoke('abrir', { alvo: e.arquivo }).catch((x) => aviso(String(x), true));
        const pasta = el('button', { type: 'button', class: 'btn btn-texto' }, 'Mostrar');
        pasta.onclick = () => invoke('mostrar_na_pasta', { caminho: e.arquivo }).catch((x) => aviso(String(x), true));
        botoes.push(abrir, pasta);
      }
      const li = el('li', { class: `hi-item${e.site ? ' clicavel' : ''}` },
        el('span', { class: 'hi-ic' }, icone(TIPOS[e.tipo]?.[1] || 'sino')),
        el('span', { class: 'hi-txt' }, el('strong', {}, e.titulo), e.corpo ? el('span', {}, e.corpo) : null, el('small', { class: 'nota' }, [hora, e.origem].filter(Boolean).join(' · '))),
        el('span', { class: 'hi-acoes' }, ...botoes));
      if (e.site) li.onclick = () => mostrarAba(e.site);
      linhas.push(li);
    }
    $('#hi-lista').replaceChildren(...linhas);
  }

  function iniciar() {
    $('#b-hi-voltar').onclick = voltarPagina;
    $('#b-hi-limpar').onclick = () => {
      if (!lista().length) return;
      dados.historico = [];
      gravar(); render();
      aviso('Histórico limpo');
    };
  }

  return { iniciar, render, registrar, doBalao, downloads, desfazer };
})();
