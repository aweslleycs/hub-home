'use strict';
// Hub Home: bolinha -> painel com Atalhos (categorias em carrossel), WhatsApp e Instagram.
// No navegador (sem Tauri) roda com dados de exemplo, para testar a interface.

const TAURI = window.__TAURI__;
const NO_APP = !!TAURI?.core;
const $ = (s) => document.querySelector(s);
const invoke = (cmd, args) => TAURI.core.invoke(cmd, args);
const W = NO_APP ? TAURI.window.getCurrentWindow() : null;
const { LogicalSize, PhysicalPosition } = TAURI?.dpi || {};

const BOLHA = 80;
const TOPO = 52;
const TAMANHOS = { inicio: [600, 680], atalhos: [600, 540], chat: [600, 660] };
// abas de sites (dá para ligar, desligar e adicionar outras em Aparência)
const SITES_PADRAO = [
  { id: 'whatsapp', nome: 'WhatsApp', app: 'whatsapp://', url: 'https://web.whatsapp.com/', icone: 'chat', w: 1060, h: 760, ativo: true, notificar: true },
  { id: 'discord', nome: 'Discord', app: 'discord://', url: 'https://discord.com/app', icone: 'fone', w: 1100, h: 760, ativo: true, notificar: true },
  { id: 'instagram', nome: 'Instagram', url: 'https://www.instagram.com/', icone: 'camera', w: 580, h: 900, ativo: true },
  { id: 'spotify', nome: 'Spotify', app: 'spotify://', url: 'https://open.spotify.com/', icone: 'musica', w: 1060, h: 760, ativo: true },
  { id: 'youtube', nome: 'YouTube', url: 'https://www.youtube.com/', icone: 'play', w: 1100, h: 760, ativo: true },
  { id: 'claude', nome: 'Claude Code', app: 'claude://', url: 'https://claude.ai/code', icone: 'terminal', w: 1100, h: 800, ativo: true },
  { id: 'chatgpt', nome: 'ChatGPT', app: 'chatgpt://', url: 'https://chatgpt.com/', icone: 'brilho', w: 1060, h: 800, ativo: true },
  { id: 'notion', nome: 'Notion', app: 'notion://', url: 'https://www.notion.so/', icone: 'pagina', w: 1060, h: 780, ativo: false },
];
const SITES_VERSAO = 4;
// listas salvas antes ganham os sites novos na ordem padrão (mantendo o que a pessoa ligou ou desligou) e o Notion sai do topo
function migrarSites() {
  if (!dados.sites || (dados.sitesVersao || 1) >= SITES_VERSAO) return;
  const antigos = dados.sites;
  dados.sites = [
    ...SITES_PADRAO.map((p) => {
      const a = antigos.find((x) => x.id === p.id);
      if (!a || (p.id === 'notion' && (dados.sitesVersao || 1) < 2)) return { ...p };
      return { ...p, ativo: a.ativo, pc: a.pc, notificar: a.notificar ?? p.notificar };
    }),
    ...antigos.filter((x) => !SITES_PADRAO.some((p) => p.id === x.id)),
  ];
  dados.sitesVersao = SITES_VERSAO;
  gravar();
}
const siteDe = (id) => (dados.sites || []).find((x) => x.id === id);
// por padrão os sites abrem dentro do Hub; quem tem o app instalado no PC pode escolher que o ícone abra o app
const esquema = (u) => (u || '').split(':')[0];
const temApp = (x) => !!x?.app && !!estado.apps?.has(esquema(x.app));
const usaApp = (x) => temApp(x) && !!x.pc;
async function lerApps() {
  if (!NO_APP) return;
  const lista = [...new Set([...SITES_PADRAO, ...(dados.sites || [])].map((x) => esquema(x.app)).filter(Boolean))];
  estado.apps = new Set(await invoke('protocolos', { lista }).catch(() => []));
  renderAbas();
  if (!$('#v-config').hidden) renderSites();
}
// site com largura própria (Instagram é estreito) nunca fica abaixo de 680 px, para a barra de abas caber
const tamanhoDe = (aba) => TAMANHOS[aba] || (siteDe(aba) ? [Math.max(680, siteDe(aba).w || 1060), siteDe(aba).h || 760] : TAMANHOS.atalhos);
const CDN_CAPA = (appid) => `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appid}/library_600x900.jpg`;

let dados = { versao: 1, categorias: [], bolha: null, prefs: { guardar: true }, aparencia: { tema: 'ambar', custom: {} } };
const estado = { modo: 'bolha', aba: 'inicio', vista: 'inicio', cat: null, fixo: false, segurar: false, bolhaPos: null, tam: TAMANHOS.atalhos };

// ---------- utilidades ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const reduzido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const novoId = () => Math.random().toString(36).slice(2, 10);
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const contagem = (n) => (n === 1 ? '1 atalho' : `${n} atalhos`);
const src = (p) => (!p ? null : /^(https?:|data:|blob:)/.test(p) || !NO_APP ? p : TAURI.core.convertFileSrc(p));
const appidDe = (it) => it.appid || (it.url || it.alvo || '').match(/^steam:\/\/rungameid\/(\d+)/)?.[1] || null;
function el(tag, attrs = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...filhos.filter((f) => f != null));
  return e;
}
function icone(id) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', 'ic');
  s.innerHTML = `<use href="#i-${id}"/>`;
  return s;
}
let avisoT;
function aviso(txt, erro = false) {
  const a = $('#aviso');
  a.textContent = txt;
  a.classList.toggle('erro', erro);
  a.hidden = false;
  a.style.animation = 'none'; void a.offsetWidth; a.style.animation = '';
  clearTimeout(avisoT);
  avisoT = setTimeout(() => (a.hidden = true), erro ? 5200 : 2800);
}
const todosItens = () => dados.categorias.flatMap((c) => c.itens.map((it) => ({ it, c })));
const catAtual = () => dados.categorias.find((c) => c.id === estado.cat);

// ---------- dados ----------
async function carregar() {
  const txt = NO_APP ? await invoke('dados_ler').catch(() => null) : localStorage.getItem('hubcasa');
  if (txt) try { const d = JSON.parse(txt); dados = { ...dados, ...d, prefs: { ...dados.prefs, ...d.prefs } }; } catch {}
  if (!dados.categorias.length) {
    dados.categorias = ['Jogos', 'Navegadores', 'Programas'].map((nome) => ({ id: novoId(), nome, itens: [] }));
    if (!NO_APP) exemplo();
  }
}
let gravarT;
function gravar() {
  clearTimeout(gravarT);
  gravarT = setTimeout(() => {
    const j = JSON.stringify(dados);
    if (NO_APP) invoke('dados_gravar', { json: j }).catch((e) => aviso(`Não consegui salvar: ${e}`, true));
    if (NO_APP) informarJogos();
    else localStorage.setItem('hubcasa', j);
  }, 200);
}

// ---------- janela: bolinha <-> painel ----------
async function areaMonitor() {
  const m = (await TAURI.window.currentMonitor()) || (await TAURI.window.primaryMonitor());
  const a = m.workArea || { position: m.position, size: m.size };
  return { x: a.position.x, y: a.position.y, w: a.size.width, h: a.size.height, f: m.scaleFactor };
}

async function dimensionar() {
  const [lw0, lh0] = tamanhoDe(estado.aba);
  if (!NO_APP) { estado.tam = [innerWidth, innerHeight]; return; }
  const a = await areaMonitor(), f = a.f;
  const lw = Math.min(lw0, Math.floor(a.w / f) - 16), lh = Math.min(lh0, Math.floor(a.h / f) - 16);
  const pw = lw * f, ph = lh * f, bs = BOLHA * f;
  const b = estado.bolhaPos;
  const cx = b.x + bs / 2, cy = b.y + bs / 2;
  // cresce para o lado de dentro da tela, mais ou menos na altura da bolinha
  let x = cx > a.x + a.w / 2 ? b.x + bs - pw : b.x;
  let y = cy - ph * 0.3;
  x = clamp(x, a.x + 8 * f, a.x + a.w - pw - 8 * f);
  y = clamp(y, a.y + 8 * f, a.y + a.h - ph - 8 * f);
  await W.setSize(new LogicalSize(lw, lh));
  await W.setPosition(new PhysicalPosition(Math.round(x), Math.round(y)));
  estado.tam = [lw, lh];
}

async function abrirPainel() {
  if (estado.modo !== 'bolha') return;
  estado.modo = 'abrindo';
  if (NO_APP) estado.bolhaPos = await W.outerPosition();
  await dimensionar();
  $('#bolha').hidden = true;
  const p = $('#painel');
  p.hidden = false;
  p.style.animation = 'none'; void p.offsetWidth; p.style.animation = '';
  estado.modo = 'painel';
  if (NO_APP) { await W.show(); await W.setFocus(); }
  await mostrarAba(estado.aba, true);
}

async function recolher() {
  if (estado.modo !== 'painel') return;
  estado.modo = 'fechando';
  fecharMenu();
  window.Inicio?.sair();
  window.Monitor?.sair();
  window.Paleta?.fechar(false);
  if (NO_APP) invoke('web_esconder');
  $('#painel').hidden = true;
  $('#bolha').hidden = false;
  if (NO_APP) {
    await W.setSize(new LogicalSize(BOLHA, BOLHA));
    if (estado.bolhaPos) await W.setPosition(estado.bolhaPos);
  }
  estado.modo = 'bolha';
  window.RostoVivo?.acordar();
  limparBusca();
}

function ligarBolha() {
  const b = $('#bolha');
  let toque = null;
  b.addEventListener('pointerdown', (e) => { if (e.button === 0) toque = { x: e.screenX, y: e.screenY, arrastou: false }; });
  b.addEventListener('pointermove', (e) => {
    if (!toque || toque.arrastou) return;
    if (Math.hypot(e.screenX - toque.x, e.screenY - toque.y) > 4) { toque.arrastou = true; W?.startDragging(); }
  });
  b.addEventListener('pointerup', () => { if (toque && !toque.arrastou) abrirPainel(); toque = null; });
  b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') abrirPainel(); });
  if (!NO_APP) return;
  let salvarT;
  W.onMoved(({ payload }) => {
    if (estado.modo !== 'bolha') return;
    estado.bolhaPos = new PhysicalPosition(payload.x, payload.y);
    clearTimeout(salvarT);
    salvarT = setTimeout(() => { dados.bolha = { x: payload.x, y: payload.y }; gravar(); }, 400);
  });
  W.onFocusChanged(({ payload: focado }) => {
    // sites e páginas de ajuste (Aparência, Configurações, Histórico) não recolhem ao perder o foco
    if (focado || estado.modo !== 'painel' || estado.fixo || estado.segurar || !['atalhos', 'inicio', 'chat'].includes(estado.aba) || PAGINAS.includes(estado.vista)) return;
    setTimeout(async () => { if (!(await W.isFocused?.().catch(() => false)) && !estado.segurar) recolher(); }, 120);
  });
}

async function restaurarPosicao() {
  if (!NO_APP) return;
  const p = dados.bolha;
  if (p) {
    const monitores = await TAURI.window.availableMonitors().catch(() => []);
    const dentro = monitores.some((m) => p.x >= m.position.x - 20 && p.y >= m.position.y - 20 && p.x < m.position.x + m.size.width - 20 && p.y < m.position.y + m.size.height - 20);
    if (dentro) await W.setPosition(new PhysicalPosition(p.x, p.y));
  }
  estado.bolhaPos = await W.outerPosition();
  await W.show();
}

// ---------- abas ----------
async function mostrarAba(aba, inicial = false) {
  const alvoApp = siteDe(aba);
  if (usaApp(alvoApp)) {
    if (inicial) aba = 'inicio';
    else {
      invoke('abrir', { alvo: alvoApp.app }).then(() => recolher()).catch((e) => aviso(String(e), true));
      return;
    }
  }
  const mudou = aba !== estado.aba;
  estado.aba = aba;
  for (const b of document.querySelectorAll('.aba')) {
    const on = b.dataset.aba === aba;
    b.classList.toggle('ativa', on);
    b.setAttribute('aria-selected', on);
  }
  const site = siteDe(aba);
  $('#b-recarregar').hidden = !site;
  if (estado.modo === 'painel' && mudou && !inicial) await dimensionar();
  if (aba !== 'inicio') { window.Inicio?.sair(); window.Monitor?.sair(); }
  if (aba === 'chat') {
    if (NO_APP) invoke('web_esconder');
    mostrarVista('chat');
    window.Chat?.mostrar();
    return;
  }
  if (aba === 'inicio') {
    if (NO_APP) invoke('web_esconder');
    mostrarVista('casa');
    window.Inicio?.mostrar();
    window.Monitor?.mostrar();
    return;
  }
  if (aba === 'atalhos' || !site) {
    if (NO_APP) invoke('web_esconder');
    mostrarVista(['categoria', 'importar'].includes(estado.vista) ? estado.vista : 'inicio');
    return;
  }
  mostrarVista('web');
  if (NO_APP) TAURI.event.emitTo('balao', 'balao-limpar', site.id).catch(() => {});
  $('#web-msg').textContent = `Carregando ${site.nome}… Você entra uma vez e o login fica salvo no Hub${['whatsapp', 'discord'].includes(site.id) ? ' (pelo QR code do celular é mais rápido)' : ''}.`;
  if (!NO_APP) { $('#web-msg').textContent = `No app, ${site.nome} aparece aqui.`; return; }
  const [lw, lh] = estado.tam;
  await invoke('web_mostrar', { nome: site.id, url: site.url, x: 6, y: TOPO, w: lw - 12, h: lh - TOPO - 6 }).catch((e) => aviso(String(e), true));
}

// botões das abas: Início e Atalhos fixos, sites como ícones
function renderAbas() {
  migrarSites();
  if (!dados.sites) { dados.sites = SITES_PADRAO.map((x) => ({ ...x })); dados.sitesVersao = SITES_VERSAO; }
  const box = $('#abas-sites');
  box.replaceChildren(...dados.sites.filter((x) => x.ativo).map((x) => {
    const rot = usaApp(x) ? `${x.nome} (abre o app instalado)` : x.nome;
    const b = el('button', { class: `aba aba-site${usaApp(x) ? ' aba-app' : ''}`, role: 'tab', 'aria-selected': 'false', 'data-aba': x.id, title: rot, 'aria-label': rot }, icone(x.icone || 'globo'));
    return b;
  }));
  for (const b of document.querySelectorAll('.aba')) {
    b.onclick = () => mostrarAba(b.dataset.aba);
    const on = b.dataset.aba === estado.aba;
    b.classList.toggle('ativa', on);
    b.setAttribute('aria-selected', on);
  }
  if (!['inicio', 'atalhos', 'chat'].includes(estado.aba) && (!siteDe(estado.aba)?.ativo || usaApp(siteDe(estado.aba)))) estado.aba = 'inicio';
  ajustarTopo();
}
// sem espaço para todos os ícones, o nome some (o rostinho fica) e a faixa de sites passa a rolar
function ajustarTopo() {
  const t = $('.topo'), sites = $('#abas-sites');
  t.classList.remove('compacto');
  if (t.scrollWidth > t.clientWidth || sites.scrollWidth > sites.clientWidth) t.classList.add('compacto');
  marcarRolagem();
}
function marcarRolagem() {
  const s = $('#abas-sites');
  s.classList.toggle('rola', s.scrollWidth > s.clientWidth + 1);
  s.classList.toggle('fim', s.scrollLeft + s.clientWidth >= s.scrollWidth - 1);
}
$('#abas-sites').addEventListener('scroll', marcarRolagem, { passive: true });
new ResizeObserver(() => ajustarTopo()).observe($('.topo'));
$('#abas-sites').addEventListener('wheel', (e) => { const s = e.currentTarget; if (s.scrollWidth > s.clientWidth) { s.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });

const VISTAS = {
  casa: '#v-casa', inicio: '#v-inicio', categoria: '#v-categoria', importar: '#v-importar', chat: '#v-chat', web: '#v-web',
  aparencia: '#v-aparencia', config: '#v-config', historico: '#v-historico', copiados: '#v-copiados', gravar: '#v-gravar',
};
function mostrarVista(v) {
  for (const [k, s] of Object.entries(VISTAS)) $(s).hidden = k !== v;
  if (v !== 'web' && v !== 'casa') estado.vista = v;
  if (v === 'inicio') renderInicio();
}

// ---------- páginas: Aparência, Configurações, Histórico, Copiados e Gravar tela (abrem por cima da aba atual) ----------
const PAGINAS = ['aparencia', 'config', 'historico', 'copiados', 'gravar'];
async function abrirPagina(v) {
  if (estado.modo === 'bolha') await abrirPainel();
  // sobre um site, a página web (que fica por cima de tudo) sai antes
  if (!['atalhos', 'inicio', 'chat'].includes(estado.aba)) await mostrarAba('atalhos');
  window.Inicio?.sair();
  window.Monitor?.sair();
  mostrarVista(v);
  ({ aparencia: renderAparencia, config: () => window.Config?.render(), historico: () => window.Historico?.render(), copiados: () => window.Copiados?.render(), gravar: () => window.Gravacao?.render() })[v]?.();
  $(VISTAS[v]).scrollTop = 0;
}
function voltarPagina() {
  if (estado.aba === 'inicio' || estado.aba === 'chat') { estado.vista = 'inicio'; mostrarAba(estado.aba, true); }
  else mostrarVista('inicio');
}

// ---------- ações dos botões do balão: cada módulo registra as suas, o balão manda { evento, dados } ----------
const ACOES_BALAO = {};
function registrarAcao(nome, fn) { ACOES_BALAO[nome] = fn; }
if (NO_APP) TAURI.event.listen('hub-acao', ({ payload }) => ACOES_BALAO[payload?.evento]?.(payload.dados));
function comTransicao(fn) {
  if (document.startViewTransition && !reduzido()) document.startViewTransition(fn);
  else fn();
}

// ---------- miniaturas (capa, ícone ou inicial) ----------
function miniatura(it, grande = false) {
  const letra = () => el('div', { class: 'sem-icone' }, (it.nome || '?').trim()[0]?.toUpperCase() || '?');
  const appid = appidDe(it);
  const fontes = [];
  // capa escolhida > capa 600x900 da Steam (servidor) > capa local da Steam (300x450, sem internet) > ícone
  if (it.capa) fontes.push(['capa', src(it.capa)]);
  if (appid) fontes.push(['capa', CDN_CAPA(appid)]);
  if (it.capaLocal) fontes.push(['capa', src(it.capaLocal)]);
  if (it.icone) fontes.push(['icone', src(it.icone)]);
  if (!fontes.length) return letra();
  const img = el('img', { alt: '', draggable: 'false', decoding: 'async', loading: grande ? 'eager' : 'lazy' });
  let i = 0;
  const usar = () => { const [cls, url] = fontes[i]; img.className = cls; img.src = url; };
  img.onerror = () => { i++; if (i < fontes.length) usar(); else img.replaceWith(letra()); };
  usar();
  return img;
}
const temCapa = (it) => !!(it.capa || it.capaLocal || appidDe(it));

// ---------- início ----------
function renderInicio() {
  const box = $('#categorias');
  box.replaceChildren();
  for (const c of dados.categorias) {
    const b = el('button', { class: `cartao${c.itens.length ? '' : ' vazio-cat'}`, role: 'listitem', 'data-id': c.id });
    const leque = el('div', { class: 'leque' });
    const mostra = [...c.itens].sort((a, z) => (z.usos || 0) - (a.usos || 0)).slice(0, 3);
    mostra.forEach((it, i) => {
      const m = miniatura(it);
      const off = i === 0 ? 0 : i === 1 ? -1 : 1; // o mais usado no meio
      m.style.transform = `translateX(${off * 32}px) rotate(${off * 9}deg)`;
      m.style.zIndex = String(3 - Math.abs(off));
      leque.append(m);
    });
    // ordem no DOM: esquerda, meio, direita (o hover abre o leque pelas pontas)
    const filhos = [...leque.children];
    if (filhos.length === 3) leque.replaceChildren(filhos[1], filhos[0], filhos[2]);
    b.append(leque, el('strong', {}, c.nome), el('span', { class: 'conta num' }, contagem(c.itens.length)));
    b.onclick = () => abrirCategoria(c.id, b);
    b.oncontextmenu = (e) => { e.preventDefault(); menuCategoria(e, c, b); };
    box.append(b);
  }
  const novo = el('button', { class: 'cartao novo', title: 'Criar uma categoria' }, icone('mais'), el('span', {}, 'Nova categoria'));
  novo.onclick = novaCategoria;
  box.append(novo);
}

function renomearCartao(c, cartao, aoFim) {
  const forte = cartao.querySelector('strong');
  const inp = el('input', { class: 'renomear', value: c.nome, 'aria-label': 'Nome da categoria' });
  forte.replaceWith(inp);
  cartao.onclick = null;
  inp.focus(); inp.select();
  let feito = false;
  const fim = (salvar) => {
    if (feito) return; feito = true;
    const v = inp.value.trim();
    if (salvar && v) c.nome = v;
    gravar(); renderInicio(); aoFim?.();
  };
  inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') fim(true); if (e.key === 'Escape') fim(false); });
  inp.addEventListener('blur', () => fim(true));
  inp.addEventListener('click', (e) => e.stopPropagation());
}

function novaCategoria() {
  const c = { id: novoId(), nome: 'Nova categoria', itens: [] };
  dados.categorias.push(c);
  gravar(); renderInicio();
  const cartao = $(`.cartao[data-id="${c.id}"]`);
  cartao.scrollIntoView({ block: 'nearest' });
  renomearCartao(c, cartao);
}

function menuCategoria(e, c, cartao) {
  const i = dados.categorias.indexOf(c);
  const mover = (d) => { dados.categorias.splice(i, 1); dados.categorias.splice(i + d, 0, c); gravar(); renderInicio(); };
  abrirMenu(e.clientX, e.clientY, [
    { rotulo: 'Abrir', acao: () => abrirCategoria(c.id, cartao) },
    { rotulo: 'Renomear', acao: () => renomearCartao(c, cartao) },
    'sep',
    { rotulo: 'Mover para a esquerda', acao: () => mover(-1), desativado: i === 0 },
    { rotulo: 'Mover para a direita', acao: () => mover(1), desativado: i === dados.categorias.length - 1 },
    'sep',
    c.itens.length
      ? { rotulo: 'Excluir (esvazie antes)', desativado: true }
      : { rotulo: 'Excluir categoria', perigo: true, acao: () => { dados.categorias.splice(i, 1); gravar(); renderInicio(); } },
  ]);
}

// ---------- busca ----------
let buscaSel = 0;
function limparBusca() { const b = $('#busca'); if (b.value) { b.value = ''; buscar(); } }
function buscar() {
  const q = norm($('#busca').value.trim());
  const res = $('#resultados');
  $('#categorias').hidden = !!q;
  res.hidden = !q;
  if (!q) return;
  const achados = todosItens()
    .map(({ it, c }) => ({ it, c, n: norm(it.nome) }))
    .filter((x) => x.n.includes(q))
    .sort((a, b) => (b.n.startsWith(q) - a.n.startsWith(q)) || (b.it.usos || 0) - (a.it.usos || 0));
  buscaSel = clamp(buscaSel, 0, Math.max(0, achados.length - 1));
  res.replaceChildren(...achados.map(({ it, c }, i) => {
    const l = el('button', { class: `linha${i === buscaSel ? ' sel' : ''}`, role: 'listitem' }, miniatura(it), el('span', {}, it.nome), el('span', { class: 'sub' }, c.nome));
    l.onclick = () => lancar(it);
    return l;
  }));
  if (!achados.length) res.append(el('p', { class: 'msg-info', style: 'padding:10px' }, 'Nada com esse nome.'));
  res.achados = achados;
}

// ---------- categoria: carrossel ----------
const car = { els: [], alvo: 0, pos: 0, raf: 0, p1: 140, p2: 60, ultimo: {} };

function abrirCategoria(id, cartao) {
  estado.cat = id;
  cartao?.classList.add('expandindo');
  comTransicao(() => {
    cartao?.classList.remove('expandindo');
    mostrarVista('categoria');
    montarCarrossel(true);
  });
  setTimeout(() => $('#palco').focus({ preventScroll: true }), 30);
}

function montarCarrossel(chegada = false) {
  const c = catAtual();
  if (!c) return mostrarVista('inicio');
  $('#cat-nome').textContent = c.nome;
  $('#cat-conta').textContent = contagem(c.itens.length);
  $('#cat-vazia').hidden = c.itens.length > 0;
  const retrato = c.itens.some(temCapa);
  const palcoH = $('#palco').clientHeight || 300;
  const [w0, h0] = retrato ? [172, 258] : [160, 160];
  const k = Math.min(1, (palcoH * 0.78) / h0);
  const [w, h] = [Math.round(w0 * k), Math.round(h0 * k)];
  const trilho = $('#trilho');
  trilho.style.setProperty('--w', `${w}px`);
  trilho.style.setProperty('--h', `${h}px`);
  car.p1 = w * 0.92;
  car.p2 = w * 0.38;
  const inicio = clamp(car.ultimo[c.id] ?? 0, 0, Math.max(0, c.itens.length - 1));
  car.alvo = car.pos = inicio;
  car.els = c.itens.map((it, i) => {
    const face = el('div', { class: 'face' }, miniatura(it, Math.abs(i - inicio) < 6));
    if (!temCapa(it)) face.append(el('div', { class: 'rotulo' }, it.nome));
    const d = el('div', { class: `item${chegada ? ' chega' : ''}`, 'data-i': i, role: 'button', 'aria-label': it.nome }, face);
    d.style.setProperty('--n', Math.min(Math.abs(i - inicio), 8));
    d.addEventListener('contextmenu', (e) => { e.preventDefault(); menuItem(e, c, it); });
    return d;
  });
  trilho.replaceChildren(...car.els);
  posicionar();
}

function posicionar() {
  const n = car.els.length;
  car.els.forEach((d, i) => {
    const off = i - car.pos, a = Math.abs(off), s = Math.sign(off);
    if (a > 5.5) { d.style.visibility = 'hidden'; return; }
    d.style.visibility = '';
    const x = s * (Math.min(a, 1) * car.p1 + Math.max(a - 1, 0) * car.p2);
    const z = -Math.min(a, 1) * 170 - Math.max(a - 1, 0) * 55;
    const r = -s * Math.min(a, 1) * 54;
    d.style.transform = `translate3d(${x.toFixed(2)}px,0,${z.toFixed(2)}px) rotateY(${r.toFixed(2)}deg)`;
    d.style.zIndex = String(1000 - Math.round(a * 10));
    d.style.opacity = a > 4.5 ? String(Math.max(0, 5.5 - a)) : '';
    d.classList.toggle('centro', a < 0.5);
  });
  const c = catAtual();
  const it = c?.itens[clamp(Math.round(car.pos), 0, n - 1)];
  const leg = $('#leg-nome');
  if (!leg.querySelector('input')) leg.textContent = it?.nome || '';
}

function animar() {
  cancelAnimationFrame(car.raf);
  const passo = () => {
    const d = car.alvo - car.pos;
    if (Math.abs(d) < 0.002 || reduzido()) { car.pos = car.alvo; posicionar(); return; }
    car.pos += d * 0.2;
    posicionar();
    car.raf = requestAnimationFrame(passo);
  };
  car.raf = requestAnimationFrame(passo);
}

function irPara(i) {
  if (!car.els.length) return;
  car.alvo = clamp(Math.round(i), 0, car.els.length - 1);
  car.ultimo[estado.cat] = car.alvo;
  animar();
}

function ligarCarrossel() {
  const palco = $('#palco');
  let arr = null, acc = 0;
  palco.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    arr = { x: e.clientX, pos: car.pos, lx: e.clientX, lt: performance.now(), v: 0, moveu: false, alvoEl: e.target.closest('.item') };
    palco.setPointerCapture(e.pointerId);
  });
  palco.addEventListener('pointermove', (e) => {
    if (!arr) return;
    const dx = e.clientX - arr.x;
    if (Math.abs(dx) > 5) arr.moveu = true;
    if (!arr.moveu) return;
    cancelAnimationFrame(car.raf);
    const t = performance.now();
    arr.v = (e.clientX - arr.lx) / Math.max(1, t - arr.lt);
    arr.lx = e.clientX; arr.lt = t;
    car.pos = car.alvo = clamp(arr.pos - dx / car.p1, -0.45, car.els.length - 0.55);
    posicionar();
  });
  palco.addEventListener('pointerup', () => {
    if (!arr) return;
    const a = arr; arr = null;
    if (!a.moveu) {
      if (!a.alvoEl) return;
      const i = +a.alvoEl.dataset.i;
      if (i === Math.round(car.pos)) lancar(catAtual().itens[i], a.alvoEl); else irPara(i);
      return;
    }
    irPara(car.pos - (a.v * 180) / car.p1); // inércia
  });
  palco.addEventListener('pointercancel', () => { arr = null; irPara(car.pos); });
  palco.addEventListener('wheel', (e) => {
    e.preventDefault();
    acc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(acc) >= 40) { irPara(car.alvo + Math.sign(acc)); acc = 0; }
  }, { passive: false });
}

async function lancar(it, cartao) {
  if (!it) return;
  if (cartao) { cartao.classList.remove('lancando'); void cartao.offsetWidth; cartao.classList.add('lancando'); }
  try {
    if (NO_APP) await invoke('abrir', { alvo: it.alvo });
    it.usos = (it.usos || 0) + 1;
    it.ultimoUso = Date.now();
    gravar();
    aviso(`Abrindo ${it.nome}`);
    if (!estado.fixo) setTimeout(recolher, 420);
  } catch (e) {
    aviso(`${it.nome}: ${e}`, true);
  }
}

function renomearItem(c, it) {
  const leg = $('#leg-nome');
  const inp = el('input', { class: 'renomear', value: it.nome, 'aria-label': 'Novo nome', style: 'text-align:center;max-width:320px' });
  leg.replaceChildren(inp);
  inp.focus(); inp.select();
  let feito = false;
  const fim = (salvar) => {
    if (feito) return; feito = true;
    if (salvar && inp.value.trim()) it.nome = inp.value.trim();
    leg.textContent = '';
    gravar(); montarCarrossel(); $('#palco').focus();
  };
  inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') fim(true); if (e.key === 'Escape') fim(false); });
  inp.addEventListener('blur', () => fim(true));
}

async function tirarItem(c, it) {
  let msg = `${it.nome} saiu do Hub`;
  if (it.origem && NO_APP) {
    try { await invoke('devolver', { caminho: it.alvo }); msg += ' e voltou para a área de trabalho'; }
    catch (e) { msg += ` (o arquivo continua guardado: ${e})`; }
  }
  c.itens.splice(c.itens.indexOf(it), 1);
  gravar(); montarCarrossel(); aviso(msg);
}

async function trocarCapa(it) {
  const r = await escolher({ multiple: false, title: 'Escolher a capa', filters: [{ name: 'Imagens', extensions: ['jpg', 'jpeg', 'png', 'webp'] }] });
  if (!r) return;
  try { it.capa = await invoke('copiar_capa', { origem: Array.isArray(r) ? r[0] : r }); gravar(); montarCarrossel(); }
  catch (e) { aviso(`Capa não trocada: ${e}`, true); }
}

function menuItem(e, c, it) {
  const i = c.itens.indexOf(it);
  const mover = (para) => { c.itens.splice(i, 1); c.itens.splice(para, 0, it); car.ultimo[c.id] = para; gravar(); montarCarrossel(); };
  const outras = dados.categorias.filter((x) => x !== c);
  abrirMenu(e.clientX, e.clientY, [
    { rotulo: 'Abrir', acao: () => lancar(it, car.els[i]) },
    { rotulo: 'Renomear', acao: () => { irPara(i); setTimeout(() => renomearItem(c, it), 60); } },
    { rotulo: 'Trocar a capa…', acao: () => trocarCapa(it), oculto: !NO_APP },
    { rotulo: 'Voltar à capa original', acao: () => { delete it.capa; gravar(); montarCarrossel(); }, oculto: !it.capa || !NO_APP },
    'sep',
    { rotulo: 'Levar para o começo', acao: () => mover(0), desativado: i === 0 },
    { rotulo: 'Uma posição para a esquerda', acao: () => mover(i - 1), desativado: i === 0 },
    { rotulo: 'Uma posição para a direita', acao: () => mover(i + 1), desativado: i === c.itens.length - 1 },
    ...(outras.length ? ['sep', { titulo: 'Mover para' }, ...outras.map((o) => ({ rotulo: o.nome, acao: () => { c.itens.splice(i, 1); o.itens.push(it); gravar(); montarCarrossel(); aviso(`${it.nome} foi para ${o.nome}`); } }))] : []),
    'sep',
    { rotulo: it.origem ? 'Tirar do Hub (volta para a área de trabalho)' : 'Tirar do Hub', perigo: true, acao: () => tirarItem(c, it) },
  ]);
}

// ---------- notificações dos sites (balão ao lado da bolinha) ----------
function temaBalao() {
  const c = getComputedStyle(document.documentElement);
  const v = (k) => c.getPropertyValue(`--${k}`).trim();
  return { fundo: v('fundo'), superficie: v('superficie'), texto: v('texto'), 'texto-2': v('texto-2'), 'texto-3': v('texto-3'), acento: v('acento'), borda: v('borda'), raio: v('raio-cartao') };
}
const simboloDe = (id) => { const s = document.getElementById(`i-${id}`); return s ? { viewBox: s.getAttribute('viewBox'), html: s.innerHTML } : null; };
let avisosPendentes = [];
async function mostrarBalao(n) {
  if (!n.registrado) { window.Historico?.doBalao(n); n.registrado = true; }
  // durante o foco, aviso de site espera o fim (já está no Histórico)
  if (window.Foco?.segurar(n)) return;
  window.RostoVivo?.pular();
  const ok = await invoke('balao_mostrar', { aviso: { ...n, tema: temaBalao() } }).catch(() => true);
  // tela cheia (jogo, apresentação): mostra quando liberar; aviso feito para o jogo já perdeu o sentido depois
  if (!ok && !n.durante_jogo) avisosPendentes.push(n);
}
function soltarPendentes() { if (avisosPendentes.length) { const p = avisosPendentes; avisosPendentes = []; p.forEach(mostrarBalao); } }
setInterval(soltarPendentes, 20_000);

// ---------- modo jogo: o Rust percebe o jogo na frente, esconde o Hub e avisa aqui ----------
let jogosInformados = '';
function informarJogos() {
  const exes = dados.categorias.filter((c) => /jogo|game/i.test(c.nome))
    .flatMap((c) => c.itens.flatMap((it) => [it.alvo, it.origem]))
    .filter((x) => typeof x === 'string' && /\.exe$/i.test(x));
  const chave = exes.join('|');
  if (chave === jogosInformados) return;
  jogosInformados = chave;
  invoke('jogos_conhecidos', { lista: exes }).catch(() => {});
}
function ligarModoJogo() {
  if (!NO_APP) return;
  informarJogos();
  TAURI.event.listen('modo-jogo', ({ payload: jogando }) => {
    // janela escondida já não desenha; isto só garante que nenhuma animação fique rodando à toa
    document.documentElement.classList.toggle('jogando', !!jogando);
    if (!jogando) setTimeout(soltarPendentes, 1500);
  });
}

// sites com sino ligado ficam abertos em segundo plano, para avisar mesmo sem a aba ter sido aberta
function prepararSites() {
  if (!NO_APP || dados.silenciar) return;
  for (const x of (dados.sites || []).filter((s) => s.ativo && s.notificar && !usaApp(s))) {
    invoke('web_preparar', { nome: x.id, url: x.url }).catch(() => {});
  }
}

function ligarNotificacoes() {
  $('#ap-silenciar').checked = !!dados.silenciar;
  $('#ap-silenciar').onchange = (e) => {
    dados.silenciar = e.target.checked; gravar();
    if (dados.silenciar) { avisosPendentes = []; if (NO_APP) TAURI.event.emitTo('balao', 'balao-limpar', null); } else prepararSites();
    aviso(dados.silenciar ? 'Notificações silenciadas' : 'Notificações ligadas');
  };
  if (!NO_APP) return;
  TAURI.event.listen('notificacao-site', ({ payload: n }) => {
    const s = siteDe(n.site);
    if (dados.silenciar || !s?.notificar) return;
    if (estado.modo === 'painel' && estado.aba === n.site) return; // já está olhando a conversa
    mostrarBalao({ ...n, nome: s.nome, simbolo: simboloDe(s.icone || 'globo') });
  });
  TAURI.event.listen('hub-abrir-site', async ({ payload }) => {
    if (payload.id) invoke('notificacao_clicada', { id: payload.id }).catch(() => {});
    if (estado.modo === 'bolha') await abrirPainel();
    if (payload.site === 'atualizacao') return window.Config?.abrirEm('recursos');
    mostrarAba(payload.site === 'hub' ? 'inicio' : payload.site);
  });
  TAURI.event.listen('hub-silenciar', () => {
    dados.silenciar = true; gravar(); avisosPendentes = [];
    $('#ap-silenciar').checked = true;
    aviso('Notificações silenciadas. Para religar: Aparência → Notificações.');
  });
  prepararSites();
}

// ---------- navegadores do PC: entram sozinhos na categoria Navegadores ----------
async function sincronizarNavegadores() {
  if (!NO_APP) return;
  const navs = await invoke('navegadores').catch(() => []);
  dados.navegadoresVistos ||= [];
  const novos = navs.filter((n) => !dados.navegadoresVistos.includes(n.caminho.toLowerCase()));
  if (!novos.length) return;
  let cat = dados.categorias.find((c) => /navegador/i.test(c.nome));
  if (!cat) { cat = { id: novoId(), nome: 'Navegadores', itens: [] }; dados.categorias.push(cat); }
  const ja = new Set(todosItens().flatMap(({ it }) => [it.alvo, it.origem].filter(Boolean).map((x) => x.toLowerCase())));
  let entrou = 0;
  for (const n of novos) {
    // vistos uma vez: se a pessoa tirar o navegador do Hub, ele não volta sozinho
    dados.navegadoresVistos.push(n.caminho.toLowerCase());
    if (ja.has(n.caminho.toLowerCase()) || todosItens().some(({ it }) => it.nome.toLowerCase() === n.nome.toLowerCase())) continue;
    const ic = await invoke('icone', { caminho: n.caminho }).catch(() => null);
    cat.itens.push({ id: novoId(), nome: n.nome, alvo: n.caminho, origem: null, url: null, icone: ic });
    entrou++;
  }
  gravar();
  if (entrou && !$('#v-inicio').hidden) renderInicio();
}

// ---------- menu de contexto ----------
function abrirMenu(x, y, opcoes) {
  const m = $('#menu');
  m.replaceChildren();
  for (const o of opcoes) {
    if (o === 'sep') { if (m.lastChild && !m.lastChild.classList.contains('sep')) m.append(el('div', { class: 'sep' })); continue; }
    if (o.oculto) continue;
    if (o.titulo) { m.append(el('div', { class: 'titulo' }, o.titulo)); continue; }
    const b = el('button', { role: 'menuitem', class: o.perigo ? 'perigo' : null, disabled: !!o.desativado }, o.rotulo);
    b.onclick = () => { fecharMenu(); o.acao?.(); };
    m.append(b);
  }
  if (m.lastChild?.classList.contains('sep')) m.lastChild.remove();
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = `${clamp(x, 6, innerWidth - r.width - 6)}px`;
  m.style.top = `${clamp(y, 6, innerHeight - r.height - 6)}px`;
  m.querySelector('button:not(:disabled)')?.focus();
}
function fecharMenu() { $('#menu').hidden = true; }

// ---------- importar (programas instalados, arquivos soltos, Adicionar) ----------
async function abrirImportar(lista, titulo = 'Programas instalados', catPadrao = null) {
  estado.voltarPara = estado.vista === 'categoria' ? 'categoria' : 'inicio';
  mostrarVista('importar');
  $('#imp-titulo').textContent = titulo;
  $('#imp-busca').value = '';
  $('#imp-guardar').checked = dados.prefs.guardar !== false;
  const box = $('#imp-lista');
  box.regs = [];
  box.replaceChildren(el('p', { class: 'msg-info', style: 'padding:10px' }, 'Lendo os programas instalados…'));
  contarImportar();
  let itens = lista;
  if (!itens) itens = NO_APP ? await invoke('instalados').catch(() => []) : INSTALADOS_EXEMPLO;
  const ja = new Set(todosItens().flatMap(({ it }) => [it.alvo, it.origem, appidDe(it) && `steam:${appidDe(it)}`].filter(Boolean).map((s) => s.toLowerCase())));
  const porNome = (nome) => dados.categorias.find((c) => norm(c.nome) === norm(nome));
  const regs = itens.map((m) => {
    const steam = appidDe({ url: m.url });
    const jaTem = ja.has(m.caminho.toLowerCase()) || (steam && ja.has(`steam:${steam}`));
    // da lista de instalados nada vem marcado (você escolhe); arquivos soltos vêm marcados
    const cb = el('input', { type: 'checkbox', checked: !jaTem && !!lista && m.tipo !== 'arquivo', disabled: jaTem, 'aria-label': `Adicionar ${m.nome}` });
    const sel = el('select', { 'aria-label': 'Categoria' }, ...dados.categorias.map((c) => el('option', { value: c.id }, c.nome)));
    const cat = (catPadrao && dados.categorias.some((c) => c.id === catPadrao) ? catPadrao : (porNome(m.sugestao) || dados.categorias[0]).id);
    sel.value = cat;
    const fig = el('div', { class: 'sem-icone' }, m.tipo === 'pasta' ? icone('pasta') : (m.nome[0] || '?').toUpperCase());
    const nome = el('span', { class: 'nome' }, m.nome, jaTem ? el('small', {}, 'já está no Hub') : m.publica ? el('small', {}, 'área de trabalho pública') : null);
    const linha = el('label', { class: `imp-item${jaTem ? ' ja' : ''}`, role: 'listitem' }, cb, fig, nome, sel);
    cb.addEventListener('change', contarImportar);
    return { m, cb, sel, fig, linha, grupo: lista ? '' : m.tipo === 'sistema' ? 'Ferramentas do Windows' : dados.categorias.find((c) => c.id === cat)?.nome || '', busca: norm(m.nome), icone: null, capa: null, appid: steam };
  });
  box.replaceChildren();
  if (!regs.length) box.append(el('p', { class: 'msg-info', style: 'padding:10px' }, 'Nada encontrado.'));
  // agrupa pela categoria sugerida, na ordem das categorias
  const grupos = [...new Set([...dados.categorias.map((c) => c.nome), ...regs.map((r) => r.grupo).filter((g) => g !== 'Ferramentas do Windows'), 'Ferramentas do Windows'])];
  for (const g of grupos) {
    const doGrupo = regs.filter((r) => r.grupo === g);
    if (!doGrupo.length) continue;
    if (g) { const t = el('div', { class: 'imp-sec' }, `${g} · ${doGrupo.length}`); doGrupo.forEach((r) => (r.titulo = t)); box.append(t); }
    box.append(...doGrupo.map((r) => r.linha));
  }
  box.regs = regs;
  $('#imp-guardar-rot').hidden = !regs.some((r) => r.m.mesa);
  contarImportar();
  carregarFiguras(regs);
}

function filtrarImportar() {
  const q = norm($('#imp-busca').value.trim());
  const regs = $('#imp-lista').regs || [];
  for (const r of regs) r.linha.hidden = !!q && !r.busca.includes(q);
  for (const t of new Set(regs.map((r) => r.titulo).filter(Boolean))) t.hidden = regs.every((r) => r.titulo !== t || r.linha.hidden);
}

// ícones aos poucos (4 de cada vez), para a lista aparecer logo
async function carregarFiguras(regs) {
  const fila = [...regs];
  const trabalhar = async () => { while (fila.length) { const r = fila.shift(); if ($('#imp-lista').regs !== regs) return; await carregarFigura(r); } };
  await Promise.all([trabalhar(), trabalhar(), trabalhar(), trabalhar()]);
}

async function carregarFigura(reg) {
  if (!NO_APP) return;
  const trocar = (cls, url, reserva) => {
    const im = el('img', { class: cls, alt: '', src: url });
    im.onerror = () => { if (reserva) { im.src = reserva; reserva = null; } else im.replaceWith(reg.fig); };
    reg.fig.replaceWith(im);
  };
  if (reg.appid) {
    // jogo da Steam: a capa no lugar do ícone (o atalho steam:// não tem ícone próprio)
    reg.capa = await invoke('steam_capa', { appid: reg.appid }).catch(() => null);
    trocar('capa', CDN_CAPA(reg.appid), reg.capa && src(reg.capa));
    return;
  }
  reg.icone = await invoke('icone', { caminho: reg.m.caminho }).catch(() => null);
  if (reg.icone) trocar('', src(reg.icone));
}

function contarImportar() {
  const n = ($('#imp-lista').regs || []).filter((r) => r.cb.checked).length;
  $('#imp-conta').textContent = `${n} marcado${n === 1 ? '' : 's'}`;
  const b = $('#b-imp-ok');
  b.textContent = n ? `Adicionar ${n}` : 'Adicionar';
  b.disabled = !n;
}

async function confirmarImportar() {
  const regs = ($('#imp-lista').regs || []).filter((r) => r.cb.checked);
  const guardar = $('#imp-guardar').checked;
  dados.prefs.guardar = guardar;
  $('#b-imp-ok').disabled = true;
  const publicos = [];
  let n = 0, ficaram = 0;
  for (const r of regs) {
    const c = dados.categorias.find((x) => x.id === r.sel.value);
    const it = { id: novoId(), nome: r.m.nome, alvo: r.m.caminho, origem: null, url: r.m.url || null, appid: r.appid, icone: r.icone, capaLocal: r.capa };
    if (guardar && r.m.mesa && r.m.tipo !== 'pasta' && NO_APP) {
      try { it.alvo = await invoke('guardar', { caminho: r.m.caminho }); it.origem = r.m.caminho; }
      catch { if (r.m.publica) publicos.push(it); else ficaram++; }
    }
    c.itens.push(it);
    n++;
  }
  if (publicos.length) {
    aviso('O Windows vai pedir permissão para tirar os atalhos da área de trabalho pública');
    estado.segurar = true;
    const novos = await invoke('guardar_admin', { caminhos: publicos.map((it) => it.alvo) }).catch(() => []);
    estado.segurar = false;
    W?.setFocus();
    publicos.forEach((it, i) => { if (novos[i]) { it.origem = it.alvo; it.alvo = novos[i]; } else ficaram++; });
  }
  gravar();
  aviso(`${n} adicionado${n === 1 ? '' : 's'}${ficaram ? `; ${ficaram} continua${ficaram === 1 ? '' : 'm'} na área de trabalho` : ''}`);
  if (estado.voltarPara === 'categoria' && catAtual()) { mostrarVista('categoria'); montarCarrossel(true); }
  else mostrarVista('inicio');
}

async function importarSteam() {
  if (!NO_APP) return aviso('No app, isto lê os jogos instalados na Steam.');
  const jogos = await invoke('steam_jogos').catch(() => []);
  if (!jogos.length) return aviso('Não achei jogos da Steam neste PC.', true);
  let c = dados.categorias.find((x) => norm(x.nome) === 'jogos');
  if (!c) { c = { id: novoId(), nome: 'Jogos', itens: [] }; dados.categorias.unshift(c); }
  const ja = new Set(todosItens().map(({ it }) => appidDe(it)).filter(Boolean));
  const novos = jogos.filter((j) => !ja.has(j.appid));
  for (const j of novos) c.itens.push({ id: novoId(), nome: j.nome, alvo: `steam://rungameid/${j.appid}`, appid: j.appid, capaLocal: j.capa || null });
  gravar(); renderInicio();
  aviso(novos.length ? `${novos.length} jogo${novos.length === 1 ? '' : 's'} da Steam em ${c.nome}` : 'Os jogos da Steam já estão todos aqui.');
}

async function escolher(opcoes) {
  estado.segurar = true;
  try {
    if (TAURI?.dialog?.open) return await TAURI.dialog.open(opcoes);
    return await invoke('plugin:dialog|open', { options: opcoes });
  } catch { return null; }
  finally { estado.segurar = false; W?.setFocus(); }
}

async function adicionarArquivo() {
  if (!NO_APP) return aviso('No app, isto abre o seletor de arquivos.');
  const r = await escolher({ multiple: true, title: 'Escolher programas ou atalhos', filters: [{ name: 'Programas e atalhos', extensions: ['exe', 'lnk', 'url', 'bat', 'cmd', 'appref-ms'] }, { name: 'Todos os arquivos', extensions: ['*'] }] });
  if (!r) return;
  const itens = await invoke('descrever', { caminhos: Array.isArray(r) ? r : [r] }).catch(() => []);
  abrirImportar(itens, 'Adicionar', estado.cat);
}

// ---------- arrastar e soltar (na bolinha ou no painel) ----------
function ligarSoltar() {
  if (!NO_APP) return;
  const limpar = () => { $('#bolha').classList.remove('alvo'); $('#soltar').hidden = true; $('#ch-soltar').hidden = true; };
  const noChat = () => estado.modo === 'painel' && estado.aba === 'chat' && estado.vista === 'chat';
  TAURI.webview.getCurrentWebview().onDragDropEvent(async ({ payload }) => {
    if (payload.type === 'enter' || payload.type === 'over') {
      if (estado.modo === 'bolha') $('#bolha').classList.add('alvo');
      else if (noChat()) $('#ch-soltar').hidden = false;
      else if (estado.aba === 'atalhos') $('#soltar').hidden = false;
      return;
    }
    limpar();
    if (payload.type !== 'drop' || !payload.paths?.length) return;
    // arquivo solto no chat vai para o assistente ler (PDF ou texto)
    if (noChat()) return window.Chat?.soltar(payload.paths);
    const itens = await invoke('descrever', { caminhos: payload.paths }).catch(() => []);
    if (!itens.length) return;
    const naCategoria = estado.modo === 'painel' && estado.aba === 'atalhos' && estado.vista === 'categoria' ? estado.cat : null;
    if (estado.modo === 'bolha') await abrirPainel();
    if (estado.aba !== 'atalhos') await mostrarAba('atalhos');
    abrirImportar(itens, 'Guardar no Hub', naCategoria);
  });
}

// ---------- teclado ----------
function ligarTeclado() {
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    const digitando = t.matches?.('input, select, textarea');
    if (e.key === 'Escape') {
      if (!$('#menu').hidden) return fecharMenu();
      if (digitando && t.id === 'busca' && t.value) { limparBusca(); return; }
      if (estado.modo !== 'painel') return;
      if (estado.aba === 'atalhos' && estado.vista === 'categoria') return comTransicao(() => mostrarVista('inicio'));
      if (estado.aba === 'atalhos' && estado.vista === 'importar') return voltarImportar();
      if (PAGINAS.includes(estado.vista)) return voltarPagina();
      return recolher();
    }
    if (estado.modo !== 'painel' || estado.aba !== 'atalhos') return;
    if (estado.vista === 'inicio') {
      if (t.id === 'busca') {
        const res = $('#resultados').achados || [];
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); buscaSel = clamp(buscaSel + (e.key === 'ArrowDown' ? 1 : -1), 0, res.length - 1); buscar(); }
        if (e.key === 'Enter' && res[buscaSel]) lancar(res[buscaSel].it);
        return;
      }
      if (!digitando && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) $('#busca').focus();
      return;
    }
    if (estado.vista !== 'categoria' || digitando || !$('#menu').hidden) return;
    const c = catAtual(), i = Math.round(car.alvo);
    const mapa = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, PageDown: 5, PageUp: -5 };
    if (e.key in mapa) { e.preventDefault(); irPara(car.alvo + mapa[e.key]); return; }
    if (e.key === 'Home') return irPara(0);
    if (e.key === 'End') return irPara(car.els.length - 1);
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); return lancar(c.itens[i], car.els[i]); }
    if (e.key === 'F2' && c.itens[i]) return renomearItem(c, c.itens[i]);
    if (e.key === 'Backspace') return comTransicao(() => mostrarVista('inicio'));
    if (e.key.length === 1 && /\S/.test(e.key)) {
      // pula para o próximo item que começa com a letra
      const l = norm(e.key), n = c.itens.length;
      for (let k = 1; k <= n; k++) { const j = (i + k) % n; if (norm(c.itens[j].nome).startsWith(l)) return irPara(j); }
    }
  });
}

function voltarImportar() {
  if (estado.voltarPara === 'categoria' && catAtual()) { mostrarVista('categoria'); montarCarrossel(); }
  else mostrarVista('inicio');
}

// ---------- aparência: rosto do Hub (por partes) + temas + cores do painel ----------
const TEMAS = {
  ambar: { nome: 'Âmbar', d: 'O padrão da casa', fundo: '#1b1a19', texto: '#efece8', acento: '#f2a33a', acento2: '#ffcf8a', fonte: 'sistema', raio: 14,
    rosto: { moldura: 'aneis', olhos: 'barras', boca: 'nenhuma', acessorio: 'telhado' } },
  pixel: { nome: 'Pixel', d: '8 bits: rosto em pixel, fonte pixelada, sombra dura', fundo: '#1a1c2c', texto: '#f4f4f4', acento: '#ffcd75', acento2: '#38b764', fonte: 'pixel', raio: 0,
    rosto: { moldura: 'pixel', olhos: 'quadrados', boca: 'sorriso', acessorio: 'antena' } },
  deco: { nome: 'Art déco sombrio', d: 'Máscara de latão, ocultismo dos anos 20 (clima Deadlock)', fundo: '#15120f', texto: '#e9dcc2', acento: '#c9a55c', acento2: '#4fa39b', fonte: 'deco', raio: 4, caixa: 'uppercase', espaco: '.1em',
    rosto: { moldura: 'deco', olhos: 'sonolentos', boca: 'nenhuma', acessorio: 'chifres' } },
  arcano: { nome: 'Arcano dourado', d: 'Moldura hexagonal com gema arcana (clima LoL)', fundo: '#010a13', texto: '#f0e6d2', acento: '#c8aa6e', acento2: '#0ac8b9', fonte: 'arcano', raio: 2, caixa: 'uppercase', espaco: '.06em',
    rosto: { moldura: 'hex', olhos: 'pontos', boca: 'nenhuma', acessorio: 'coroa' } },
  hud: { nome: 'HUD holográfico', d: 'Visor de assistente de armadura (clima Jarvis)', fundo: '#041019', texto: '#d4f3ff', acento: '#38cfff', acento2: '#7ff3ff', fonte: 'hud', raio: 3,
    rosto: { moldura: 'hud', olhos: 'visor', boca: 'nenhuma', acessorio: 'nenhum' } },
  orbe: { nome: 'Orbe', d: 'Assistente de voz com fone, roxo e ciano', fundo: '#100f18', texto: '#ecebf5', acento: '#8b5cf6', acento2: '#22d3ee', fonte: 'sistema', raio: 20,
    rosto: { moldura: 'orbe', olhos: 'pontos', boca: 'sorriso', acessorio: 'fone' } },
  neon: { nome: 'Neon', d: 'Synthwave: rosa e ciano, olhos felizes', fundo: '#140826', texto: '#f7ebff', acento: '#ff3ea5', acento2: '#2de2e6', fonte: 'hud', raio: 10,
    rosto: { moldura: 'orbe', olhos: 'felizes', boca: 'nenhuma', acessorio: 'antena' } },
  terminal: { nome: 'Terminal', d: 'Verde no preto, olhos de cursor', fundo: '#050905', texto: '#bff7b8', acento: '#3cff6e', acento2: '#3cff6e', fonte: 'mono', raio: 2,
    rosto: { moldura: 'simples', olhos: 'quadrados', boca: 'reta', acessorio: 'nenhum' } },
  papel: { nome: 'Papel', d: 'Claro, para usar de dia', fundo: '#f6f3ee', texto: '#201d19', acento: '#d9480f', acento2: '#0e7490', fonte: 'sistema', raio: 12,
    rosto: { moldura: 'aneis', olhos: 'barras', boca: 'sorriso', acessorio: 'telhado' } },
};
const FONTES = {
  sistema: { nome: 'Segoe (sistema)', texto: '"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif', titulo: '"Segoe UI Variable Display","Segoe UI Semibold","Segoe UI",system-ui,sans-serif' },
  pixel: { nome: 'Pixel', texto: '"Pixelify Sans","Segoe UI",sans-serif', titulo: '"Pixelify Sans","Segoe UI",sans-serif' },
  hud: { nome: 'Técnica (Bahnschrift)', texto: 'Bahnschrift,"Segoe UI",sans-serif', titulo: 'Bahnschrift,"Segoe UI",sans-serif' },
  deco: { nome: 'Serifa clássica', texto: '"Segoe UI Variable Text","Segoe UI",sans-serif', titulo: '"Palatino Linotype",Constantia,Georgia,serif' },
  arcano: { nome: 'Serifa de cerimônia', texto: '"Segoe UI Variable Text","Segoe UI",sans-serif', titulo: 'Constantia,"Palatino Linotype",Georgia,serif' },
  mono: { nome: 'Mono (Cascadia)', texto: '"Cascadia Mono",Consolas,monospace', titulo: '"Cascadia Mono",Consolas,monospace' },
};
const PARTES = {
  moldura: { aneis: 'Anéis', simples: 'Simples', hud: 'HUD', orbe: 'Orbe', deco: 'Art déco', hex: 'Hexágono', pixel: 'Pixel' },
  olhos: { barras: 'Barras', pontos: 'Pontos', felizes: 'Felizes', visor: 'Visor', quadrados: 'Quadrados', sonolentos: 'Sonolentos' },
  boca: { nenhuma: 'Sem boca', sorriso: 'Sorriso', reta: 'Reta', o: 'Surpresa' },
  acessorio: { nenhum: 'Nenhum', telhado: 'Telhado', antena: 'Antena', fone: 'Fone', coroa: 'Coroa', chifres: 'Chifres' },
};
const AMOSTRAS = ['#f2a33a', '#ff5d5d', '#ff3ea5', '#8b5cf6', '#38cfff', '#3cff6e', '#c9a55c', '#f4f4f4'];
const ANIM_PADRAO = { piscar: true, girar: true, respirar: false };

function luminancia(hex) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function misturar(a, b, p) { // a*(1-p) + b*p, em hex
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const c = [16, 8, 0].map((s) => Math.round(((x >> s) & 255) * (1 - p) + ((y >> s) & 255) * p));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
// modo claro/escuro por cima do tema: converte só o fundo e o texto (e ajusta o destaque se ficar sem contraste)
const MODOS = { tema: ['Do tema', 'paleta'], escuro: ['Escuro', 'lua'], claro: ['Claro', 'sol'], sistema: ['Windows', 'monitor'] };
const sistemaEscuro = matchMedia('(prefers-color-scheme: dark)');
function comModo(t) {
  const modo = dados.aparencia.modo || 'tema';
  const querClaro = modo === 'claro' ? true : modo === 'escuro' ? false : modo === 'sistema' ? !sistemaEscuro.matches : null;
  if (querClaro === null || querClaro === luminancia(t.fundo) > 0.5) return t;
  if (querClaro) {
    const escurecer = (c) => (c && luminancia(c) > 0.4 ? misturar(c, '#000000', 0.4) : c);
    return { ...t, fundo: misturar('#f7f5f1', t.acento, 0.05), texto: misturar('#1d1b18', t.acento, 0.06), acento: escurecer(t.acento), acento2: escurecer(t.acento2) };
  }
  const clarear = (c) => (c && luminancia(c) < 0.08 ? misturar(c, '#ffffff', 0.35) : c);
  return { ...t, fundo: misturar('#15130f', t.acento, 0.05), texto: misturar('#ece8e1', t.acento, 0.05), acento: clarear(t.acento), acento2: clarear(t.acento2) };
}
let temaJanela;
function temaDasJanelas(claro) {
  // o tema da janela passa para todos os webviews (os sites seguem claro/escuro); "Windows" volta a seguir o sistema
  const alvo = (dados.aparencia.modo || 'tema') === 'sistema' ? null : claro ? 'light' : 'dark';
  if (!NO_APP || alvo === temaJanela) return;
  temaJanela = alvo;
  TAURI.window.getCurrentWindow().setTheme(alvo).catch(() => {});
  invoke('tema_sites', { modo: alvo || 'auto' }).catch(() => {});
}
sistemaEscuro.addEventListener('change', () => { if (dados.aparencia?.modo === 'sistema') { aplicarAparencia(); if (!$('#v-aparencia').hidden) renderAparencia(); } });
const temaEfetivo = () => {
  const base = TEMAS[dados.aparencia.tema] || TEMAS.ambar, c = dados.aparencia.custom;
  return { ...base, ...c, rosto: { ...base.rosto, ...(c.rosto || {}) } };
};
// cores do rosto: as escolhidas ou as derivadas do tema
function coresRosto(t) {
  const r = t.rosto;
  return {
    anel: r.corAnel || t.acento,
    anel2: r.corAnel2 || t.acento2 || t.acento,
    olho: r.corOlho || misturar(t.texto, t.acento, 0.45),
    vidro: r.corVidro || misturar(t.fundo, t.acento, 0.12),
  };
}

// ---------- desenho do rosto (SVG 64x64) ----------
let idRosto = 0;
function svgRosto(r, cor) {
  const id = `r${++idRosto}`;
  if (r.moldura === 'pixel') return svgRostoPixel(r, cor);
  const fundoEscuro = misturar(cor.vidro, '#000000', 0.45);
  const P = [];
  P.push(`<defs>
    <radialGradient id="${id}h" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${cor.anel}" stop-opacity="0"/><stop offset=".62" stop-color="${cor.anel}" stop-opacity=".24"/><stop offset="1" stop-color="${cor.anel}" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}v" cx="50%" cy="42%" r="58%"><stop offset="0" stop-color="${cor.vidro}" stop-opacity=".95"/><stop offset="1" stop-color="${fundoEscuro}" stop-opacity=".97"/></radialGradient>
    <linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${cor.anel}"/><stop offset="1" stop-color="${cor.anel2}"/></linearGradient></defs>`);
  P.push(`<g class="respira">`);
  P.push(`<circle class="halo" cx="32" cy="32" r="32" fill="url(#${id}h)"/>`);
  const cabeca = r.moldura === 'hex' ? 22 : 23.5;
  P.push(`<circle cx="32" cy="32" r="${cabeca}" fill="url(#${id}v)"/>`);
  const anel = (raio, larg, extra = '') => `<circle cx="32" cy="32" r="${raio}" fill="none" stroke="${cor.anel}" stroke-width="${larg}" ${extra}/>`;
  switch (r.moldura) {
    case 'simples':
      P.push(anel(27.5, 2.2));
      break;
    case 'hud':
      P.push(anel(24.5, 1, 'opacity=".8"'));
      P.push(`<circle class="gira" cx="32" cy="32" r="30.5" fill="none" stroke="${cor.anel}" stroke-width="1" stroke-dasharray="14 4 2 4"/>`);
      P.push(`<circle class="gira-r" cx="32" cy="32" r="18" fill="none" stroke="${cor.anel2}" stroke-width=".8" stroke-dasharray="6 3" opacity=".6"/>`);
      P.push(`<path d="M32 .5v4.5M32 59v4.5M.5 32h4.5M59 32h4.5" stroke="${cor.anel}" stroke-width="1.4" stroke-linecap="round"/>`);
      break;
    case 'orbe':
      P.push(`<circle cx="32" cy="32" r="27" fill="none" stroke="url(#${id}g)" stroke-width="3.2"/>`);
      P.push(`<circle class="pulsa" cx="32" cy="32" r="23.8" fill="none" stroke="url(#${id}g)" stroke-width="1.2" opacity=".35"/>`);
      P.push(`<g class="gira-l"><circle cx="32" cy="5" r="1.6" fill="${cor.anel2}"/></g>`);
      break;
    case 'deco': {
      P.push(anel(28.8, 1.3), anel(26.4, .6, 'opacity=".7"'));
      const raios = [];
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2, l = i % 2 ? 1.6 : 3.2;
        const [c, s2] = [Math.cos(ang), Math.sin(ang)];
        raios.push(`M${(32 + c * 29.6).toFixed(2)} ${(32 + s2 * 29.6).toFixed(2)}L${(32 + c * (29.6 + l)).toFixed(2)} ${(32 + s2 * (29.6 + l)).toFixed(2)}`);
      }
      P.push(`<path d="${raios.join('')}" stroke="${cor.anel}" stroke-width=".8" opacity=".85"/>`);
      P.push([[32, 3.2], [60.8, 32], [32, 60.8], [3.2, 32]].map(([x, y]) => `<path d="M${x} ${y - 2.2}l2.2 2.2-2.2 2.2-2.2-2.2z" fill="${cor.anel2}"/>`).join(''));
      P.push(`<path d="M21 23.5 32 19l11 4.5" fill="none" stroke="${cor.anel}" stroke-width=".7" opacity=".6"/>`);
      break;
    }
    case 'hex': {
      const hex = (raio) => Array.from({ length: 6 }, (_, i) => { const ang = -Math.PI / 2 + (i * Math.PI) / 3; return `${(32 + Math.cos(ang) * raio).toFixed(2)},${(32 + Math.sin(ang) * raio).toFixed(2)}`; }).join(' ');
      P.push(`<polygon points="${hex(29.5)}" fill="none" stroke="${cor.anel}" stroke-width="1.8" stroke-linejoin="round"/>`);
      P.push(`<polygon points="${hex(25.5)}" fill="none" stroke="${cor.anel}" stroke-width=".7" opacity=".5"/>`);
      P.push(`<path d="M32 .8l3.2 3.6L32 8l-3.2-3.6z" fill="${cor.anel2}"/><path d="M32 63.2l2.2-2.6L32 58l-2.2 2.6z" fill="${cor.anel2}" opacity=".8"/>`);
      break;
    }
    default: // anéis
      P.push(anel(28.6, 1.4, 'opacity=".9"'));
      P.push(`<circle class="gira" cx="32" cy="32" r="25.4" fill="none" stroke="${cor.anel}" stroke-width=".8" stroke-dasharray="3 5" opacity=".45"/>`);
      P.push(anel(21.2, 1, 'opacity=".7"'));
      P.push(`<g class="gira-l"><circle cx="32" cy="3.4" r="1.2" fill="${cor.olho}"/></g><g class="gira-r"><circle cx="32" cy="6.6" r=".85" fill="${cor.olho}"/></g>`);
  }
  // olhos
  const o = cor.olho;
  const olhos = {
    barras: `<rect class="pisca" x="20.5" y="29" width="9" height="3.6" rx="1.8" fill="${o}"/><rect class="pisca" x="34.5" y="29" width="9" height="3.6" rx="1.8" fill="${o}"/>`,
    pontos: `<circle class="pisca" cx="26" cy="31" r="2.4" fill="${o}"/><circle class="pisca" cx="38" cy="31" r="2.4" fill="${o}"/>`,
    felizes: `<path d="M21 33.2q4.5-5.4 9 0M34 33.2q4.5-5.4 9 0" fill="none" stroke="${o}" stroke-width="2.4" stroke-linecap="round"/>`,
    visor: `<rect class="pisca" x="18" y="29.3" width="28" height="3.4" rx="1.7" fill="${o}"/>`,
    quadrados: `<rect class="pisca" x="21.5" y="28" width="6" height="6" fill="${o}"/><rect class="pisca" x="36.5" y="28" width="6" height="6" fill="${o}"/>`,
    sonolentos: `<path class="pisca" d="M20.5 30h9a4.5 3.6 0 0 1-9 0z" fill="${o}"/><path class="pisca" d="M34.5 30h9a4.5 3.6 0 0 1-9 0z" fill="${o}"/>`,
  };
  // .olhar segue o cursor (rosto-vivo.js); .olhos troca de forma com a expressão (feliz, sono, surpreso)
  P.push(`<g class="olhar"><g class="olhos">${olhos[r.olhos] || olhos.barras}</g><g class="olhos-feliz">${olhos.felizes}</g></g>`);
  const bocas = {
    sorriso: `<path d="M27 39.5q5 4.2 10 0" fill="none" stroke="${o}" stroke-width="1.8" stroke-linecap="round"/>`,
    reta: `<path d="M28.5 40.5h7" stroke="${o}" stroke-width="1.8" stroke-linecap="round"/>`,
    o: `<circle cx="32" cy="40.6" r="1.9" fill="none" stroke="${o}" stroke-width="1.5"/>`,
  };
  P.push(`<g class="boca">${bocas[r.boca] || ''}</g><g class="boca-o">${bocas.o}</g><g class="boca-feliz">${bocas.sorriso}</g>`);
  const a2 = cor.anel2, a1 = cor.anel;
  const acessorios = {
    telhado: `<path d="M24.5 22.5 32 16.8l7.5 5.7" fill="none" stroke="${o}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>`,
    antena: `<path d="M32 8.6V1.8" stroke="${a1}" stroke-width="1.4" stroke-linecap="round"/><circle cx="32" cy="1.6" r="1.9" fill="${a2}"/>`,
    fone: `<path d="M6.2 29A25.8 25.8 0 0 1 57.8 29" fill="none" stroke="${a1}" stroke-width="1.8" stroke-linecap="round"/><rect x="2.4" y="25.5" width="6.4" height="13" rx="2.6" fill="${a2}"/><rect x="55.2" y="25.5" width="6.4" height="13" rx="2.6" fill="${a2}"/><path d="M8.8 36q2 7 10 9" fill="none" stroke="${a1}" stroke-width="1.2" stroke-linecap="round"/><circle cx="19.4" cy="45.2" r="1.4" fill="${a2}"/>`,
    coroa: `<path d="M22.5 12.5l2-7.5 4.2 4 3.3-6 3.3 6 4.2-4 2 7.5z" fill="${a2}" stroke="${a1}" stroke-width=".8" stroke-linejoin="round"/>`,
    chifres: `<path d="M19.5 14.5C14.5 11 13.5 5.5 15.6 1.2 17 6 20 8.6 24 10.4z" fill="${a1}"/><path d="M44.5 14.5C49.5 11 50.5 5.5 48.4 1.2 47 6 44 8.6 40 10.4z" fill="${a1}"/>`,
  };
  P.push(acessorios[r.acessorio] || '');
  P.push('</g>');
  return P.join('');
}

// rosto em pixel art: grade 16x16 (cada pixel é um quadrado nítido)
function svgRostoPixel(r, cor) {
  const px = [];
  const pt = (x, y, c, cls = '') => px.push(`<rect${cls ? ` class="${cls}"` : ''} x="${x * 4}" y="${y * 4}" width="4" height="4" fill="${c}"/>`);
  const bloco = (x, y, w, h, c, cls) => px.push(`<rect class="${cls || ''}" x="${x * 4}" y="${y * 4}" width="${w * 4}" height="${h * 4}" fill="${c}"/>`);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5);
    if (d < 6.3) pt(x, y, cor.vidro); else if (d < 7.7) pt(x, y, cor.anel);
  }
  const o = cor.olho;
  // olhos e boca em grupos próprios, como no rosto vetorial (o olhar anda de pixel em pixel)
  const grupo = (cls, desenhar) => { px.push(`<g class="${cls}">`); desenhar(); px.push('</g>'); };
  px.push('<g class="olhar">');
  grupo('olhos', () => ({
    barras: () => { bloco(4, 7, 3, 2, o, 'pisca'); bloco(9, 7, 3, 2, o, 'pisca'); },
    pontos: () => { bloco(5, 7, 2, 2, o, 'pisca'); bloco(9, 7, 2, 2, o, 'pisca'); },
    felizes: () => { pt(4, 8, o); pt(5, 7, o); pt(6, 8, o); pt(9, 8, o); pt(10, 7, o); pt(11, 8, o); },
    visor: () => bloco(4, 7, 8, 2, o, 'pisca'),
    quadrados: () => { bloco(4, 6, 3, 3, o, 'pisca'); bloco(9, 6, 3, 3, o, 'pisca'); },
    sonolentos: () => { bloco(4, 8, 3, 1, o, 'pisca'); bloco(9, 8, 3, 1, o, 'pisca'); },
  }[r.olhos] || (() => {}))());
  grupo('olhos-feliz', () => { pt(4, 8, o); pt(5, 7, o); pt(6, 8, o); pt(9, 8, o); pt(10, 7, o); pt(11, 8, o); });
  px.push('</g>');
  const bocas = { sorriso: () => { pt(6, 11, o); pt(7, 12, o); pt(8, 12, o); pt(9, 11, o); }, reta: () => bloco(6, 11, 4, 1, o), o: () => bloco(7, 11, 2, 2, o) };
  grupo('boca', bocas[r.boca] || (() => {}));
  grupo('boca-o', bocas.o);
  grupo('boca-feliz', bocas.sorriso);
  ({
    telhado: () => { pt(6, 4, o); pt(7, 3, o); pt(8, 3, o); pt(9, 4, o); },
    antena: () => { pt(7, 0, cor.anel2); pt(8, 0, cor.anel2); },
    fone: () => { bloco(0, 6, 1, 4, cor.anel2); bloco(15, 6, 1, 4, cor.anel2); },
    coroa: () => { pt(5, 0, cor.anel2); pt(7, 0, cor.anel2); pt(8, 0, cor.anel2); pt(10, 0, cor.anel2); bloco(5, 1, 6, 1, cor.anel2); },
    chifres: () => { pt(2, 1, cor.anel); pt(3, 2, cor.anel); pt(13, 1, cor.anel); pt(12, 2, cor.anel); },
  }[r.acessorio] || (() => {}))();
  return `<g class="respira" shape-rendering="crispEdges">${px.join('')}</g>`;
}

function desenharRostos() {
  const t = temaEfetivo(), cor = coresRosto(t), anim = { ...ANIM_PADRAO, ...(dados.aparencia.custom.anim || t.anim || {}) };
  const marcar = (svg) => {
    svg.classList.toggle('sem-piscar', !anim.piscar);
    svg.classList.toggle('sem-girar', !anim.girar);
    svg.classList.toggle('sem-respirar', !anim.respirar);
  };
  for (const sel of ['#rosto', '#ap-rosto']) { const s = $(sel); s.innerHTML = svgRosto(t.rosto, cor); marcar(s); }
  $('#rosto').classList.toggle('px', t.rosto.moldura === 'pixel');
  $('#mini-rosto').innerHTML = svgRosto(t.rosto, cor);
}

function aplicarAparencia() {
  dados.aparencia ||= { tema: 'ambar', custom: {} };
  dados.aparencia.custom ||= {};
  if (!TEMAS[dados.aparencia.tema]) dados.aparencia.tema = 'ambar';
  const t = comModo(temaEfetivo()), raiz = document.documentElement, st = raiz.style, f = FONTES[t.fonte] || FONTES.sistema;
  raiz.dataset.tema = dados.aparencia.tema;
  const claro = luminancia(t.fundo) > 0.5;
  st.setProperty('--fundo', t.fundo);
  st.setProperty('--texto', t.texto);
  st.setProperty('--acento', t.acento);
  st.setProperty('--acento-2', t.acento2 || t.acento);
  st.setProperty('--acento-texto', luminancia(t.acento) > 0.36 ? '#14110d' : '#ffffff');
  st.setProperty('--raio-janela', `${t.raio}px`);
  st.setProperty('--raio', `${Math.round(t.raio * 0.57)}px`);
  st.setProperty('--raio-cartao', `${Math.round(t.raio * 0.86)}px`);
  st.setProperty('--fonte', f.texto);
  st.setProperty('--fonte-titulo', f.titulo);
  st.setProperty('--caixa-titulo', t.caixa || 'none');
  st.setProperty('--espaco-titulo', t.espaco || 'normal');
  st.colorScheme = claro ? 'light' : 'dark';
  if (claro) st.setProperty('--sombra', '0 10px 24px rgba(60, 50, 30, .18)'); else st.removeProperty('--sombra');
  raiz.dataset.modo = claro ? 'claro' : 'escuro';
  temaDasJanelas(claro);
  desenharRostos();
  if (NO_APP) TAURI.event.emitTo('balao', 'balao-tema', temaBalao()).catch(() => {});
}

function renderAparencia() {
  const a = dados.aparencia, t = temaEfetivo(), cor = coresRosto(t);
  $('#ap-modo').replaceChildren(...Object.entries(MODOS).map(([k, [nome, ic]]) => {
    const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String((a.modo || 'tema') === k), title: k === 'sistema' ? 'Segue o modo claro/escuro do Windows' : k === 'tema' ? 'Cada tema com as cores dele' : nome }, icone(ic), nome);
    b.onclick = () => { a.modo = k; gravar(); aplicarAparencia(); renderAparencia(); };
    return b;
  }));
  // partes do rosto: cada botão mostra o rosto atual com aquela opção
  for (const [parte, opcoes] of Object.entries(PARTES)) {
    $(`#ap-${parte}`).replaceChildren(...Object.entries(opcoes).map(([v, nome]) => {
      const b = el('button', { role: 'radio', 'aria-checked': String(t.rosto[parte] === v), 'aria-label': nome, title: nome });
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 64 64');
      svg.innerHTML = svgRosto({ ...t.rosto, [parte]: v }, cor);
      b.append(svg);
      b.onclick = () => ajustarRosto(parte, v);
      return b;
    }));
  }
  $('#ap-r-anel').value = cor.anel;
  $('#ap-r-anel2').value = cor.anel2;
  $('#ap-r-olho').value = cor.olho;
  $('#ap-r-vidro').value = cor.vidro;
  for (const b of $('#ap-amostras').children) b.setAttribute('aria-pressed', String(b.dataset.c === cor.anel));
  const anim = { ...ANIM_PADRAO, ...(a.custom.anim || {}) };
  for (const k of Object.keys(ANIM_PADRAO)) $(`#ap-a-${k}`).checked = anim[k];
  const r = a.custom.rosto || {};
  $('#b-ap-rosto-cores').disabled = !(r.corAnel || r.corAnel2 || r.corOlho || r.corVidro);
  // temas prontos
  $('#ap-temas').replaceChildren(...Object.entries(TEMAS).map(([id, p]) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 64 64');
    svg.innerHTML = svgRosto(p.rosto, coresRosto({ ...p, rosto: p.rosto }));
    const b = el('button', { class: 'ap-tema', role: 'radio', 'aria-checked': String(id === a.tema) },
      el('div', { class: 'previa' }, svg, el('span', { class: 'p-linhas' }, el('i'), el('i')), el('span', { class: 'p-pilula' })),
      el('strong', {}, p.nome), el('span', { class: 'd' }, p.d));
    for (const [k, v] of [['--p-fundo', p.fundo], ['--p-texto', p.texto], ['--p-acento', p.acento], ['--p-acento-2', p.acento2 || p.acento], ['--p-fonte', (FONTES[p.fonte] || FONTES.sistema).titulo]]) b.style.setProperty(k, v);
    b.onclick = () => { a.tema = id; a.custom = {}; aplicarAparencia(); gravar(); renderAparencia(); };
    return b;
  }));
  const ajustes = Object.keys(a.custom).length;
  $('#ap-base').textContent = `(sobre ${TEMAS[a.tema].nome}${ajustes ? ', com ajustes' : ''})`;
  $('#b-ap-limpar').disabled = !ajustes;
  $('#ap-acento').value = t.acento;
  $('#ap-acento2').value = t.acento2 || t.acento;
  $('#ap-fundo').value = t.fundo;
  $('#ap-texto').value = t.texto;
  $('#ap-raio').value = t.raio;
  $('#ap-raio-v').textContent = `${t.raio}px`;
  $('#ap-fonte').value = t.fonte;
}

// lista de abas de sites na Aparência
function renderSites() {
  $('#ap-sites').replaceChildren(...dados.sites.map((x, i) => {
    const cb = el('input', { type: 'checkbox', checked: !!x.ativo, 'aria-label': `Mostrar ${x.nome}` });
    cb.onchange = () => { x.ativo = cb.checked; if (!x.ativo && NO_APP) invoke('web_fechar', { nome: x.id }); gravar(); renderAbas(); };
    const tirar = SITES_PADRAO.some((p) => p.id === x.id) ? el('span') : el('button', { class: 'btn-icone', title: 'Tirar da lista', 'aria-label': `Tirar ${x.nome}` }, icone('fechar'));
    if (tirar.tagName === 'BUTTON') tirar.onclick = () => { dados.sites.splice(i, 1); if (NO_APP) invoke('web_fechar', { nome: x.id }); gravar(); renderAbas(); renderSites(); };
    let modo = el('span');
    if (temApp(x)) {
      modo = el('button', { type: 'button', class: `site-modo${usaApp(x) ? ' app' : ''}`, title: usaApp(x) ? 'O ícone abre o app instalado no PC. Clique para voltar a abrir dentro do Hub.' : 'Abre dentro do Hub. Clique para o ícone abrir o app instalado no PC.' }, usaApp(x) ? 'App do PC' : 'No Hub');
      modo.onclick = (e) => { e.preventDefault(); e.stopPropagation(); if (usaApp(x)) delete x.pc; else x.pc = true; if (usaApp(x) && NO_APP) invoke('web_fechar', { nome: x.id }); gravar(); renderAbas(); renderSites(); };
    }
    const sub = usaApp(x) ? 'abre o app instalado no PC' : x.url.replace(/^https:\/\//, '');
    const sino = el('button', { type: 'button', class: `btn-icone site-sino${x.notificar ? ' on' : ''}`, 'aria-pressed': String(!!x.notificar),
      title: x.notificar ? `${x.nome} pode mandar notificações. Clique para desligar.` : `${x.nome} não manda notificações. Clique para ligar.`, 'aria-label': `Notificações do ${x.nome}` }, icone(x.notificar ? 'sino' : 'sino-off'));
    sino.onclick = (e) => {
      e.preventDefault(); e.stopPropagation();
      x.notificar = !x.notificar; gravar(); renderSites(); prepararSites();
      aviso(x.notificar ? `${x.nome} vai avisar no balão` : `${x.nome} não vai mais avisar`);
    };
    return el('label', { class: 'site-linha' }, cb, el('span', { class: 'site-ic' }, icone(x.icone || 'globo')), el('span', { class: 'site-nome' }, x.nome, el('small', {}, sub)), modo, usaApp(x) ? el('span') : sino, tirar);
  }));
}

function ajustarRosto(k, v) {
  const c = dados.aparencia.custom;
  c.rosto = { ...(c.rosto || {}), [k]: v };
  aplicarAparencia(); gravar(); renderAparencia();
}

function ligarAparencia() {
  $('#ap-fonte').replaceChildren(...Object.entries(FONTES).map(([id, f]) => el('option', { value: id }, f.nome)));
  $('#ap-amostras').replaceChildren(...AMOSTRAS.map((c) => {
    const b = el('button', { 'data-c': c, 'aria-label': `Anel ${c}`, title: c });
    b.style.setProperty('--c', c);
    b.onclick = () => ajustarRosto('corAnel', c);
    return b;
  }));
  const ajustar = (k, v) => { dados.aparencia.custom[k] = v; aplicarAparencia(); gravar(); renderAparencia(); };
  const segurar = (sel) => { $(sel).addEventListener('focus', () => (estado.segurar = true)); $(sel).addEventListener('blur', () => (estado.segurar = false)); };
  for (const [id, k] of [['#ap-acento', 'acento'], ['#ap-acento2', 'acento2'], ['#ap-fundo', 'fundo'], ['#ap-texto', 'texto']]) {
    segurar(id);
    $(id).addEventListener('input', (e) => ajustar(k, e.target.value));
  }
  for (const [id, k] of [['#ap-r-anel', 'corAnel'], ['#ap-r-anel2', 'corAnel2'], ['#ap-r-olho', 'corOlho'], ['#ap-r-vidro', 'corVidro']]) {
    segurar(id);
    $(id).addEventListener('input', (e) => ajustarRosto(k, e.target.value));
  }
  for (const k of Object.keys(ANIM_PADRAO)) {
    $(`#ap-a-${k}`).addEventListener('change', (e) => {
      const c = dados.aparencia.custom;
      c.anim = { ...ANIM_PADRAO, ...(c.anim || {}), [k]: e.target.checked };
      aplicarAparencia(); gravar();
    });
  }
  $('#b-ap-rosto-cores').onclick = () => {
    const r = { ...(dados.aparencia.custom.rosto || {}) };
    for (const k of ['corAnel', 'corAnel2', 'corOlho', 'corVidro']) delete r[k];
    dados.aparencia.custom.rosto = r;
    aplicarAparencia(); gravar(); renderAparencia();
  };
  $('#ap-raio').addEventListener('input', (e) => ajustar('raio', +e.target.value));
  $('#ap-fonte').addEventListener('change', (e) => ajustar('fonte', e.target.value));
  $('#b-ap-limpar').onclick = () => { dados.aparencia.custom = {}; aplicarAparencia(); gravar(); renderAparencia(); };
  $('#b-ap-voltar').onclick = voltarPagina;
  $('#b-aparencia').onclick = () => abrirPagina('aparencia');
  $('#b-config').onclick = () => abrirPagina('config');
  $('#b-historico').onclick = () => abrirPagina('historico');
  $('#f-site').addEventListener('submit', (e) => {
    e.preventDefault();
    let url = $('#site-url').value.trim(), nome = $('#site-nome').value.trim();
    if (!/^https?:\/\//.test(url)) url = `https://${url}`;
    url = url.replace(/^http:/, 'https:');
    try { new URL(url); } catch { return aviso('Endereço inválido', true); }
    if (!nome) nome = new URL(url).hostname.replace(/^www\./, '').split('.')[0];
    const id = `s${novoId()}`;
    dados.sites.push({ id, nome, url, icone: 'globo', w: 1060, h: 760, ativo: true });
    $('#site-url').value = ''; $('#site-nome').value = '';
    gravar(); renderAbas(); renderSites();
  });
}

// ---------- exemplo para o navegador ----------
function exemplo() {
  const [jogos, nav, prog] = dados.categorias;
  jogos.itens = [['Deadlock', 1422450], ['Path of Exile 2', 2694490], ['REMATCH', 2138720], ['RuneScape: Dragonwilds', 1374490], ['Tabletop Simulator', 286160], ['just volleyball', 5037200], ['Blender', 365670]]
    .map(([nome, appid]) => ({ id: novoId(), nome, alvo: `steam://rungameid/${appid}`, appid: String(appid) }));
  nav.itens = ['Brave', 'Pessoal - Brave', 'Chrome'].map((nome) => ({ id: novoId(), nome, alvo: nome }));
  prog.itens = ['Obsidian', 'Docker Desktop', 'OBS Studio', 'CapCut', 'Claude', 'Unreal Engine', 'TreeSize Free'].map((nome) => ({ id: novoId(), nome, alvo: nome }));
}
const INSTALADOS_EXEMPLO = [
  { nome: 'Deadlock', caminho: 'C:/Desktop/Deadlock.url', tipo: 'atalho', url: 'steam://rungameid/1422450', sugestao: 'Jogos', mesa: true },
  { nome: 'League of Legends', caminho: 'C:/Desktop/League of Legends.lnk', tipo: 'atalho', sugestao: 'Jogos', mesa: true, publica: true },
  { nome: 'Brave', caminho: 'C:/Desktop/Brave.lnk', tipo: 'atalho', sugestao: 'Navegadores', mesa: true },
  { nome: 'Obsidian', caminho: 'C:/Desktop/Obsidian.lnk', tipo: 'atalho', sugestao: 'Programas', mesa: true },
  { nome: 'declaração.pdf', caminho: 'C:/Desktop/declaração.pdf', tipo: 'arquivo', sugestao: 'Programas', mesa: true },
  { nome: 'aulas', caminho: 'C:/Desktop/aulas', tipo: 'pasta', sugestao: 'Programas', mesa: true },
];

// ---------- início ----------
async function iniciar() {
  await carregar();
  aplicarAparencia();
  ligarAparencia();
  ligarBolha();
  ligarCarrossel();
  ligarTeclado();
  ligarSoltar();
  renderAbas();
  lerApps();
  ligarNotificacoes();
  ligarModoJogo();
  sincronizarNavegadores();
  window.Inicio?.iniciar();
  window.Paleta?.iniciar();
  window.Monitor?.iniciar();
  window.Config?.iniciar();
  window.Historico?.iniciar();
  window.Copiados?.iniciar();
  window.Gravacao?.iniciar();
  window.Foco?.iniciar();
  window.Chat?.iniciar();
  window.RostoVivo?.iniciar();
  $('#b-fechar').onclick = recolher;
  $('#b-fixar').onclick = () => { estado.fixo = !estado.fixo; $('#b-fixar').setAttribute('aria-pressed', estado.fixo); aviso(estado.fixo ? 'Fica aberto até você recolher' : 'Recolhe ao clicar fora'); };
  $('#b-recarregar').onclick = () => NO_APP && invoke('web_recarregar', { nome: estado.aba });
  if (!NO_APP && location.hash === '#painel') estado.aba = 'inicio';
  $('#b-voltar').onclick = () => comTransicao(() => mostrarVista('inicio'));
  $('#b-importar').onclick = () => abrirImportar(null);
  $('#b-steam').onclick = importarSteam;
  $('#b-adicionar').onclick = adicionarArquivo;
  $('#b-imp-voltar').onclick = voltarImportar;
  $('#b-imp-ok').onclick = confirmarImportar;
  $('#busca').addEventListener('input', () => { buscaSel = 0; buscar(); });
  $('#imp-busca').addEventListener('input', filtrarImportar);
  document.addEventListener('pointerdown', (e) => { if (!$('#menu').contains(e.target)) fecharMenu(); }, true);
  document.addEventListener('contextmenu', (e) => { if (!e.target.closest('.item, .cartao')) e.preventDefault(); });
  if (NO_APP) {
    TAURI.event.listen('abrir-painel', () => abrirPainel());
    TAURI.event.listen('alternar-painel', () => (estado.modo === 'bolha' ? abrirPainel() : recolher()));
  }
  await restaurarPosicao();
  if (!NO_APP && location.hash === '#painel') abrirPainel();
}
iniciar();
