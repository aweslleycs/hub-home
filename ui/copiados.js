'use strict';
// Hub Home: Copiados (histórico da área de transferência; a parte nativa está em src-tauri/src/area.rs).
// - Cada cópia chega pelo evento 'area-copiado': texto direto, print como PNG salvo na pasta de dados do Hub.
// - Só neste PC: até 60 itens e 12 prints soltos (o arquivo sai junto); os fixados nunca saem.
// - Clicar num item põe ele de volta na área de transferência; com "colar direto" (padrão), o Hub recolhe e cola
//   no programa que estava na frente antes. Pela tecla: abre, digita para filtrar e Enter cola o primeiro.
// - O que gerenciadores de senha marcam como privado não entra (o Rust ignora).

window.Copiados = (() => {
  const MAX = 60, MAX_IMAGENS = 12;
  let busca = '';

  const lista = () => (dados.copiados ||= []);
  const visivel = () => !$('#v-copiados').hidden;
  const cfg = () => R().copiados;

  function aplicar() {
    if (NO_APP) invoke('area_config', { ativo: cfg().ativo }).catch(() => {});
  }

  function receber(c) {
    const l = lista();
    // copiou de novo o mesmo texto: sobe para o topo em vez de repetir
    const ja = c.tipo === 'texto' ? l.findIndex((x) => x.tipo === 'texto' && x.texto === c.texto) : -1;
    if (ja >= 0) { const [x] = l.splice(ja, 1); x.t = Date.now(); l.unshift(x); }
    else { l.unshift({ id: novoId(), t: Date.now(), ...c }); aparar(); }
    gravar();
    if (visivel()) render();
  }

  /** tira os mais velhos (fixados ficam) e apaga o arquivo dos prints que saem */
  function aparar() {
    const l = lista();
    let soltos = 0, imagens = 0;
    for (let i = 0; i < l.length; i++) {
      const x = l[i];
      if (x.fixo) continue;
      soltos++;
      if (x.tipo === 'imagem') imagens++;
      if (soltos > MAX || (x.tipo === 'imagem' && imagens > MAX_IMAGENS)) { apagarArquivo(x); l.splice(i--, 1); }
    }
  }

  const apagarArquivo = (x) => { if (x.arquivo && NO_APP) invoke('area_apagar', { arquivo: x.arquivo }).catch(() => {}); };

  function apagar(x) {
    const l = lista();
    const i = l.indexOf(x);
    if (i < 0) return;
    l.splice(i, 1);
    apagarArquivo(x);
    gravar(); render();
  }

  function limpar() {
    const l = lista();
    const fica = l.filter((x) => x.fixo);
    if (fica.length === l.length) return;
    l.filter((x) => !x.fixo).forEach(apagarArquivo);
    dados.copiados = fica;
    gravar(); render();
    aviso(fica.length ? 'Lista limpa (os fixados ficaram)' : 'Lista limpa');
  }

  async function usar(x) {
    if (!NO_APP) return aviso('No app, isto volta para a área de transferência.');
    const colar = cfg().colar;
    try {
      if (colar) await recolher();
      await invoke('area_copiar', { texto: x.tipo === 'texto' ? x.texto : null, arquivo: x.arquivo || null, colar });
      const l = lista();
      l.splice(l.indexOf(x), 1); x.t = Date.now(); l.unshift(x);
      gravar();
      if (!colar) { aviso('Copiado'); render(); }
    } catch (e) { aviso(String(e), true); }
  }

  const quando = (t) => {
    const d = new Date(t);
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? hora : `${d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })}, ${hora}`;
  };

  function item(x) {
    const conteudo = x.tipo === 'imagem'
      ? el('img', { src: src(x.arquivo), alt: `Imagem copiada, ${x.w} × ${x.h}`, loading: 'lazy', decoding: 'async' })
      : el('span', { class: 'cp-texto' }, x.texto.length > 600 ? `${x.texto.slice(0, 600)}…` : x.texto);
    const meta = [quando(x.t), x.tipo === 'imagem' ? `${x.w} × ${x.h}` : `${x.texto.length.toLocaleString('pt-BR')} caractere${x.texto.length > 1 ? 's' : ''}`].join(' · ');
    const fixar = el('button', { type: 'button', class: 'btn-icone', 'aria-pressed': String(!!x.fixo), 'aria-label': x.fixo ? 'Desafixar' : 'Fixar', title: x.fixo ? 'Desafixar' : 'Fixar (não sai da lista)' }, icone('fixar'));
    fixar.onclick = (e) => { e.stopPropagation(); x.fixo = !x.fixo; gravar(); render(); };
    const tirar = el('button', { type: 'button', class: 'btn-icone', 'aria-label': 'Apagar', title: 'Apagar' }, icone('lixo'));
    tirar.onclick = (e) => { e.stopPropagation(); apagar(x); };
    const li = el('li', { class: `cp-item${x.fixo ? ' fixo' : ''}${x.tipo === 'imagem' ? ' imagem' : ''}`, tabindex: '0', role: 'button',
      title: cfg().colar ? 'Colar no programa de antes' : 'Copiar de novo' },
    el('div', { class: 'cp-conteudo' }, conteudo),
    el('div', { class: 'cp-rodape' }, el('small', { class: 'nota' }, meta), fixar, tirar));
    li.onclick = () => usar(x);
    li.onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); usar(x); }
      if (e.key === 'Delete') apagar(x);
      if (e.key === 'ArrowDown') li.nextElementSibling?.focus();
      if (e.key === 'ArrowUp') (li.previousElementSibling || $('#cp-busca')).focus();
    };
    return li;
  }

  /** fixados primeiro; dentro de cada grupo, os mais recentes em cima */
  function filtrados() {
    const q = busca.trim().toLowerCase();
    const l = lista().filter((x) => !q || (x.tipo === 'texto' && x.texto.toLowerCase().includes(q)));
    return [...l.filter((x) => x.fixo), ...l.filter((x) => !x.fixo)];
  }

  function render() {
    const itens = filtrados();
    $('#cp-estado').textContent = cfg().ativo ? '' : 'Desligado em Configurações: cópias novas não entram.';
    if (!itens.length) {
      $('#cp-lista').replaceChildren(el('li', { class: 'vazio-casa', style: 'display:block' },
        busca ? 'Nada com esse texto.' : 'Copie um texto ou tire um print (Win + Shift + S) e ele aparece aqui.'));
      return;
    }
    $('#cp-lista').replaceChildren(...itens.map(item));
  }

  async function abrir() {
    await abrirPagina('copiados');
    busca = ''; $('#cp-busca').value = '';
    render();
    $('#cp-busca').focus();
  }

  function iniciar() {
    $('#b-cp-voltar').onclick = voltarPagina;
    $('#b-cp-limpar').onclick = limpar;
    $('#c-copiados').onclick = abrir;
    $('#cp-busca').oninput = (e) => { busca = e.target.value; render(); };
    $('#cp-busca').onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); const x = filtrados()[0]; if (x) usar(x); }
      if (e.key === 'ArrowDown') { e.preventDefault(); $('#cp-lista .cp-item')?.focus(); }
    };
    if (!NO_APP) return;
    aplicar();
    TAURI.event.listen('area-copiado', ({ payload }) => { if (cfg().ativo) receber(payload); });
    TAURI.event.listen('abrir-copiados', abrir);
  }

  return { iniciar, render, abrir, aplicar, limpar };
})();
