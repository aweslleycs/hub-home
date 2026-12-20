'use strict';
// Hub Casa: bolinha -> painel com Atalhos (categorias em carrossel), WhatsApp e Instagram.
// No navegador (sem Tauri) roda com dados de exemplo, para testar a interface.

const TAURI = window.__TAURI__;
const NO_APP = !!TAURI?.core;
const $ = (s) => document.querySelector(s);
const invoke = (cmd, args) => TAURI.core.invoke(cmd, args);
const W = NO_APP ? TAURI.window.getCurrentWindow() : null;
const { LogicalSize, PhysicalPosition } = TAURI?.dpi || {};

const BOLHA = 80;
const TOPO = 52;
const TAMANHOS = { atalhos: [600, 540], whatsapp: [1060, 760], instagram: [580, 900] };
const NOMES_SITE = { whatsapp: 'WhatsApp', instagram: 'Instagram' };
const CDN_CAPA = (appid) => `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appid}/library_600x900.jpg`;

let dados = { versao: 1, categorias: [], bolha: null, prefs: { guardar: true } };
const estado = { modo: 'bolha', aba: 'atalhos', vista: 'inicio', cat: null, fixo: false, segurar: false, bolhaPos: null, tam: TAMANHOS.atalhos };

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
  const [lw0, lh0] = TAMANHOS[estado.aba];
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
  if (NO_APP) invoke('web_esconder');
  $('#painel').hidden = true;
  $('#bolha').hidden = false;
  if (NO_APP) {
    await W.setSize(new LogicalSize(BOLHA, BOLHA));
    if (estado.bolhaPos) await W.setPosition(estado.bolhaPos);
  }
  estado.modo = 'bolha';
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
    if (focado || estado.modo !== 'painel' || estado.fixo || estado.segurar || estado.aba !== 'atalhos') return;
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
  const mudou = aba !== estado.aba;
  estado.aba = aba;
  for (const b of document.querySelectorAll('.aba')) {
    const on = b.dataset.aba === aba;
    b.classList.toggle('ativa', on);
    b.setAttribute('aria-selected', on);
  }
  $('#b-recarregar').hidden = aba === 'atalhos';
  if (estado.modo === 'painel' && mudou && !inicial) await dimensionar();
  if (aba === 'atalhos') {
    if (NO_APP) invoke('web_esconder');
    mostrarVista(['categoria', 'importar'].includes(estado.vista) ? estado.vista : 'inicio');
    return;
  }
  mostrarVista('web');
  $('#web-msg').textContent = `Carregando o ${NOMES_SITE[aba]}… Na primeira vez, entre com a sua conta: ela fica salva.`;
  if (!NO_APP) { $('#web-msg').textContent = `No app, o ${NOMES_SITE[aba]} aparece aqui.`; return; }
  const [lw, lh] = estado.tam;
  await invoke('web_mostrar', { nome: aba, x: 6, y: TOPO, w: lw - 12, h: lh - TOPO - 6 }).catch((e) => aviso(String(e), true));
}

const VISTAS = { inicio: '#v-inicio', categoria: '#v-categoria', importar: '#v-importar', web: '#v-web' };
function mostrarVista(v) {
  for (const [k, s] of Object.entries(VISTAS)) $(s).hidden = k !== v;
  if (v !== 'web') estado.vista = v;
  if (v === 'inicio') renderInicio();
}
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
  const limpar = () => { $('#bolha').classList.remove('alvo'); $('#soltar').hidden = true; };
  TAURI.webview.getCurrentWebview().onDragDropEvent(async ({ payload }) => {
    if (payload.type === 'enter' || payload.type === 'over') {
      if (estado.modo === 'bolha') $('#bolha').classList.add('alvo');
      else if (estado.aba === 'atalhos') $('#soltar').hidden = false;
      return;
    }
    limpar();
    if (payload.type !== 'drop' || !payload.paths?.length) return;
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
  ligarBolha();
  ligarCarrossel();
  ligarTeclado();
  ligarSoltar();
  for (const b of document.querySelectorAll('.aba')) b.onclick = () => mostrarAba(b.dataset.aba);
  $('#b-fechar').onclick = recolher;
  $('#b-fixar').onclick = () => { estado.fixo = !estado.fixo; $('#b-fixar').setAttribute('aria-pressed', estado.fixo); aviso(estado.fixo ? 'Fica aberto até você recolher' : 'Recolhe ao clicar fora'); };
  $('#b-recarregar').onclick = () => NO_APP && invoke('web_recarregar', { nome: estado.aba });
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
  if (NO_APP) TAURI.event.listen('abrir-painel', () => abrirPainel());
  await restaurarPosicao();
  if (!NO_APP && location.hash === '#painel') abrirPainel();
}
iniciar();
