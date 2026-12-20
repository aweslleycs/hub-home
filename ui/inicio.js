'use strict';
// Hub Home: aba Início. Saudação, previsão do tempo (Open-Meteo, sem chave), o que está tocando, programas mais usados
// (tempo de uso medido pelo app), lembretes, rotinas (avisos que se repetem, criados também pelo chat) e agenda,
// notas, e integrações
// que cada pessoa conecta (Notion, webhook, Discord, Slack, Telegram, ntfy) para receber notas, avisos e ações.
// Usa as funções globais do app.js ($, el, icone, invoke, dados, gravar, aviso...), chamadas só depois de ele carregar.

window.Inicio = (() => {
  let timerMidia = 0, chaveMidia = '', diaSel = null, tipoNovo = 'notion';
  const pad = (n) => String(n).padStart(2, '0');
  const dataLocal = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const deData = (s) => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d); };

  function garantir() {
    dados.notas ||= [];
    dados.lembretes ||= [];
    dados.agenda ||= [];
    dados.integracoes ||= [];
    delete dados.notion;
  }

  // ---------- previsão do tempo ----------
  const TEMPO = [
    [[0], 'Céu limpo', 'sol'], [[1, 2], 'Poucas nuvens', 'solnuvem'], [[3], 'Nublado', 'nuvem'], [[45, 48], 'Neblina', 'neblina'],
    [[51, 53, 55, 56, 57], 'Garoa', 'chuva'], [[61, 63, 65, 66, 67], 'Chuva', 'chuva'], [[80, 81, 82], 'Pancadas de chuva', 'chuva'],
    [[71, 73, 75, 77, 85, 86], 'Neve', 'neve'], [[95, 96, 99], 'Tempestade', 'raio'],
  ];
  const tempoDe = (cod, dia = 1) => {
    const t = TEMPO.find(([c]) => c.includes(cod)) || [[], '—', 'nuvem'];
    return { nome: t[1], ic: t[2] === 'sol' && !dia ? 'lua' : t[2] };
  };

  async function atualizarTempo(forcar = false) {
    const c = dados.tempo;
    const btn = $('#c-tempo');
    if (!c?.lat) {
      btn.replaceChildren(icone('sol'), el('strong', {}, '—'), el('span', {}, 'Definir cidade'));
      $('#c-dias').replaceChildren();
      return;
    }
    if (!forcar && c.cache && Date.now() - c.cache.em < 30 * 60_000) return desenharTempo(c.cache.d);
    try {
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&current=temperature_2m,apparent_temperature,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=4`;
      const d = await (await fetch(u)).json();
      c.cache = { em: Date.now(), d };
      gravar();
      desenharTempo(d);
    } catch {
      if (c.cache) desenharTempo(c.cache.d);
      else btn.replaceChildren(icone('nuvem'), el('strong', {}, '—'), el('span', {}, 'Sem conexão'));
    }
  }

  function desenharTempo(d) {
    const t = tempoDe(d.current.weather_code, d.current.is_day);
    $('#c-tempo').replaceChildren(icone(t.ic), el('strong', { class: 'num' }, `${Math.round(d.current.temperature_2m)}°`),
      el('span', {}, `${t.nome} · ${dados.tempo.nome}`));
    $('#c-tempo').title = `Sensação de ${Math.round(d.current.apparent_temperature)}°. Clique para trocar a cidade.`;
    $('#c-dias').replaceChildren(...d.daily.time.map((dia, i) => {
      const td = tempoDe(d.daily.weather_code[i]);
      const nome = i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : deData(dia).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
      const chuva = d.daily.precipitation_probability_max[i];
      return el('div', { class: 'dia', title: `${td.nome}${chuva ? `, ${chuva}% de chance de chuva` : ''}` }, icone(td.ic),
        el('b', {}, nome, chuva >= 30 ? el('span', { class: 'chuva num' }, ` ${chuva}%`) : null),
        el('span', { class: 'num' }, `${Math.round(d.daily.temperature_2m_max[i])}° / ${Math.round(d.daily.temperature_2m_min[i])}°`));
    }));
  }

  let buscaT;
  function ligarCidade() {
    $('#c-tempo').onclick = () => { const f = $('#c-cidade'); f.hidden = !f.hidden; if (!f.hidden) $('#c-cidade-q').focus(); };
    $('#c-cidade').addEventListener('submit', (e) => e.preventDefault());
    $('#c-cidade-q').addEventListener('input', (e) => {
      clearTimeout(buscaT);
      const q = e.target.value.trim();
      if (q.length < 2) return $('#c-cidades').replaceChildren();
      buscaT = setTimeout(async () => {
        try {
          const r = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=pt`)).json();
          $('#c-cidades').replaceChildren(...(r.results || []).map((x) => {
            const b = el('button', { type: 'button' }, x.name, el('small', {}, [x.admin1, x.country].filter(Boolean).join(', ')));
            b.onclick = () => {
              dados.tempo = { nome: x.name, lat: x.latitude, lon: x.longitude };
              $('#c-cidade').hidden = true; $('#c-cidade-q').value = ''; $('#c-cidades').replaceChildren();
              gravar(); atualizarTempo(true);
            };
            return b;
          }));
          if (!r.results?.length) $('#c-cidades').replaceChildren(el('p', { class: 'vazio-casa' }, 'Nenhuma cidade com esse nome.'));
        } catch { $('#c-cidades').replaceChildren(el('p', { class: 'vazio-casa' }, 'Sem conexão.')); }
      }, 300);
    });
  }

  // ---------- tocando agora (controle de mídia do Windows) ----------
  const nomeApp = (id) => {
    const l = id.toLowerCase();
    if (l.includes('spotify')) return 'Spotify';
    if (l.includes('chrome')) return 'Chrome';
    if (l.includes('msedge') || l.includes('edge')) return 'Edge';
    if (l.includes('brave')) return 'Brave';
    if (l.includes('firefox')) return 'Firefox';
    if (l.includes('hub-casa') || l.includes('hub-home') || l.includes('hubcasa')) return 'Hub Home';
    return id.split(/[\\!.]/).filter(Boolean).slice(-2, -1)[0] || '';
  };
  async function lerMidia() {
    if (!NO_APP) return;
    const m = await invoke('midia_info', { comCapa: false }).catch(() => null);
    const box = $('#c-midia');
    if (!m) { box.hidden = true; chaveMidia = ''; return; }
    box.hidden = false;
    const chave = `${m.titulo}|${m.artista}`;
    if (chave !== chaveMidia) {
      chaveMidia = chave;
      $('#c-m-titulo').textContent = m.titulo;
      const app = nomeApp(m.app);
      $('#c-m-artista').textContent = [m.artista, app].filter(Boolean).join(' · ');
      $('#c-capa').src = '';
      invoke('midia_info', { comCapa: true }).then((c) => { if (c?.capa && `${c.titulo}|${c.artista}` === chaveMidia) $('#c-capa').src = c.capa; }).catch(() => {});
    }
    $('#c-m-tocar').querySelector('use').setAttribute('href', m.tocando ? '#i-pausar' : '#i-tocar');
  }
  function comecarMidia() {
    clearInterval(timerMidia);
    lerMidia();
    timerMidia = setInterval(lerMidia, 2500);
  }

  // ---------- mais usados ----------
  // ---------- mais usados: carrossel como o dos Atalhos ----------
  const usados = { lista: [], i: 0, els: [], arrasto: null };
  let instaladosCache = null;
  // app da Microsoft Store (ex.: WhatsApp de desktop): nome e AppID pela lista do Menu Iniciar
  async function appDoPacote(pfn) {
    instaladosCache ||= invoke('instalados').catch(() => []);
    const pre = `shell:appsfolder\\${pfn.toLowerCase()}!`;
    return (await instaladosCache).find((i) => i.caminho.toLowerCase().startsWith(pre));
  }

  async function carregarUsados() {
    let lista = NO_APP ? await invoke('mais_usados').catch(() => []) : [];
    for (const p of lista.filter((x) => x.pacote)) {
      const app = await appDoPacote(p.pacote);
      p.alvo = app?.caminho || `shell:AppsFolder\\${p.pacote}!App`;
      if (app) p.nome = app.nome;
    }
    if (!lista.length) {
      // ainda sem medição: usa o que foi aberto pelo Hub
      lista = todosItens().map(({ it }) => it).filter((it) => it.usos).sort((a, b) => b.usos - a.usos)
        .map((it) => ({ item: it, nome: it.nome }));
    }
    const antes = usados.lista[usados.i]?.nome;
    usados.lista = lista;
    usados.i = Math.max(0, lista.findIndex((p) => p.nome === antes));
    montarUsados();
  }

  function montarUsados() {
    const box = $('#c-usados');
    if (!usados.lista.length) {
      usados.els = [];
      box.replaceChildren(el('p', { class: 'vazio-casa' }, 'Use o PC normalmente: os programas que você mais usa aparecem aqui.'));
      $('#c-usado-nome').textContent = ''; $('#c-usado-tempo').textContent = '';
      return;
    }
    usados.els = usados.lista.map((p, i) => {
      const fig = p.item ? miniatura(p.item) : el('div', { class: 'sem-icone' }, (p.nome[0] || '?').toUpperCase());
      const b = el('button', { class: 'usado', role: 'option', tabindex: '-1', 'aria-label': p.nome }, fig);
      b.onclick = () => { if (usados.arrastou) return; i === usados.i ? abrirUsado(p) : girarUsados(i); };
      const origem = p.alvo || p.exe;
      if (!p.item && origem && NO_APP) invoke('icone', { caminho: origem }).then((ic) => { if (ic) fig.replaceWith(el('img', { alt: '', src: src(ic) })); }).catch(() => {});
      return b;
    });
    const seta = (dir, rot) => {
      const b = el('button', { class: 'btn-icone usados-seta', 'data-dir': dir, 'aria-label': rot, title: rot }, icone(dir < 0 ? 'anterior' : 'proxima'));
      b.onclick = (e) => { e.stopPropagation(); girarUsados(usados.i + dir); };
      return b;
    };
    box.replaceChildren(seta(-1, 'Anterior'), ...usados.els, seta(1, 'Próximo'));
    posicionarUsados();
  }

  function posicionarUsados() {
    usados.els.forEach((b, i) => {
      const d = i - usados.i, a = Math.abs(d);
      b.style.transform = `translateX(calc(-50% + ${d * 84}px)) translateZ(${-a * 46}px) rotateY(${d === 0 ? 0 : d < 0 ? 22 : -22}deg) scale(${1 - Math.min(a, 4) * 0.08})`;
      b.style.opacity = a > 3 ? 0 : String(1 - a * 0.2);
      b.style.zIndex = String(20 - a);
      b.style.pointerEvents = a > 3 ? 'none' : '';
      b.classList.toggle('centro', d === 0);
      b.setAttribute('aria-selected', String(d === 0));
    });
    const p = usados.lista[usados.i];
    $('#c-usado-nome').textContent = p?.nome || '';
    $('#c-usado-tempo').textContent = p?.minutos != null ? `${tempoUso(p.minutos)} de uso recente` : p?.item ? 'aberto pelo Hub' : '';
    $('#c-n-usados').textContent = usados.lista.length ? `${usados.i + 1} de ${usados.lista.length}` : '';
  }
  function girarUsados(i) {
    const n = Math.max(0, Math.min(usados.lista.length - 1, i));
    if (n === usados.i) return;
    usados.i = n; posicionarUsados();
  }
  function ligarUsados() {
    const box = $('#c-usados');
    let acumulado = 0, ultimo = 0;
    box.addEventListener('wheel', (e) => {
      if (usados.lista.length < 2) return;
      e.preventDefault();
      acumulado += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const agora = performance.now();
      if (Math.abs(acumulado) >= 40 && agora - ultimo > 90) { girarUsados(usados.i + Math.sign(acumulado)); acumulado = 0; ultimo = agora; }
    }, { passive: false });
    box.addEventListener('pointerdown', (e) => { if (e.button === 0) { usados.arrasto = e.clientX; usados.arrastou = false; } });
    addEventListener('pointermove', (e) => {
      if (usados.arrasto == null) return;
      const dx = e.clientX - usados.arrasto;
      if (Math.abs(dx) > 56) { girarUsados(usados.i - Math.sign(dx)); usados.arrasto = e.clientX; usados.arrastou = true; }
    });
    addEventListener('pointerup', () => { usados.arrasto = null; setTimeout(() => (usados.arrastou = false), 0); });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { girarUsados(usados.i + (e.key === 'ArrowLeft' ? -1 : 1)); e.preventDefault(); }
      else if (e.key === 'Enter' && usados.lista[usados.i]) abrirUsado(usados.lista[usados.i]);
      else if (e.key === 'Home' || e.key === 'End') { girarUsados(e.key === 'Home' ? 0 : usados.lista.length - 1); e.preventDefault(); }
      if (e.key !== 'Escape') e.stopPropagation();
    });
  }
  const tempoUso = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m < 1 ? 'menos de 1 min' : `${m} min`);
  async function abrirUsado(p) {
    if (p.item) return lancar(p.item, usados.els[usados.i]);
    try { await invoke('abrir', { alvo: p.alvo || p.exe }); aviso(`Abrindo ${p.nome}`); if (!estado.fixo) setTimeout(recolher, 420); }
    catch (e) { aviso(`${p.nome}: ${e}`, true); }
  }

  // ---------- avisos do Windows ----------
  // lembretes e agenda avisam no mesmo balão dos sites (respeita "silenciar todas" e espera jogo em tela cheia)
  function notificar(titulo, corpo) {
    if (dados.silenciar) return;
    if (!NO_APP) return aviso(`${titulo}: ${corpo}`);
    mostrarBalao({ id: 0, site: 'hub', nome: 'Hub Home', titulo, corpo, tipo: 'lembrete', simbolo: simboloDe('sino') });
  }

  // ---------- rotinas: lembretes que se repetem ----------
  // l.rotina = { hora: 'HH:MM', dias: [0..6] (vazio = todo dia) } ou { intervalo: minutos, de: 'HH:MM', ate: 'HH:MM' }
  const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const minutos = (hhmm) => { const [h, m] = (hhmm || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
  const valeHoje = (r, d = new Date()) => !r.dias?.length || r.dias.includes(d.getDay());

  /** "todo dia 07:30", "seg, qua, sex 18:00" ou "a cada 2 h (8h–22h)" */
  function rotinaTexto(r) {
    if (r.intervalo) {
      const cada = r.intervalo % 60 ? `${r.intervalo} min` : `${r.intervalo / 60} h`;
      return `a cada ${cada} (${r.de || '08:00'}–${r.ate || '22:00'})`;
    }
    const dias = !r.dias?.length || r.dias.length === 7 ? 'todo dia' : r.dias.slice().sort().map((d) => DIAS[d]).join(', ');
    return `${dias} ${r.hora}`;
  }

  /** dispara a rotina se chegou a hora; atraso de mais de uma hora (PC desligado) só marca, sem avisar */
  function vigiarRotina(l, agora) {
    const r = l.rotina, hoje = dataLocal(agora), m = agora.getHours() * 60 + agora.getMinutes();
    if (r.intervalo) {
      const de = minutos(r.de || '08:00'), ate = minutos(r.ate || '22:00');
      if (m < de || m > ate) return false;
      const ultimo = l.ultimoT || 0;
      if (agora.getTime() - ultimo < r.intervalo * 60_000) return false;
      l.ultimoT = agora.getTime();
      notificar(l.texto, l.detalhes || `Rotina · ${rotinaTexto(r)}`);
      return true;
    }
    if (!valeHoje(r, agora) || l.ultimo === hoje || m < minutos(r.hora)) return false;
    l.ultimo = hoje;
    if (m - minutos(r.hora) <= 60) {
      notificar(l.texto, l.detalhes || `Rotina · ${r.hora}`);
      avisarIntegracoes(l.texto, l.detalhes || '');
    }
    return true;
  }

  /** ações vindas do chat: { tipo: 'lembrete' | 'rotina' | 'compromisso', texto, detalhes, hora, data, dias, intervalo_min } */
  function criar(a) {
    garantir();
    if (a.tipo === 'compromisso') {
      dados.agenda.push({ id: novoId(), titulo: a.texto, data: a.data || dataLocal(), hora: a.hora || null, avisado: false });
    } else if (a.tipo === 'rotina') {
      const rotina = a.intervalo_min ? { intervalo: a.intervalo_min, de: '08:00', ate: '22:00' } : { hora: a.hora || '08:00', dias: a.dias || [] };
      // marca o dia de hoje como avisado se a hora já passou (a primeira vez é amanhã)
      const agora = new Date();
      const passou = !rotina.intervalo && minutos(rotina.hora) < agora.getHours() * 60 + agora.getMinutes();
      dados.lembretes.push({ id: novoId(), texto: a.texto, detalhes: a.detalhes || '', rotina, feito: false, ultimo: passou ? dataLocal() : null, ultimoT: rotina.intervalo ? Date.now() : 0 });
    } else {
      const quando = a.data && a.hora ? new Date(`${a.data}T${a.hora}`) : a.hora ? new Date(`${dataLocal()}T${a.hora}`) : null;
      dados.lembretes.push({ id: novoId(), texto: a.texto, detalhes: a.detalhes || '', quando: quando ? quando.toISOString() : null, feito: false, avisado: false });
    }
    gravar();
    if (!$('#v-casa').hidden) { renderLembretes(); renderAgenda(); }
  }

  /** resumo das rotinas e lembretes de hoje, para o assistente saber o que já existe */
  function resumo() {
    garantir();
    const rot = dados.lembretes.filter((l) => l.rotina && !l.feito).map((l) => `- rotina: ${l.texto} (${rotinaTexto(l.rotina)})`);
    const lem = dados.lembretes.filter((l) => !l.rotina && !l.feito && l.quando).map((l) => `- lembrete: ${l.texto} (${quandoTexto(l.quando)})`);
    const ag = dados.agenda.filter((a) => a.data >= dataLocal()).slice(0, 10).map((a) => `- compromisso: ${a.titulo} (${a.data}${a.hora ? ` ${a.hora}` : ''})`);
    return [...rot, ...lem, ...ag].join('\n') || '(nada marcado)';
  }

  function vigiar() {
    const agora = Date.now();
    let mudou = false;
    for (const l of dados.lembretes || []) {
      if (l.rotina) { if (!l.feito && vigiarRotina(l, new Date(agora))) mudou = true; continue; }
      if (l.quando && !l.feito && !l.avisado && new Date(l.quando).getTime() <= agora) {
        l.avisado = true; mudou = true;
        notificar('Lembrete', l.texto);
        avisarIntegracoes('Lembrete', l.texto);
      }
    }
    for (const a of dados.agenda || []) {
      if (!a.hora || a.avisado) continue;
      const t = new Date(`${a.data}T${a.hora}`).getTime();
      if (t - 15 * 60_000 <= agora && t > agora - 60 * 60_000) {
        a.avisado = true; mudou = true;
        notificar(`Agenda · ${a.hora}`, a.titulo);
        avisarIntegracoes(`Agenda · ${a.hora}`, a.titulo);
      }
    }
    if (mudou) { gravar(); if (!$('#v-casa').hidden) { renderLembretes(); renderAgenda(); } }
  }

  // ---------- lembretes ----------
  const quandoTexto = (iso) => {
    const d = new Date(iso), hoje = dataLocal(), amanha = dataLocal(new Date(Date.now() + 86_400_000));
    const hora = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const dia = dataLocal(d);
    if (dia === hoje) return `hoje ${hora}`;
    if (dia === amanha) return `amanhã ${hora}`;
    return `${d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '')} ${hora}`;
  };
  function renderLembretes() {
    const box = $('#c-lembretes');
    // pendentes primeiro; rotinas pela hora do dia, lembretes pela data
    const chave = (l) => (l.rotina ? `0${l.rotina.hora || '00:00'}` : `1${l.quando || '9'}`);
    const lista = [...dados.lembretes].sort((a, b) => (a.feito - b.feito) || chave(a).localeCompare(chave(b)));
    const pendentes = lista.filter((l) => !l.feito && !l.rotina).length;
    $('#c-n-lemb').textContent = pendentes ? `${pendentes} pendente${pendentes === 1 ? '' : 's'}` : '';
    if (!lista.length) return box.replaceChildren(el('li', { class: 'vazio-casa', style: 'display:block' }, 'Nada para lembrar. Com data e hora, o Hub te avisa no balão.'));
    box.replaceChildren(...lista.map((l) => {
      // na rotina, a caixa pausa (não some: volta a avisar quando desmarcar)
      const cb = el('input', { type: 'checkbox', checked: !!l.feito, 'aria-label': l.rotina ? `Pausar: ${l.texto}` : `Feito: ${l.texto}`, title: l.rotina ? 'Pausar esta rotina' : null });
      cb.onchange = () => { l.feito = cb.checked; gravar(); renderLembretes(); };
      const atrasado = l.quando && !l.feito && new Date(l.quando) < new Date();
      const tirar = el('button', { class: 'btn-icone', title: 'Apagar', 'aria-label': `Apagar ${l.texto}` }, icone('lixo'));
      tirar.onclick = () => { dados.lembretes.splice(dados.lembretes.indexOf(l), 1); gravar(); renderLembretes(); renderAgenda(); };
      const quando = l.rotina ? rotinaTexto(l.rotina) : l.quando ? quandoTexto(l.quando) : '';
      return el('li', { class: [l.feito ? 'feito' : '', l.rotina ? 'rotina' : ''].join(' ').trim() || null }, cb,
        el('span', { class: 'txt' }, l.texto, l.detalhes ? el('small', { class: 'lemb-det' }, l.detalhes) : null),
        el('span', { class: `quando${atrasado ? ' atrasado' : ''}` }, quando), tirar);
    }));
  }

  // ---------- agenda ----------
  function renderSemana() {
    const hoje = new Date();
    const dias = Array.from({ length: 7 }, (_, i) => new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + i));
    const com = new Set(dados.agenda.map((a) => a.data));
    $('#c-semana').replaceChildren(...dias.map((d, i) => {
      const iso = dataLocal(d);
      const b = el('button', { type: 'button', class: [i === 0 ? 'hoje' : '', diaSel === iso ? 'sel' : ''].join(' ').trim() || null, title: d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) },
        el('small', {}, d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')), el('b', { class: 'num' }, String(d.getDate())), el('i', { class: com.has(iso) ? 'tem' : null }));
      b.onclick = () => { diaSel = diaSel === iso ? null : iso; $('#c-ag-data').value = diaSel || dataLocal(); renderAgenda(); };
      return b;
    }));
  }
  function renderAgenda() {
    renderSemana();
    const hoje = dataLocal();
    // apaga compromissos com mais de 7 dias
    const limite = dataLocal(new Date(Date.now() - 7 * 86_400_000));
    const antes = dados.agenda.length;
    dados.agenda = dados.agenda.filter((a) => a.data >= limite);
    if (dados.agenda.length !== antes) gravar();
    // rotinas de horário fixo entram no dia escolhido (ou hoje), marcadas como rotina
    const dia = diaSel || hoje;
    const rotinas = dados.lembretes.filter((l) => l.rotina?.hora && !l.feito && valeHoje(l.rotina, deData(dia)))
      .map((l) => ({ data: dia, hora: l.rotina.hora, titulo: l.texto, rotina: true }));
    const lista = [...dados.agenda.filter((a) => (diaSel ? a.data === diaSel : a.data >= hoje)), ...rotinas]
      .sort((a, b) => (a.data + (a.hora || '99')).localeCompare(b.data + (b.hora || '99'))).slice(0, 24);
    const box = $('#c-agenda');
    if (!lista.length) return box.replaceChildren(el('li', { class: 'vazio-casa', style: 'display:block' }, diaSel ? 'Nada marcado nesse dia.' : 'Nenhum compromisso pela frente.'));
    const itens = [];
    let ultimoDia = '';
    for (const a of lista) {
      if (a.data !== ultimoDia) {
        ultimoDia = a.data;
        const d = deData(a.data);
        const longo = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
        const rot = a.data === hoje ? 'Hoje' : a.data === dataLocal(new Date(Date.now() + 86_400_000)) ? 'Amanhã' : longo[0].toUpperCase() + longo.slice(1);
        itens.push(el('li', { style: 'display:block;padding:0' }, el('span', { class: 'dia-tit' }, rot)));
      }
      if (a.rotina) {
        itens.push(el('li', { class: 'ag ag-rotina', title: 'Rotina: muda em Lembretes' }, el('span', { class: 'hora' }, a.hora), el('span', { class: 'txt' }, a.titulo), el('span', { class: 'nota' }, 'rotina'), el('span')));
        continue;
      }
      const tirar = el('button', { class: 'btn-icone', title: 'Apagar', 'aria-label': `Apagar ${a.titulo}` }, icone('lixo'));
      tirar.onclick = () => { dados.agenda.splice(dados.agenda.indexOf(a), 1); gravar(); renderAgenda(); };
      itens.push(el('li', { class: 'ag' }, el('span', { class: 'hora' }, a.hora || 'dia todo'), el('span', { class: 'txt' }, a.titulo), el('span'), tirar));
    }
    box.replaceChildren(...itens);
  }

  // ---------- notas ----------
  function renderNotas() {
    const box = $('#c-notas');
    if (!dados.notas.length) return box.replaceChildren(el('p', { class: 'vazio-casa', style: 'grid-column: 1 / -1' }, 'Sem notas. Crie uma para anotar rápido.'));
    box.replaceChildren(...[...dados.notas].sort((a, b) => b.editado - a.editado).map((n) => {
      const ta = el('textarea', { 'aria-label': 'Nota', placeholder: 'Escreva…', spellcheck: 'true' });
      ta.value = n.texto;
      ta.addEventListener('input', () => { n.texto = ta.value; n.editado = Date.now(); gravar(); });
      ta.addEventListener('keydown', (e) => e.stopPropagation());
      const acoes = el('div', { class: 'nota-acoes' });
      const destinos = dados.integracoes.filter((i) => i.notas);
      if (destinos.length) {
        const rot = destinos.length === 1 ? `Enviar para ${destinos[0].nome}` : 'Enviar para…';
        const env = el('button', { class: 'btn-icone', title: rot, 'aria-label': rot }, icone('enviar'));
        env.onclick = (e) => {
          if (destinos.length === 1) return enviarNota(n, destinos[0], env);
          const r = env.getBoundingClientRect();
          abrirMenu(r.left, r.bottom + 4, [{ titulo: 'Enviar para' }, ...destinos.map((d) => ({ rotulo: d.nome, acao: () => enviarNota(n, d, env) }))]);
          e.stopPropagation();
        };
        acoes.append(env);
      }
      const tirar = el('button', { class: 'btn-icone', title: 'Apagar', 'aria-label': 'Apagar nota' }, icone('lixo'));
      tirar.onclick = () => {
        if (n.texto.trim() && !tirar.dataset.certeza) { tirar.dataset.certeza = '1'; tirar.title = 'Clique de novo para apagar'; aviso('Clique de novo para apagar a nota'); setTimeout(() => delete tirar.dataset.certeza, 3000); return; }
        dados.notas.splice(dados.notas.indexOf(n), 1); gravar(); renderNotas();
      };
      acoes.append(tirar);
      const quando = new Date(n.editado).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');
      return el('div', { class: 'nota-card' }, ta, el('span', { class: 'nota-data' }, quando), acoes);
    }));
  }

  async function enviarNota(n, destino, botao) {
    if (!n.texto.trim()) return aviso('Nota vazia', true);
    const [titulo, ...resto] = n.texto.trim().split('\n');
    botao.disabled = true;
    try {
      await enviar(destino, 'nota', titulo, resto.join('\n').trim());
      aviso(`Nota enviada para ${destino.nome}`);
    } catch (e) { aviso(`${destino.nome}: ${e}`, true); }
    botao.disabled = false;
  }

  // ---------- integrações ----------
  // sec: vai para o cofre do Windows (a interface nunca lê de volta); opc: pode ficar em branco
  const TIPOS = {
    notion: { nome: 'Notion', ic: 'pagina', recebe: ['notas'], padrao: ['notas'],
      ajuda: 'Em notion.so/my-integrations crie uma integração interna e copie o token. Na página que vai receber as notas, abra ⋯ › Conexões e adicione a integração.',
      campos: [{ k: 'token', rot: 'Token da integração (ntn_…)', sec: true }, { k: 'pagina', rot: 'Link da página do Notion' }] },
    webhook: { nome: 'Webhook', ic: 'globo', recebe: ['notas', 'avisos', 'botao'], padrao: ['botao'],
      ajuda: 'Para n8n, Make, Zapier, Home Assistant, IFTTT, Google Apps Script… O Hub manda um POST em JSON com origem, evento (nota, aviso, acao ou teste), titulo, texto e quando. Marcado como botão, vira uma ação rápida no Início.',
      campos: [{ k: 'url', rot: 'Endereço do webhook (https://…)', sec: true }, { k: 'token', rot: 'Token Bearer (opcional)', sec: true, opc: true }] },
    discord: { nome: 'Discord', ic: 'chat', recebe: ['notas', 'avisos'], padrao: ['notas'], teste: true,
      ajuda: 'No canal: Editar canal › Integrações › Webhooks › Novo webhook › Copiar URL do webhook.',
      campos: [{ k: 'url', rot: 'URL do webhook do Discord', sec: true }] },
    slack: { nome: 'Slack', ic: 'chat', recebe: ['notas', 'avisos'], padrao: ['notas'], teste: true,
      ajuda: 'Em api.slack.com/apps crie um app, ative Incoming Webhooks, escolha o canal e copie a URL.',
      campos: [{ k: 'url', rot: 'URL do Incoming Webhook', sec: true }] },
    telegram: { nome: 'Telegram', ic: 'enviar', recebe: ['notas', 'avisos'], padrao: ['notas', 'avisos'], teste: true,
      ajuda: 'Fale com o @BotFather, crie um bot com /newbot e copie o token. Mande um oi para o seu bot e pegue o seu chat id com o @userinfobot.',
      campos: [{ k: 'token', rot: 'Token do bot', sec: true }, { k: 'chat', rot: 'Chat id (ex.: 123456789)' }] },
    ntfy: { nome: 'ntfy', ic: 'sino', recebe: ['notas', 'avisos'], padrao: ['avisos'], teste: true,
      ajuda: 'Instale o app ntfy no celular e assine um tópico com nome difícil de adivinhar. Lembretes e agenda chegam como notificação no celular.',
      campos: [{ k: 'url', rot: 'Endereço do tópico (https://ntfy.sh/seu-topico)', sec: true }, { k: 'token', rot: 'Token de acesso (opcional)', sec: true, opc: true }] },
  };
  const RECEBE = {
    notas: ['Notas', 'Cada nota ganha o botão de enviar para cá'],
    avisos: ['Avisos', 'Lembretes e agenda também chegam aqui'],
    botao: ['Botão', 'Vira um botão em Ações rápidas, no Início'],
  };

  function enviar(integ, evento, titulo, texto = '') {
    if (!NO_APP) return Promise.resolve();
    return invoke('integracao_enviar', { id: integ.id, tipo: integ.tipo, publico: integ.pub || {}, evento, titulo, texto, quando: new Date().toISOString() });
  }

  function avisarIntegracoes(titulo, texto) {
    for (const i of dados.integracoes.filter((x) => x.avisos)) {
      enviar(i, 'aviso', titulo, texto).catch((e) => aviso(`${i.nome}: ${e}`, true));
    }
  }

  function renderTiposInt() {
    $('#c-int-tipos').replaceChildren(...Object.entries(TIPOS).map(([k, t]) => {
      const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(k === tipoNovo) }, icone(t.ic), t.nome);
      b.onclick = () => { tipoNovo = k; renderTiposInt(); };
      return b;
    }));
    const t = TIPOS[tipoNovo];
    $('#c-int-ajuda').textContent = t.ajuda;
    $('#c-int-campos').replaceChildren(
      ...t.campos.map((c) => el('input', { class: 'entrada', name: c.k, type: c.sec ? 'password' : 'text', autocomplete: 'off', spellcheck: 'false', placeholder: c.rot, 'aria-label': c.rot })),
      el('input', { class: 'entrada', name: '_nome', autocomplete: 'off', placeholder: `Nome para mostrar (ex.: ${tipoNovo === 'webhook' ? 'Luz da sala' : t.nome})`, 'aria-label': 'Nome para mostrar' }),
    );
  }

  function renderIntegracoes() {
    const box = $('#c-integracoes');
    if (!dados.integracoes.length) {
      box.replaceChildren(el('li', { class: 'vazio-casa', style: 'display:block' }, 'Nenhuma ainda. Conecte o Notion, um webhook (n8n, Make, Zapier, Home Assistant), Discord, Slack, Telegram ou o ntfy no celular.'));
    } else {
      box.replaceChildren(...dados.integracoes.map((i) => {
        const t = TIPOS[i.tipo] || { nome: i.tipo, ic: 'app', recebe: [] };
        const recebe = el('div', { class: 'int-recebe' }, ...t.recebe.map((r) => {
          const cb = el('input', { type: 'checkbox', checked: !!i[r] });
          cb.onchange = () => { i[r] = cb.checked; gravar(); renderNotas(); renderAcoes(); };
          return el('label', { title: RECEBE[r][1] }, cb, RECEBE[r][0]);
        }));
        const testar = el('button', { class: 'btn btn-texto btn-testar', title: 'Mandar uma mensagem de teste' }, 'Testar');
        testar.onclick = async () => {
          testar.disabled = true;
          try { await enviar(i, 'teste', 'Hub Home conectado', 'Mensagem de teste do Hub Home.'); aviso(`${i.nome}: teste enviado`); } catch (e) { aviso(`${i.nome}: ${e}`, true); }
          testar.disabled = false;
        };
        const tirar = el('button', { class: 'btn-icone', title: 'Remover', 'aria-label': `Remover ${i.nome}` }, icone('lixo'));
        tirar.onclick = async () => {
          if (!tirar.dataset.certeza) { tirar.dataset.certeza = '1'; aviso(`Clique de novo para remover ${i.nome}`); setTimeout(() => delete tirar.dataset.certeza, 3000); return; }
          if (NO_APP) await invoke('integracao_segredo', { id: i.id, segredos: {} }).catch(() => {});
          dados.integracoes.splice(dados.integracoes.indexOf(i), 1);
          gravar(); renderIntegracoes(); renderNotas(); renderAcoes();
        };
        return el('li', { class: 'int' }, icone(t.ic), el('span', { class: 'txt' }, i.nome, i.nome !== t.nome ? el('small', {}, t.nome) : null), recebe, testar, tirar);
      }));
    }
  }

  function renderAcoes() {
    const lista = dados.integracoes.filter((i) => i.botao && TIPOS[i.tipo]?.recebe.includes('botao'));
    $('#c-acoes-bloco').hidden = !lista.length;
    $('#c-acoes').replaceChildren(...lista.map((i) => {
      const b = el('button', { class: 'btn', title: `Disparar ${i.nome}` }, icone('raio-acao'), i.nome);
      b.onclick = async () => {
        b.disabled = true;
        try { await enviar(i, 'acao', i.nome); aviso(`${i.nome}: feito`); } catch (e) { aviso(`${i.nome}: ${e}`, true); }
        b.disabled = false;
      };
      return b;
    }));
  }

  function ligarIntegracoes() {
    const form = $('#c-int-form');
    const fechar = () => { form.hidden = true; form.reset(); };
    $('#c-int-add').onclick = () => { form.hidden = !form.hidden; if (!form.hidden) { renderTiposInt(); form.querySelector('.entrada')?.focus(); } };
    $('#c-int-cancelar').onclick = fechar;
    form.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const t = TIPOS[tipoNovo], valor = (k) => form.elements[k]?.value.trim() || '';
      const falta = t.campos.find((c) => !c.opc && !valor(c.k));
      if (falta) { form.elements[falta.k].focus(); return aviso(`Falta: ${falta.rot}`, true); }
      const integ = { id: novoId(), tipo: tipoNovo, nome: valor('_nome') || t.nome, pub: {} };
      const segredos = {};
      for (const c of t.campos) (c.sec ? segredos : integ.pub)[c.k] = valor(c.k);
      for (const r of t.recebe) integ[r] = t.padrao.includes(r);
      const botao = form.querySelector('.btn-primario');
      botao.disabled = true;
      try {
        if (NO_APP) await invoke('integracao_segredo', { id: integ.id, segredos });
        if (t.teste) {
          try { await enviar(integ, 'teste', 'Hub Home conectado', 'A partir de agora o Hub Home manda mensagens por aqui.'); } catch (err) {
            if (NO_APP) await invoke('integracao_segredo', { id: integ.id, segredos: {} }).catch(() => {});
            throw err;
          }
        }
        dados.integracoes.push(integ);
        gravar(); fechar(); renderIntegracoes(); renderNotas(); renderAcoes();
        aviso(t.teste ? `${integ.nome} conectado: mandei uma mensagem de teste` : `${integ.nome} conectado. Use Testar para conferir.`);
      } catch (err) { aviso(`${t.nome}: ${err}`, true); }
      botao.disabled = false;
    });
  }

  // ---------- montagem ----------
  function saudar() {
    const h = new Date().getHours();
    $('#c-saudacao').textContent = h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
    $('#c-data').textContent = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  function iniciar() {
    garantir();
    ligarCidade();
    ligarIntegracoes();
    ligarUsados();
    // segura o painel aberto enquanto um seletor de data/hora do Windows estiver aberto
    for (const id of ['#c-lemb-quando', '#c-ag-data', '#c-ag-hora']) {
      $(id).addEventListener('focus', () => (estado.segurar = true));
      $(id).addEventListener('blur', () => (estado.segurar = false));
    }
    $('#c-f-lemb').addEventListener('submit', (e) => {
      e.preventDefault();
      const texto = $('#c-lemb-txt').value.trim();
      if (!texto) return;
      const q = $('#c-lemb-quando').value;
      dados.lembretes.push({ id: novoId(), texto, quando: q ? new Date(q).toISOString() : null, feito: false, avisado: false });
      $('#c-lemb-txt').value = ''; $('#c-lemb-quando').value = '';
      gravar(); renderLembretes();
    });
    $('#c-f-agenda').addEventListener('submit', (e) => {
      e.preventDefault();
      const titulo = $('#c-ag-titulo').value.trim(), data = $('#c-ag-data').value || dataLocal();
      if (!titulo) return;
      dados.agenda.push({ id: novoId(), titulo, data, hora: $('#c-ag-hora').value || null, avisado: false });
      $('#c-ag-titulo').value = ''; $('#c-ag-hora').value = '';
      gravar(); renderAgenda();
    });
    $('#c-nova-nota').onclick = () => {
      dados.notas.push({ id: novoId(), texto: '', criado: Date.now(), editado: Date.now() });
      gravar(); renderNotas();
      $('#c-notas textarea')?.focus();
    };
    for (const b of document.querySelectorAll('[data-midia]')) {
      b.onclick = async () => { await invoke('midia_acao', { acao: b.dataset.midia }).catch(() => {}); setTimeout(lerMidia, 350); };
    }
    for (const id of ['#c-lemb-txt', '#c-ag-titulo', '#c-cidade-q']) $(id).addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    vigiar();
    setInterval(vigiar, 20_000); // roda sempre, mesmo com o painel recolhido
    // no modo jogo a leitura do que está tocando para; volta quando o jogo sai da frente
    if (NO_APP) TAURI.event.listen('modo-jogo', ({ payload: jogando }) => {
      if (jogando && timerMidia) { clearInterval(timerMidia); timerMidia = -1; }
      else if (!jogando && timerMidia === -1) comecarMidia();
    });
  }

  function mostrar() {
    garantir();
    saudar();
    $('#c-ag-data').value ||= dataLocal();
    atualizarTempo();
    comecarMidia();
    carregarUsados();
    renderLembretes();
    renderAgenda();
    renderNotas();
    renderIntegracoes();
    renderAcoes();
  }

  function sair() { if (timerMidia > 0) clearInterval(timerMidia); timerMidia = 0; }

  return { iniciar, mostrar, sair, criar, resumo, rotinaTexto };
})();
