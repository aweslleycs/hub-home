'use strict';
// Hub Home: balão de notificações ao lado da bolinha. Recebe os avisos da interface principal, mostra até 4 cards
// (o mais novo em cima), cada um com X; clicar abre o site no Hub (o WhatsApp vai direto na conversa).
// Um aviso pode trazer botões (acoes: [{ rotulo, evento, dados }]): o clique manda 'hub-acao' para a interface principal,
// que roda a ação registrada (ligar desempenho, abrir o ExitLag, desfazer downloads). Com expira (ms), some sozinho.
// Avisos feitos durante o jogo (durante_jogo) não abrem o Hub ao clicar: só fecham, para não tirar o foco do jogo.
// A janela do balão acompanha a bolinha (o Rust reposiciona quando ela é movida).
const T = window.__TAURI__;
const invoke = (c, a) => T.core.invoke(c, a);
const MAX = 4;
let avisos = [];

const pilha = document.getElementById('pilha');
const el = (tag, attrs = {}, ...filhos) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  e.append(...filhos.filter((f) => f != null));
  return e;
};
const svgX = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = '<path d="M6 6l12 12M18 6L6 18"/>'; return s; };
const hora = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

function icone(a) {
  const box = el('span', { class: 'ic' });
  const simbolo = () => {
    if (!a.simbolo) return;
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', a.simbolo.viewBox || '0 0 24 24');
    s.innerHTML = a.simbolo.html;
    box.replaceChildren(s);
  };
  if (/^(https?:|data:)/.test(a.icone || '')) {
    const img = el('img', { alt: '', src: a.icone });
    img.onerror = simbolo;
    box.append(img);
  } else simbolo();
  return box;
}

function tema(t) {
  if (!t) return;
  for (const [k, v] of Object.entries(t)) if (v) document.documentElement.style.setProperty(`--${k}`, v);
}

function render() {
  if (!avisos.length) { pilha.replaceChildren(); invoke('balao_tamanho', { h: 0 }); return; }
  const topo = el('div', { class: 'topo' }, el('strong', {}, avisos.length === 1 ? '1 notificação' : `${avisos.length} notificações`));
  const silenciar = el('button', { title: 'Silenciar todas as notificações (dá para religar em Aparência)' }, 'Silenciar');
  silenciar.onclick = () => { T.event.emit('hub-silenciar'); avisos = []; render(); };
  const limpar = el('button', { title: 'Fechar todas' }, 'Limpar');
  limpar.onclick = () => { avisos = []; render(); };
  topo.append(silenciar, limpar);
  const cards = avisos.slice(0, MAX).map((a) => {
    const x = el('button', { class: 'x', title: 'Fechar', 'aria-label': 'Fechar notificação' }, svgX());
    x.onclick = (e) => { e.stopPropagation(); tirar(a.chave); };
    const botoes = (a.acoes || []).map((b) => {
      const bt = el('button', { class: 'acao' }, b.rotulo);
      bt.onclick = (e) => { e.stopPropagation(); T.event.emit('hub-acao', { evento: b.evento, dados: b.dados ?? null }); tirar(a.chave); };
      return bt;
    });
    const card = el('div', { class: 'card', role: 'button', tabindex: '0', title: a.durante_jogo ? 'Fechar' : `Abrir ${a.nome}` }, icone(a),
      el('span', { class: 'txt' }, el('span', { class: 'site' }, `${a.nome} · ${hora(a.quando)}`), el('span', { class: 'tit' }, a.titulo || a.nome),
        a.corpo ? el('span', { class: 'corpo' }, a.corpo) : null, botoes.length ? el('span', { class: 'acoes' }, ...botoes) : null), x);
    card.onclick = () => { if (!a.durante_jogo) T.event.emit('hub-abrir-site', { site: a.site, id: a.id }); tirar(a.chave); };
    return card;
  });
  const resto = avisos.length - MAX;
  pilha.replaceChildren(topo, ...cards, ...(resto > 0 ? [el('div', { class: 'mais' }, `+${resto} mais`)] : []));
  requestAnimationFrame(() => invoke('balao_tamanho', { h: Math.ceil(pilha.getBoundingClientRect().height) }));
}

function tirar(chave) { avisos = avisos.filter((a) => a.chave !== chave); render(); }

T.event.listen('balao-novo', ({ payload: a }) => {
  tema(a.tema);
  a.quando = Date.now();
  // mesma conversa de novo: substitui o card antigo em vez de empilhar
  a.chave = `${a.site}|${a.titulo}`;
  avisos = [a, ...avisos.filter((x) => x.chave !== a.chave)].slice(0, 30);
  render();
  // some sozinho; o tempo para enquanto o mouse está em cima do balão
  if (a.expira) {
    const fim = () => { if (pilha.matches(':hover')) return setTimeout(fim, 2000); if (avisos.some((x) => x === a)) tirar(a.chave); };
    setTimeout(fim, a.expira);
  }
});
T.event.listen('balao-limpar', ({ payload: site }) => { avisos = site ? avisos.filter((a) => a.site !== site) : []; render(); });
T.event.listen('notificacao-fechada', ({ payload: id }) => { if (avisos.some((a) => a.id === id)) { avisos = avisos.filter((a) => a.id !== id); render(); } });
T.event.listen('balao-tema', ({ payload }) => tema(payload));
