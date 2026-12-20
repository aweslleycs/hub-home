'use strict';
// Hub Home: recursos que a pessoa liga ou desliga em Aparência.
// - Paleta de comandos (tecla global, padrão Alt+Espaço): busca em atalhos, programas, abas, notas e ações.
// - Monitor do PC no Início: CPU, memória, GPU, disco, temperaturas e bateria; aviso de superaquecimento.
// - Modo jogo: ligado ou não, desempenho máximo e programas para fechar e reabrir.
// - Atualização: procura versão nova na release do GitHub e instala com um clique.
// Usa as funções globais do app.js ($, el, icone, invoke, dados, gravar, aviso, lancar, mostrarAba...).

const ATUALIZACOES = true; // o build pessoal desliga (tem coisas que a versão pública não tem)

const R = () => {
  dados.recursos ||= {};
  const r = dados.recursos;
  r.paleta ??= 'Alt+Space';
  r.monitor ??= true;
  r.calor ??= true;
  r.atualizar ??= true;
  r.jogo ||= {};
  r.jogo.ativo ??= true;
  r.jogo.desempenho ??= false;
  r.jogo.fechar ||= [];
  r.jogo.reabrir ??= true;
  return r;
};

// ================= paleta de comandos =================
window.Paleta = (() => {
  let aberta = false, voltarBolha = false, sel = 0, achados = [], instalados = null;
  const fontes = [];
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function pontuar(q, nome) {
    const n = norm(nome);
    if (!q) return 1;
    if (n === q) return 100;
    if (n.startsWith(q)) return 80;
    const partes = n.split(/[\s\-_.()]+/).filter(Boolean);
    if (partes.some((p) => p.startsWith(q))) return 62;
    if (q.length > 1 && partes.map((p) => p[0]).join('').startsWith(q)) return 58; // iniciais: vsc → Visual Studio Code
    const i = n.indexOf(q);
    if (i >= 0) return 45 - Math.min(i, 20) / 2;
    let j = 0;
    for (const ch of n) if (ch === q[j]) j++;
    return j === q.length ? 12 : 0;
  }

  const ACOES = () => [
    dados.silenciar
      ? { nome: 'Reativar as notificações', icone: 'sino', acao: () => { dados.silenciar = false; gravar(); $('#ap-silenciar').checked = false; aviso('Notificações ligadas'); } }
      : { nome: 'Silenciar as notificações', icone: 'sino-off', acao: () => { dados.silenciar = true; gravar(); $('#ap-silenciar').checked = true; aviso('Notificações silenciadas'); } },
    { nome: 'Modo escuro', icone: 'lua', acao: () => { dados.aparencia.modo = 'escuro'; aplicarAparencia(); gravar(); } },
    { nome: 'Modo claro', icone: 'sol', acao: () => { dados.aparencia.modo = 'claro'; aplicarAparencia(); gravar(); } },
    { nome: 'Aparência e recursos', icone: 'paleta', acao: () => $('#b-aparencia').click() },
    { nome: 'Procurar atualização do Hub', icone: 'recarregar', acao: () => Ajustes.procurar(true) },
    { nome: 'Nova nota', icone: 'nota', acao: async () => { await mostrarAba('inicio'); $('#c-nova-nota')?.click(); } },
  ];

  function coletar(q) {
    const itens = [];
    const ja = new Set();
    for (const { it, c } of todosItens()) {
      ja.add(norm(it.alvo)); ja.add(norm(it.nome));
      itens.push({ tipo: c.nome, nome: it.nome, peso: 6 + Math.min(it.usos || 0, 20) / 4, fig: () => miniatura(it), acao: () => lancar(it) });
    }
    for (const x of [{ id: 'inicio', nome: 'Início' }, { id: 'atalhos', nome: 'Atalhos' }, ...(dados.sites || []).filter((s) => s.ativo)]) {
      itens.push({ tipo: 'Aba', nome: x.nome, peso: 4, icone: x.icone || (x.id === 'inicio' ? 'casa' : 'grade'), acao: () => mostrarAba(x.id) });
    }
    for (const n of dados.notas || []) {
      const [tit, ...resto] = (n.texto || '').split('\n');
      if (!tit.trim()) continue;
      itens.push({ tipo: 'Nota', nome: tit.trim(), sub: resto.join(' ').trim().slice(0, 60), peso: 2, icone: 'nota', acao: () => mostrarAba('inicio') });
    }
    for (const a of ACOES()) itens.push({ tipo: 'Ação', peso: 3, ...a });
    for (const f of fontes) { try { itens.push(...f()); } catch { /* fonte com problema não derruba a paleta */ } }
    for (const p of instalados || []) {
      if (ja.has(norm(p.caminho)) || ja.has(norm(p.nome))) continue;
      itens.push({ tipo: 'Programa', nome: p.nome, peso: 1, icone: 'grade', acao: () => invoke('abrir', { alvo: p.caminho }).then(() => { aviso(`Abrindo ${p.nome}`); if (!estado.fixo) setTimeout(recolher, 420); }).catch((e) => aviso(String(e), true)) });
    }
    const nq = norm(q.trim());
    let r = itens.map((x) => ({ ...x, pts: pontuar(nq, x.nome) })).filter((x) => x.pts > 0);
    // com resultado bom na lista, some o que só bateu por letras soltas
    if (r.some((x) => x.pts >= 40)) r = r.filter((x) => x.pts >= 40);
    r.sort((a, b) => b.pts + b.peso - (a.pts + a.peso));
    r = r.slice(0, nq ? 9 : 8);
    if (nq) r.push({ tipo: 'Web', nome: `Pesquisar “${q.trim()}” na web`, icone: 'globo', acao: () => invoke('abrir', { alvo: `https://www.google.com/search?q=${encodeURIComponent(q.trim())}` }).then(() => !estado.fixo && setTimeout(recolher, 420)) });
    return r;
  }

  function render() {
    const q = $('#paleta-q').value;
    achados = coletar(q);
    sel = Math.min(sel, Math.max(0, achados.length - 1));
    $('#paleta-res').replaceChildren(...achados.map((x, i) => {
      const fig = x.fig ? x.fig() : el('span', { class: 'paleta-ic' }, icone(x.icone || 'raio-acao'));
      const li = el('li', { role: 'option', 'aria-selected': String(i === sel), class: i === sel ? 'sel' : '' },
        el('span', { class: 'paleta-fig' }, fig),
        el('span', { class: 'paleta-txt' }, el('strong', {}, x.nome), x.sub ? el('small', {}, x.sub) : null),
        el('span', { class: 'paleta-tipo' }, x.tipo));
      li.onmousemove = () => { if (sel !== i) { sel = i; marcar(); } };
      li.onclick = () => executar(i);
      return li;
    }));
  }
  function marcar() {
    [...$('#paleta-res').children].forEach((li, i) => { li.classList.toggle('sel', i === sel); li.setAttribute('aria-selected', String(i === sel)); });
    $('#paleta-res').children[sel]?.scrollIntoView({ block: 'nearest' });
  }

  async function executar(i) {
    const x = achados[i];
    if (!x) return;
    fechar(false);
    await x.acao();
  }

  async function abrir() {
    if (aberta) { $('#paleta-q').select(); return; }
    voltarBolha = estado.modo === 'bolha';
    aberta = true;
    $('#paleta-q').value = ''; // antes de esperar o painel: o que for digitado durante a abertura fica
    sel = 0;
    $('#paleta').hidden = false;
    if (voltarBolha) await abrirPainel();
    render();
    $('#paleta-q').focus();
    if (!instalados && NO_APP) invoke('instalados').then((l) => { instalados = l.filter((p) => p.tipo !== 'sistema'); if (aberta) render(); }).catch(() => { instalados = []; });
  }

  function fechar(voltar = true) {
    if (!aberta) return;
    aberta = false;
    $('#paleta').hidden = true;
    if (voltar && voltarBolha) recolher();
    voltarBolha = false;
  }

  function iniciar() {
    $('#paleta-q').addEventListener('input', () => { sel = 0; render(); });
    $('#paleta-q').addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); fechar(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = clamp(sel + (e.key === 'ArrowDown' ? 1 : -1), 0, achados.length - 1); marcar(); }
      else if (e.key === 'Enter') { e.preventDefault(); executar(sel); }
    });
    $('#paleta').addEventListener('mousedown', (e) => { if (e.target.id === 'paleta') fechar(); });
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && estado.modo === 'painel') { e.preventDefault(); abrir(); }
    });
    if (NO_APP) TAURI.event.listen('paleta', () => abrir());
  }

  return { iniciar, abrir, fechar, fontes, aberta: () => aberta };
})();

// ================= monitor do PC =================
window.Monitor = (() => {
  let timer = 0, visivel = false, jogando = false, ultimoCalor = 0;
  const hist = { cpu: [], gpu: [] };
  const GB = (b) => (b / 1073741824).toFixed(b >= 10 * 1073741824 ? 0 : 1);
  const nivel = (v, a, c) => (v == null ? '' : v >= c ? 'critico' : v >= a ? 'atencao' : '');

  function linha(svg, pts) {
    if (!svg) return;
    svg.replaceChildren();
    if (pts.length < 2) return;
    const ns = 'http://www.w3.org/2000/svg', w = 100, h = 26;
    const xy = pts.map((y, i) => `${((i / 59) * w).toFixed(2)},${(h - (Math.min(y, 100) / 100) * (h - 2) - 1).toFixed(2)}`);
    const off = ((60 - pts.length) / 59) * w;
    const g = document.createElementNS(ns, 'g');
    g.setAttribute('transform', `translate(${off.toFixed(2)} 0)`);
    const area = document.createElementNS(ns, 'polygon');
    area.setAttribute('points', `0,${h} ${xy.join(' ')} ${((pts.length - 1) / 59 * w).toFixed(2)},${h}`);
    area.setAttribute('class', 'h-area');
    const tr = document.createElementNS(ns, 'polyline');
    tr.setAttribute('points', xy.join(' '));
    tr.setAttribute('class', 'h-traco');
    tr.setAttribute('vector-effect', 'non-scaling-stroke');
    g.append(area, tr);
    svg.append(g);
  }

  function tile(id, rotulo, valor, sub, nv, temp, tnv) {
    const t = $(`#pc-${id}`);
    if (!t) return;
    t.hidden = false;
    t.dataset.nivel = nv;
    t.querySelector('.pc-rot').textContent = rotulo;
    t.querySelector('strong').textContent = valor;
    t.querySelector('.pc-sub').textContent = sub || '';
    const te = t.querySelector('.pc-temp');
    if (te) { te.textContent = temp ?? ''; te.dataset.nivel = tnv || ''; te.hidden = temp == null; }
  }

  async function ler() {
    if (!NO_APP) return null;
    return invoke('pc_leitura').catch(() => null);
  }

  async function atualizar() {
    const l = await ler();
    if (!l || !visivel) return;
    if (l.cpu != null) { hist.cpu.push(l.cpu); if (hist.cpu.length > 60) hist.cpu.shift(); }
    if (l.gpu != null) { hist.gpu.push(l.gpu); if (hist.gpu.length > 60) hist.gpu.shift(); }
    const tC = l.cpu_temp != null ? `${Math.round(l.cpu_temp)} °C` : null;
    tile('cpu', 'CPU', l.cpu == null ? '—' : `${Math.round(l.cpu)}%`, `${l.cpu_nome.replace(/\s*\d+-Core Processor/i, '').replace(/\(R\)|\(TM\)/g, '')}`, nivel(l.cpu, 75, 92), tC, nivel(l.cpu_temp, 80, 90));
    tile('mem', 'Memória', `${Math.round((100 * l.mem_usada) / Math.max(1, l.mem_total))}%`, `${GB(l.mem_usada)} de ${GB(l.mem_total)} GB`, nivel((100 * l.mem_usada) / Math.max(1, l.mem_total), 80, 92));
    if (l.gpu != null || l.gpu_nome) {
      const vram = l.gpu_mem_total ? ` · ${GB(l.gpu_mem_usada)}/${GB(l.gpu_mem_total)} GB` : '';
      tile('gpu', 'GPU', l.gpu == null ? '—' : `${Math.round(l.gpu)}%`, `${(l.gpu_nome || '').replace(/NVIDIA GeForce |AMD Radeon\(TM\) |Intel\(R\) /, '')}${vram}${l.gpu_watts ? ` · ${Math.round(l.gpu_watts)} W` : ''}`,
        nivel(l.gpu, 85, 97), l.gpu_temp != null ? `${l.gpu_temp} °C` : null, nivel(l.gpu_temp, 78, 85));
    } else $('#pc-gpu').hidden = true;
    tile('disco', 'Disco', `${Math.round((100 * l.disco_usado) / Math.max(1, l.disco_total))}%`, `${GB(l.disco_total - l.disco_usado)} GB livres`, nivel((100 * l.disco_usado) / Math.max(1, l.disco_total), 85, 95));
    if (l.bateria != null) tile('bat', 'Bateria', `${l.bateria}%`, l.carregando ? 'na tomada' : 'na bateria', l.carregando ? '' : nivel(100 - l.bateria, 80, 90));
    else $('#pc-bat').hidden = true;
    linha($('#pc-linha-cpu'), hist.cpu);
    linha($('#pc-linha-gpu'), hist.gpu);
    const nota = $('#pc-nota');
    nota.hidden = l.cpu_temp != null || dados.recursos?.semAvisoTemp;
  }

  // de minuto em minuto, mesmo com o painel fechado: calor demais vira aviso (no máximo um a cada 10 min)
  async function vigiarCalor() {
    const r = R();
    if (!r.calor || dados.silenciar || !NO_APP) return;
    const l = await ler();
    if (!l) return;
    const quente = [];
    if (l.cpu_temp != null && l.cpu_temp >= 90) quente.push(`CPU a ${Math.round(l.cpu_temp)} °C`);
    if (l.gpu_temp != null && l.gpu_temp >= 85) quente.push(`GPU a ${l.gpu_temp} °C`);
    if (!quente.length || Date.now() - ultimoCalor < 600_000) return;
    ultimoCalor = Date.now();
    mostrarBalao({ id: 0, site: 'inicio', nome: 'Este PC', titulo: 'Temperatura alta', corpo: `${quente.join(' e ')}. Confira a ventilação e o que está rodando.`, simbolo: simboloDe('monitor') });
  }

  function comecar() { parar(); atualizar(); timer = setInterval(atualizar, 2000); }
  function parar() { clearInterval(timer); timer = 0; }

  function mostrar() {
    const on = R().monitor;
    $('#pc-bloco').hidden = !on;
    visivel = on;
    if (on && !jogando) comecar();
  }
  function sair() { visivel = false; parar(); }

  function iniciar() {
    $('#pc-nota-fechar').onclick = () => { R().semAvisoTemp = true; gravar(); $('#pc-nota').hidden = true; };
    $('#pc-lhm').onclick = (e) => { e.preventDefault(); invoke('abrir', { alvo: 'https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases' }).catch(() => {}); };
    if (NO_APP) TAURI.event.listen('modo-jogo', ({ payload }) => { jogando = !!payload; if (jogando) parar(); else if (visivel) comecar(); });
    setInterval(vigiarCalor, 60_000);
  }

  return { iniciar, mostrar, sair };
})();

// ================= ajustes em Aparência: recursos, modo jogo e atualização =================
window.Ajustes = (() => {
  let novaVersao = null;

  function aplicarRust() {
    if (!NO_APP) return;
    const r = R();
    invoke('modo_jogo_config', { config: { ativo: r.jogo.ativo, desempenho: r.jogo.desempenho, fechar: r.jogo.fechar, reabrir: r.jogo.reabrir } }).catch(() => {});
  }

  async function aplicarTecla(avisar = false) {
    if (!NO_APP) return;
    try {
      await invoke('paleta_tecla', { tecla: R().paleta });
      if (avisar && R().paleta) aviso(`Paleta em ${nomeTecla(R().paleta)}`);
    } catch (e) {
      aviso(`Paleta: ${nomeTecla(R().paleta)} — ${e}. Escolha outra em Aparência.`, true);
    }
  }
  const nomeTecla = (t) => t.replace('Space', 'Espaço').replace('Super', 'Win');

  function render() {
    const r = R();
    $('#ap-paleta').value = r.paleta;
    $('#ap-monitor').checked = r.monitor;
    $('#ap-calor').checked = r.calor;
    $('#ap-atualizar').checked = r.atualizar;
    $('#ap-jogo').checked = r.jogo.ativo;
    $('#ap-desempenho').checked = r.jogo.desempenho;
    $('#ap-reabrir').checked = r.jogo.reabrir;
    for (const id of ['#ap-desempenho', '#ap-reabrir', '#ap-fechar-add']) $(id).disabled = !r.jogo.ativo;
    $('#ap-fechar').replaceChildren(...(r.jogo.fechar.length ? r.jogo.fechar.map((n) => {
      const b = el('button', { class: 'h-chip ap-chip-x', type: 'button', title: `Não fechar mais ${n}` }, n.replace(/\.exe$/i, ''), icone('fechar'));
      b.onclick = () => { r.jogo.fechar = r.jogo.fechar.filter((x) => x !== n); gravar(); aplicarRust(); render(); };
      return b;
    }) : [el('span', { class: 'nota' }, 'nenhum')]));
    const btn = $('#ap-instalar');
    btn.hidden = !novaVersao;
    if (novaVersao) btn.textContent = `Atualizar para a ${novaVersao.versao}`;
  }

  async function escolherApp(e) {
    const b = e.currentTarget.getBoundingClientRect(); // antes do await: depois dele o evento já não tem alvo
    const lista = await invoke('apps_abertos').catch(() => []);
    const r = R();
    const opcoes = lista.filter(([arq]) => !r.jogo.fechar.includes(arq)).slice(0, 16).map(([arq]) => ({
      rotulo: arq.replace(/\.exe$/i, ''),
      acao: () => { r.jogo.fechar.push(arq); gravar(); aplicarRust(); render(); },
    }));
    if (!opcoes.length) return aviso('Nenhum outro programa aberto agora. Abra o que quer fechar ao jogar e tente de novo.');
    abrirMenu(b.left, b.bottom + 4, opcoes);
  }

  async function procurar(manual = false) {
    if (!NO_APP || !ATUALIZACOES) { if (manual) aviso('Este build não se atualiza sozinho.'); return; }
    if (manual) aviso('Procurando versão nova…');
    try {
      const u = await invoke('atualizacao_verificar');
      novaVersao = u;
      if (!u) { if (manual) aviso('O Hub já está na versão mais nova.'); return; }
      const r = R();
      if (manual || r.avisada !== u.versao) {
        r.avisada = u.versao; gravar();
        mostrarBalao({ id: 0, site: 'atualizacao', nome: 'Hub Home', titulo: `Versão ${u.versao} disponível`, corpo: 'Clique para ver e atualizar.', simbolo: simboloDe('recarregar') });
      }
      if (!$('#v-aparencia').hidden) render();
    } catch (e) { if (manual) aviso(`Não consegui procurar: ${e}`, true); }
  }

  async function instalar() {
    if (!novaVersao) return;
    aviso(`Baixando a versão ${novaVersao.versao}… o Hub reinicia sozinho.`);
    $('#ap-instalar').disabled = true;
    try { await invoke('atualizacao_instalar'); } catch (e) { aviso(`Atualização: ${e}`, true); $('#ap-instalar').disabled = false; }
  }

  async function abrirNaAparencia() {
    if (estado.modo === 'bolha') await abrirPainel();
    $('#b-aparencia').click();
    requestAnimationFrame(() => $('#ap-sec-recursos')?.scrollIntoView({ block: 'start' }));
  }

  async function iniciar() {
    R();
    const r = R();
    $('#ap-paleta').onchange = (e) => { r.paleta = e.target.value; gravar(); aplicarTecla(true); };
    $('#ap-monitor').onchange = (e) => { r.monitor = e.target.checked; gravar(); };
    $('#ap-calor').onchange = (e) => { r.calor = e.target.checked; gravar(); };
    $('#ap-atualizar').onchange = (e) => { r.atualizar = e.target.checked; gravar(); if (r.atualizar) procurar(); };
    $('#ap-jogo').onchange = (e) => { r.jogo.ativo = e.target.checked; gravar(); aplicarRust(); render(); };
    $('#ap-desempenho').onchange = (e) => { r.jogo.desempenho = e.target.checked; gravar(); aplicarRust(); };
    $('#ap-reabrir').onchange = (e) => { r.jogo.reabrir = e.target.checked; gravar(); aplicarRust(); };
    $('#ap-fechar-add').onclick = escolherApp;
    $('#ap-procurar').onclick = () => procurar(true);
    $('#ap-instalar').onclick = instalar;
    if (!ATUALIZACOES) { $('#ap-atualizar').closest('label').hidden = true; $('#ap-procurar').hidden = true; }
    if (NO_APP) {
      const v = await TAURI.app.getVersion().catch(() => '');
      $('#ap-versao').textContent = v ? `você está na ${v}` : '';
    }
    aplicarRust();
    aplicarTecla();
    if (ATUALIZACOES) {
      setTimeout(() => { if (R().atualizar) procurar(); }, 45_000);
      setInterval(() => { if (R().atualizar) procurar(); }, 6 * 3600_000);
    }
  }

  return { iniciar, render, procurar, abrirNaAparencia };
})();
