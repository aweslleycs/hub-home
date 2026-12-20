'use strict';
// Hub Home: tela Configurações.
// - Teclas de atalho: a pessoa grava qualquer combinação para paleta, Hub, chat, modo jogo e desempenho.
// - Modo jogo: detecção automática ou só pela tecla; desempenho máximo "sempre", "perguntar" ou "nunca";
//   programas para fechar e reabrir. Avisos do jogo (sugestão de desempenho, ping alto) aparecem por cima, sem foco.
// - Ping no jogo e ExitLag, organizador de downloads, temperatura da CPU (driver PawnIO), chave do assistente.
// - Gravação de tela (som e quadros por segundo), Copiados (guardar e colar direto) e Foco (minutos).
// - Recursos (rosto vivo, monitor, calor) e atualização automática.
// As preferências ficam em dados.recursos (R(), em recursos.js) e cada mudança vai para o Rust na hora.

window.Config = (() => {
  let novaVersao = null;
  /** erros de registro das teclas, por ação (vêm do Rust) */
  let errosTecla = {};
  /** ação cuja tecla está sendo gravada agora */
  let gravando = null;

  const ACOES_TECLA = [
    ['paleta', 'Paleta de comandos', 'busca programas, abas, notas e ações'],
    ['hub', 'Abrir ou recolher o Hub', ''],
    ['chat', 'Abrir o chat', ''],
    ['jogo', 'Modo jogo na hora', 'liga e desliga sem esperar a detecção'],
    ['desempenho', 'Desempenho máximo', 'liga e desliga o plano de energia, até no meio do jogo'],
    ['gravar', 'Gravar a tela', 'grava a janela da frente (o jogo); de novo, para'],
    ['copiados', 'Copiados', 'histórico do que você copiou; Enter cola o primeiro'],
  ];

  /** "Ctrl+Alt+KeyJ" → "Ctrl + Alt + J" */
  const nomeTecla = (t) => (t ? t.split('+').map((p) => ({ Space: 'Espaço', Super: 'Win', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }[p]
    || p.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num '))).join(' + ') : '');

  // ---------- teclas de atalho ----------
  async function aplicarTeclas(avisar = false) {
    if (!NO_APP) return;
    errosTecla = await invoke('teclas_definir', { mapa: R().teclas }).catch(() => ({}));
    if (avisar) {
      const e = Object.entries(errosTecla);
      if (e.length) aviso(`${ACOES_TECLA.find(([k]) => k === e[0][0])?.[1]}: ${e[0][1]}. Escolha outra combinação.`, true);
    }
    if (!$('#v-config').hidden) renderTeclas();
  }

  function renderTeclas() {
    const r = R();
    $('#cf-teclas').replaceChildren(...ACOES_TECLA.map(([k, nome, nota]) => {
      const b = el('button', { type: 'button', class: `btn cf-tecla${gravando === k ? ' gravando' : ''}`, title: 'Clique e aperte a combinação nova' },
        gravando === k ? 'aperte as teclas…' : (nomeTecla(r.teclas[k]) || 'sem tecla'));
      b.onclick = () => gravarTecla(k);
      const erro = errosTecla[k] ? el('small', { class: 'cf-erro' }, errosTecla[k]) : null;
      return el('div', { class: 'cf-tecla-linha' }, el('span', { class: 'cf-tecla-nome' }, nome, nota ? el('small', {}, nota) : null, erro), b);
    }));
  }

  /** espera a próxima combinação: precisa de Ctrl, Alt, Shift ou Win (menos F1–F24); Esc cancela, Backspace limpa */
  async function gravarTecla(acao) {
    if (gravando) return;
    gravando = acao;
    estado.segurar = true;
    if (NO_APP) await invoke('teclas_pausar').catch(() => {});
    renderTeclas();
    const fim = (valor) => {
      document.removeEventListener('keydown', ouvir, true);
      gravando = null;
      estado.segurar = false;
      if (valor !== undefined) { R().teclas[acao] = valor; gravar(); }
      aplicarTeclas(valor !== undefined && !!valor);
      renderTeclas();
    };
    const ouvir = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (['Control', 'Alt', 'Shift', 'Meta', 'OS'].includes(e.key)) return;
      const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
      if (!mods.length && e.key === 'Escape') return fim();
      if (!mods.length && (e.key === 'Backspace' || e.key === 'Delete')) return fim('');
      if (!mods.length && !/^F\d{1,2}$/.test(e.code)) return aviso('Use junto com Ctrl, Alt, Shift ou Win.');
      fim([...mods, e.code].join('+'));
    };
    document.addEventListener('keydown', ouvir, true);
  }

  // ---------- modo jogo ----------
  function aplicarJogo() {
    if (!NO_APP) return;
    const j = R().jogo;
    invoke('modo_jogo_config', { config: { ativo: j.ativo, desempenho: j.desempenho, fechar: j.fechar, reabrir: j.reabrir } }).catch(() => {});
  }

  async function escolherApp(e) {
    const b = e.currentTarget.getBoundingClientRect(); // antes do await: depois dele o evento já não tem alvo
    const lista = await invoke('apps_abertos').catch(() => []);
    const j = R().jogo;
    const opcoes = lista.filter(([arq]) => !j.fechar.includes(arq)).slice(0, 16).map(([arq]) => ({
      rotulo: arq.replace(/\.exe$/i, ''),
      acao: () => { j.fechar.push(arq); gravar(); aplicarJogo(); render(); },
    }));
    if (!opcoes.length) return aviso('Nenhum outro programa aberto agora. Abra o que quer fechar ao jogar e tente de novo.');
    abrirMenu(b.left, b.bottom + 4, opcoes);
  }

  async function alternarJogo() {
    if (!NO_APP) return;
    const on = await invoke('jogo_alternar').catch(() => null);
    if (on != null) aviso(on ? 'Modo jogo ligado' : 'Modo jogo desligado');
  }

  async function alternarDesempenho(ligar = null) {
    if (!NO_APP) return null;
    const on = await invoke('desempenho_alternar', { ligar }).catch(() => null);
    if (on != null) avisoJogo(on ? 'Desempenho máximo ligado' : 'Desempenho máximo desligado', 'Volta ao plano de antes quando o jogo terminar.');
    return on;
  }

  /** aviso discreto que aparece até por cima do jogo (sem tirar o foco) e some sozinho; resposta de tecla não vai
   *  para o histórico, a não ser que extra peça */
  function avisoJogo(titulo, corpo, extra = {}) {
    mostrarBalao({ id: 0, site: 'hub', nome: 'Modo jogo', titulo, corpo, simbolo: simboloDe('controle'), durante_jogo: true, expira: 5000, semHistorico: true, ...extra });
  }

  function ligarEventosJogo() {
    if (!NO_APP) return;
    const tecla = () => nomeTecla(R().teclas.desempenho);
    TAURI.event.listen('jogo-sugestao', ({ payload: jogo }) => {
      avisoJogo(`Vai jogar${jogo ? ` ${jogo}` : ''}?`, `Que tal ligar o desempenho máximo?${tecla() ? ` Atalho: ${tecla()}.` : ''} Volta ao normal quando o jogo terminar.`,
        { expira: 14000, semHistorico: false, acoes: [{ rotulo: 'Ligar', evento: 'desempenho-ligar' }] });
    });
    TAURI.event.listen('tecla-jogo', ({ payload: on }) => avisoJogo(on ? 'Modo jogo ligado' : 'Modo jogo desligado', on ? 'O Hub sai do caminho até você desligar.' : 'O Hub volta ao normal.'));
    TAURI.event.listen('tecla-desempenho', ({ payload: on }) => avisoJogo(on ? 'Desempenho máximo ligado' : 'Desempenho máximo desligado', on ? 'Volta ao plano de antes quando o jogo terminar.' : 'Plano de energia de antes.'));
    TAURI.event.listen('ping-alto', ({ payload: p }) => {
      if (dados.silenciar) return;
      const media = p.media != null ? `${p.media} ms de média no último minuto` : 'o servidor parou de responder';
      const perda = p.perda ? `, ${p.perda}% sem resposta` : '';
      const n = { id: 0, site: 'hub', nome: 'Ping', titulo: `Conexão instável no ${p.jogo}`, simbolo: simboloDe('sinal'), durante_jogo: true, expira: 15000,
        corpo: `${media}${perda}.${p.exitlag.instalado ? ' Vale trocar a rota no ExitLag.' : ''}`,
        acoes: p.exitlag.instalado ? [{ rotulo: 'Abrir o ExitLag', evento: 'exitlag' }] : [] };
      mostrarBalao(n);
    });
    registrarAcao('desempenho-ligar', () => alternarDesempenho(true));
    registrarAcao('exitlag', () => invoke('exitlag_abrir').catch((e) => aviso(String(e), true)));
  }

  // ---------- ping ----------
  function aplicarPing() {
    if (!NO_APP) return;
    const p = R().ping;
    invoke('rede_config', { config: { ativo: p.ativo, limite: +p.limite || 90, alvo: p.alvo || '' } }).catch(() => {});
  }

  // ---------- downloads ----------
  function aplicarDownloads() {
    if (!NO_APP) return;
    const d = R().downloads;
    invoke('downloads_config', { config: { automatico: d.automatico, regras: d.regras.filter((x) => x.pasta.trim() && x.exts.length) } }).catch(() => {});
  }

  function renderRegras() {
    const d = R().downloads;
    $('#cf-dl-regras').replaceChildren(...d.regras.map((x, i) => {
      const pasta = el('input', { class: 'entrada', value: x.pasta, 'aria-label': 'Pasta', spellcheck: 'false' });
      const exts = el('input', { class: 'entrada', value: x.exts.join(', '), 'aria-label': `Extensões que vão para ${x.pasta}`, spellcheck: 'false' });
      pasta.onchange = () => { x.pasta = pasta.value.trim().replace(/[\\/:*?"<>|]/g, ''); gravar(); aplicarDownloads(); };
      exts.onchange = () => { x.exts = exts.value.toLowerCase().split(/[\s,;]+/).map((e) => e.replace(/^\./, '')).filter(Boolean); gravar(); aplicarDownloads(); };
      const tirar = el('button', { type: 'button', class: 'btn-icone', title: 'Tirar esta regra', 'aria-label': `Tirar a regra ${x.pasta}` }, icone('fechar'));
      tirar.onclick = () => { d.regras.splice(i, 1); gravar(); aplicarDownloads(); renderRegras(); };
      return el('div', { class: 'cf-regra' }, pasta, exts, tirar);
    }));
  }

  /** organiza agora (botão, paleta) e guarda no histórico; manual = avisa mesmo sem nada para mover */
  async function organizarDownloads(manual = true) {
    if (!NO_APP) return;
    aplicarDownloads();
    const movidos = await invoke('downloads_organizar').catch(() => []);
    if (movidos.length) {
      Historico.downloads(movidos);
      aviso(`${movidos.length === 1 ? '1 arquivo organizado' : `${movidos.length} arquivos organizados`} (desfaz pelo Histórico)`);
    } else if (manual) aviso('Nada para organizar: os arquivos soltos já estão nas pastas ou não têm regra.');
  }

  // ---------- temperatura ----------
  async function renderTemperatura() {
    if (!NO_APP) { $('#cf-temp-estado').textContent = 'No app, aqui aparece o estado do leitor de temperatura.'; return; }
    const e = await invoke('sensores_estado').catch(() => null);
    if (!e) return;
    const cpu = e.cpu.replace(/\s*\d+-Core Processor/i, '').replace(/\(R\)|\(TM\)/g, '').trim() || 'CPU';
    const [txt, instalar, remover] = !e.suportada
      ? [`O Hub ainda não sabe ler a temperatura da ${cpu}. Com o LibreHardwareMonitor aberto, ela aparece no Início.`, false, false]
      : e.lendo ? [`Lendo a temperatura da ${cpu} pelo driver PawnIO. O leitor roda só enquanto o Hub está aberto.`, false, true]
      : e.tarefa ? [`Leitor instalado. Ele começa sozinho quando o Início mostra o monitor.`, false, true]
      : [`A ${cpu} só informa a temperatura com um driver. O Hub instala o PawnIO (gratuito, assinado e o mesmo do LibreHardwareMonitor) e um leitor que roda junto com ele. O Windows pede permissão de administrador uma vez.`, true, false];
    $('#cf-temp-estado').textContent = txt;
    $('#cf-temp-instalar').hidden = !instalar;
    $('#cf-temp-remover').hidden = !remover;
  }

  /** botão do Início e de Configurações: instala o driver e o leitor (uma janela de permissão do Windows) */
  async function liberarTemperatura() {
    if (!NO_APP) return;
    aviso('Confirme a permissão de administrador na janela do Windows…');
    estado.segurar = true;
    try {
      await invoke('sensores_instalar');
      aviso('Temperatura liberada: aparece no Início em alguns segundos.');
      R().semAvisoTemp = false; gravar();
    } catch (e) {
      aviso(`Temperatura: ${e}`, true);
    } finally {
      estado.segurar = false;
      if (!$('#v-config').hidden) renderTemperatura();
    }
  }

  // ---------- assistente ----------
  async function renderIA() {
    if (!NO_APP) return;
    const tem = await invoke('ia_chave', { chave: null }).catch(() => false);
    $('#cf-ia-estado').textContent = tem ? 'Claude conectado: o chat conversa livre e lê qualquer PDF.' : 'Sem chave: o chat usa o assistente local.';
    $('#cf-ia-remover').hidden = !tem;
    window.Chat?.atualizarModo(tem);
  }

  // ---------- atualização ----------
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
      if (!$('#v-config').hidden) render();
    } catch (e) { if (manual) aviso(`Não consegui procurar: ${e}`, true); }
  }

  async function instalar() {
    if (!novaVersao) return;
    aviso(`Baixando a versão ${novaVersao.versao}… o Hub reinicia sozinho.`);
    $('#ap-instalar').disabled = true;
    try { await invoke('atualizacao_instalar'); } catch (e) { aviso(`Atualização: ${e}`, true); $('#ap-instalar').disabled = false; }
  }

  /** abre Configurações já na seção pedida (ex.: 'recursos', 'temp') */
  async function abrirEm(secao) {
    if (estado.modo === 'bolha') await abrirPainel();
    await abrirPagina('config');
    requestAnimationFrame(() => $(`#cf-sec-${secao}`)?.scrollIntoView({ block: 'start' }));
  }

  // ---------- tela ----------
  function render() {
    const r = R();
    renderTeclas();
    $('#ap-jogo').checked = r.jogo.ativo;
    $('#ap-desempenho').value = r.jogo.desempenho;
    $('#ap-reabrir').checked = r.jogo.reabrir;
    $('#ap-fechar').replaceChildren(...(r.jogo.fechar.length ? r.jogo.fechar.map((n) => {
      const b = el('button', { class: 'h-chip ap-chip-x', type: 'button', title: `Não fechar mais ${n}` }, n.replace(/\.exe$/i, ''), icone('fechar'));
      b.onclick = () => { r.jogo.fechar = r.jogo.fechar.filter((x) => x !== n); gravar(); aplicarJogo(); render(); };
      return b;
    }) : [el('span', { class: 'nota' }, 'nenhum')]));
    $('#cf-ping').checked = r.ping.ativo;
    $('#cf-ping-limite').value = r.ping.limite;
    $('#cf-ping-alvo').value = r.ping.alvo || '';
    for (const id of ['#cf-ping-limite', '#cf-ping-alvo']) $(id).disabled = !r.ping.ativo;
    if (NO_APP) invoke('exitlag_estado').then((x) => {
      $('#cf-exitlag').textContent = x.instalado ? 'ExitLag encontrado: o aviso de ping traz o botão para abrir o programa e trocar a rota.' : 'ExitLag não encontrado neste PC. O aviso de ping funciona sem ele.';
    }).catch(() => {});
    $('#cf-dl-auto').checked = r.downloads.automatico;
    renderRegras();
    $('#cf-grav-som').checked = r.gravacao.som;
    $('#cf-grav-fps').value = String(r.gravacao.fps);
    $('#cf-cp-ativo').checked = r.copiados.ativo;
    $('#cf-cp-colar').checked = r.copiados.colar;
    $('#cf-cp-colar').disabled = !r.copiados.ativo;
    $('#cf-foco-min').value = r.foco.minutos;
    $('#cf-foco-pausa').value = r.foco.pausa;
    renderTemperatura();
    renderIA();
    $('#ap-rosto-vivo').checked = r.rostoVivo;
    $('#ap-monitor').checked = r.monitor;
    $('#ap-calor').checked = r.calor;
    $('#ap-atualizar').checked = r.atualizar;
    const btn = $('#ap-instalar');
    btn.hidden = !novaVersao;
    if (novaVersao) btn.textContent = `Atualizar para a ${novaVersao.versao}`;
    renderSites();
  }

  async function iniciar() {
    const r = R();
    gravar(); // grava a migração das preferências antigas
    $('#ap-jogo').onchange = (e) => { r.jogo.ativo = e.target.checked; gravar(); aplicarJogo(); };
    $('#ap-desempenho').onchange = (e) => { r.jogo.desempenho = e.target.value; gravar(); aplicarJogo(); };
    $('#ap-reabrir').onchange = (e) => { r.jogo.reabrir = e.target.checked; gravar(); aplicarJogo(); };
    $('#ap-fechar-add').onclick = escolherApp;
    $('#cf-ping').onchange = (e) => { r.ping.ativo = e.target.checked; gravar(); aplicarPing(); render(); };
    $('#cf-ping-limite').onchange = (e) => { r.ping.limite = Math.min(400, Math.max(20, +e.target.value || 90)); gravar(); aplicarPing(); };
    $('#cf-ping-alvo').onchange = (e) => { r.ping.alvo = e.target.value.trim(); gravar(); aplicarPing(); };
    $('#cf-dl-auto').onchange = (e) => { r.downloads.automatico = e.target.checked; gravar(); aplicarDownloads(); if (r.downloads.automatico) organizarDownloads(false); };
    $('#cf-dl-agora').onclick = () => organizarDownloads(true);
    $('#cf-dl-pasta').onclick = async () => invoke('abrir', { alvo: await invoke('downloads_pasta') }).catch((e) => aviso(String(e), true));
    $('#cf-dl-padrao').onclick = () => { r.downloads.regras = REGRAS_DOWNLOADS.map((x) => ({ ...x, exts: [...x.exts] })); gravar(); aplicarDownloads(); renderRegras(); };
    $('#cf-temp-instalar').onclick = liberarTemperatura;
    $('#cf-temp-remover').onclick = async () => { await invoke('sensores_remover').catch(() => {}); aviso('Leitor de temperatura removido (o driver continua, para outros programas).'); renderTemperatura(); };
    $('#cf-ia').addEventListener('submit', async (e) => {
      e.preventDefault();
      const chave = $('#cf-ia-chave').value.trim();
      if (!chave) return;
      try { await invoke('ia_chave', { chave }); $('#cf-ia-chave').value = ''; aviso('Chave guardada no Cofre do Windows'); } catch (err) { aviso(String(err), true); }
      renderIA();
    });
    $('#cf-ia-remover').onclick = async () => { await invoke('ia_chave', { chave: '' }).catch(() => {}); aviso('Chave removida'); renderIA(); };
    $('#cf-grav-som').onchange = (e) => { r.gravacao.som = e.target.checked; gravar(); Gravacao.aplicar(); };
    $('#cf-grav-fps').onchange = (e) => { r.gravacao.fps = +e.target.value; gravar(); Gravacao.aplicar(); };
    $('#cf-cp-ativo').onchange = (e) => { r.copiados.ativo = e.target.checked; gravar(); Copiados.aplicar(); render(); };
    $('#cf-cp-colar').onchange = (e) => { r.copiados.colar = e.target.checked; gravar(); };
    $('#cf-foco-min').onchange = (e) => { r.foco.minutos = Math.min(240, Math.max(5, Math.round(+e.target.value) || 25)); e.target.value = r.foco.minutos; gravar(); Foco.desenhar(); };
    $('#cf-foco-pausa').onchange = (e) => { r.foco.pausa = Math.min(60, Math.max(1, Math.round(+e.target.value) || 5)); e.target.value = r.foco.pausa; gravar(); };
    $('#ap-rosto-vivo').onchange = (e) => { r.rostoVivo = e.target.checked; gravar(); window.RostoVivo?.aplicar(); };
    $('#ap-monitor').onchange = (e) => { r.monitor = e.target.checked; gravar(); };
    $('#ap-calor').onchange = (e) => { r.calor = e.target.checked; gravar(); };
    $('#ap-atualizar').onchange = (e) => { r.atualizar = e.target.checked; gravar(); if (r.atualizar) procurar(); };
    $('#ap-procurar').onclick = () => procurar(true);
    $('#ap-instalar').onclick = instalar;
    $('#b-cf-voltar').onclick = voltarPagina;
    for (const id of ['#cf-ping-limite', '#cf-ping-alvo', '#cf-ia-chave', '#cf-foco-min', '#cf-foco-pausa']) $(id).addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    if (!ATUALIZACOES) { $('#ap-atualizar').closest('label').hidden = true; $('#ap-procurar').hidden = true; }
    if (NO_APP) {
      const v = await TAURI.app.getVersion().catch(() => '');
      $('#ap-versao').textContent = v ? `você está na ${v}` : '';
      TAURI.event.listen('downloads-movidos', ({ payload: movidos }) => {
        const id = Historico.downloads(movidos);
        if (dados.silenciar) return;
        mostrarBalao({ id: 0, site: 'historico', nome: 'Downloads', titulo: movidos.length === 1 ? '1 arquivo organizado' : `${movidos.length} arquivos organizados`,
          corpo: movidos.slice(0, 3).map((m) => m.para.split('\\').slice(-2).join('\\')).join(' · '), simbolo: simboloDe('download'),
          acoes: [{ rotulo: 'Desfazer', evento: 'desfazer-downloads', dados: id }] });
      });
    }
    registrarAcao('desfazer-downloads', (id) => Historico.desfazer(id));
    ligarEventosJogo();
    aplicarJogo();
    aplicarPing();
    aplicarDownloads();
    aplicarTeclas();
    if (ATUALIZACOES) {
      setTimeout(() => { if (R().atualizar) procurar(); }, 45_000);
      setInterval(() => { if (R().atualizar) procurar(); }, 6 * 3600_000);
    }
  }

  return { iniciar, render, procurar, abrirEm, liberarTemperatura, organizarDownloads, alternarJogo, alternarDesempenho, nomeTecla };
})();
