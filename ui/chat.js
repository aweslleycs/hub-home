'use strict';
// Hub Home: aba Chat. Um assistente que organiza o dia: transforma pedidos e PDFs (plano de dieta, por exemplo)
// em lembretes, rotinas e compromissos. Cada proposta aparece com caixas de seleção e só vale depois de "Criar".
// - Sem chave: o interpretador local daqui entende frases comuns e lê PDFs com texto (pdf_texto no Rust).
// - Com a chave do Claude (Configurações → Assistente): ia_conversar no Rust, com a conversa e o PDF inteiro.
// A conversa fica em dados.chat (últimas 100 falas).

window.Chat = (() => {
  let comIA = false, pensando = false;
  /** arquivo anexado e ainda não enviado: { nome, b64, pdf } */
  let anexo = null;

  const C = () => (dados.chat ||= { msgs: [] });
  const pad = (n) => String(n).padStart(2, '0');
  const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const maiuscula = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

  // =================================================================================================
  // interpretador local
  // =================================================================================================

  /** refeições reconhecidas nos planos de dieta, com o horário usual quando o plano não traz */
  const REFEICOES = [
    [/caf[eé] da manh[aã]|desjejum|caf[eé]\s*([-–:(]|\d|$)/i, 'Café da manhã', '07:00'],
    [/cola[cç][aã]o|lanche da manh[aã]/i, 'Lanche da manhã', '10:00'],
    [/almo[cç]o/i, 'Almoço', '12:30'],
    [/pr[eé][\s-]?treino/i, 'Pré-treino', '17:00'],
    [/p[oó]s[\s-]?treino/i, 'Pós-treino', '19:00'],
    [/lanche( da tarde)?\b|merenda/i, 'Lanche da tarde', '16:00'],
    [/jantar/i, 'Jantar', '19:30'],
    [/ceia/i, 'Ceia', '22:00'],
  ];
  const DIAS = { domingo: 0, dom: 0, segunda: 1, seg: 1, terca: 2, 'terça': 2, ter: 2, quarta: 3, qua: 3, quinta: 4, qui: 4, sexta: 5, sex: 5, sabado: 6, 'sábado': 6, sab: 6 };
  // 7h, 7 h, 7hs, 12h30, 07:30, 19 horas (o ":" só vale com os minutos, para "Refeição 5: jantar" não virar 05:00)
  const HORA = /\b(\d{1,2})(?:\s*h(?:rs?|s)?\s*(\d{2})?|:(\d{2})|\s*horas?)\b/i;

  /** "7h", "07:30", "19 horas" → "07:00" / "07:30" / "19:00" */
  const horaDe = (txt) => {
    if (/meio[- ]dia/i.test(txt)) return '12:00';
    const m = txt.match(HORA);
    const min = +(m?.[2] || m?.[3] || 0);
    if (!m || +m[1] > 23 || min > 59) return null;
    return `${pad(+m[1])}:${pad(min)}`;
  };

  /** plano de dieta em texto → rotinas diárias, uma por refeição */
  function lerDieta(texto) {
    const linhas = texto.split(/\r?\n/).map((l) => l.replace(/^[\s•·\-–*▪●○◦]+/, '').trim()).filter(Boolean);
    const refeicoes = [];
    let atual = null;
    for (const l of linhas) {
      // título de refeição: linha curta que começa pelo nome dela ("Almoço 12h", "3 - Jantar", "Refeição 1: café da manhã")
      const cab = l.replace(/^(\d+\s*[ªº.)\-–:]?\s*|refei[cç][aã]o\s*\d*\s*[-–:]?\s*)/i, '');
      const tipo = l.length <= 60 ? REFEICOES.find(([re]) => cab.search(re) === 0) : null;
      if (tipo) {
        // a mesma refeição repetida (ex.: "Opção 2") continua na anterior
        const ja = refeicoes.find((r) => r.texto === tipo[1]);
        if (ja) { if (ja.padrao && horaDe(cab)) { ja.hora = horaDe(cab); ja.padrao = false; } atual = ja; continue; }
        const hora = horaDe(cab);
        atual = { tipo: 'rotina', texto: tipo[1], hora: hora || tipo[2], padrao: !hora, dias: [], itens: [] };
        refeicoes.push(atual);
      } else if (atual && atual.itens.length < 10 && l.length > 2 && !/^(p[aá]gina|nutricionista|crn|paciente|data)\b/i.test(l)) {
        atual.itens.push(l);
      }
    }
    for (const r of refeicoes) r.detalhes = r.itens.join('; ').slice(0, 220);
    return refeicoes.sort((a, b) => a.hora.localeCompare(b.hora));
  }

  /** frase → ação (ou null): rotinas com intervalo ou dias, lembretes com dia e hora */
  function lerPedido(frase) {
    let t = ` ${frase.trim()} `;
    const limpar = (re) => { t = t.replace(re, ' '); };
    // a cada N horas/minutos
    const cada = t.match(/a cada\s+(\d+|uma|meia)\s*(horas?|h|minutos?|min)\b/i);
    if (cada) {
      const n = cada[1] === 'uma' ? 1 : cada[1] === 'meia' ? 0.5 : +cada[1];
      const min = /^h/i.test(cada[2]) ? n * 60 : n;
      limpar(cada[0]);
      return { tipo: 'rotina', intervalo_min: Math.max(15, Math.round(min)), texto: textoDe(t), dias: [] };
    }
    const hora = horaDe(t);
    // "às 7h", "as 21:00": a preposição sai junto com a hora (\b não funciona antes de letra acentuada)
    const tirarHora = () => { limpar(/(^|\s)(?:às|as|a partir das|ao)\s+(?=\d)/gi); limpar(/(ao\s+)?meio[- ]dia/gi); limpar(HORA); };
    // dias da semana
    let dias = null;
    if (/todo(s os)? dias?|diariamente|todo santo dia/i.test(t)) dias = [];
    else if (/dias? [uú]te(l|is)|de segunda a sexta/i.test(t)) dias = [1, 2, 3, 4, 5];
    else if (/fi(m|ns) de semana/i.test(t)) dias = [0, 6];
    else {
      const achados = [...t.toLowerCase().matchAll(/\b(?:toda?s?\s+(?:as?\s+)?)?(domingo|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado)s?(?:-feiras?)?\b/g)];
      if (achados.length && /toda?s?\b/i.test(t)) dias = [...new Set(achados.map((m) => DIAS[m[1].replace('ç', 'c')]))];
    }
    if (dias && hora) {
      limpar(/todo(s os)? dias?|diariamente|dias? [uú]te(l|is)|de segunda a sexta|fi(m|ns) de semana/gi);
      limpar(/\b(?:toda?s?\s+(?:as?\s+)?)?(domingo|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado)s?(?:-feiras?)?\b/gi);
      tirarHora();
      return { tipo: 'rotina', hora, dias, texto: textoDe(t) };
    }
    if (!hora) return null;
    // lembrete com dia: hoje (ou amanhã, se a hora já passou), amanhã, depois de amanhã ou "dia 25"
    const d = new Date();
    if (/depois de amanh[aã]/i.test(t)) d.setDate(d.getDate() + 2);
    else if (/amanh[aã]/i.test(t)) d.setDate(d.getDate() + 1);
    else {
      const dia = t.match(/\bdia\s+(\d{1,2})\b/i);
      if (dia) { d.setDate(+dia[1]); if (d < new Date()) d.setMonth(d.getMonth() + 1); }
      else if (hora < `${pad(d.getHours())}:${pad(d.getMinutes())}`) d.setDate(d.getDate() + 1);
    }
    limpar(/depois de amanh[aã]|amanh[aã]|hoje|\bdia\s+\d{1,2}\b/gi);
    tirarHora();
    const compromisso = /^\s*(marca|marque|agenda|agende)\b/i.test(frase) || /consulta|reuni[aã]o|dentista|m[eé]dico|entrevista|prova/i.test(frase);
    const data = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    return { tipo: compromisso ? 'compromisso' : 'lembrete', data, hora, texto: textoDe(t), dias: [] };
  }

  /** o que sobra da frase vira o título ("me lembra de beber água" → "Beber água") */
  const textoDe = (t) => maiuscula(t
    .replace(/^\s*(me\s+)?(lembretes?|lembr[ae]r?|avis[ae]r?|marc[ae]r?|agend[ae]r?)\s*(-?me)?\s*(:|de|da|do|para|pra|que)?\s*/i, '')
    .replace(/^\s*((e|,|que)\s+)+/i, '')
    .replace(/(\s+(e|,|de|da|do|para|pra|às|as|a))+\s*$/i, '')
    .replace(/\s{2,}/g, ' ').trim()) || 'Lembrete';

  /** resposta sem IA: dieta (texto do PDF), pedido de lembrete/rotina, ou o que existe hoje */
  /** pedidos que viram ação na hora, com ou sem a chave do Claude: foco e gravação de tela */
  function comandoRapido(t) {
    if (/^\s*(?:encerra|encerrar|para|parar|termina|terminar|cancela|cancelar)\s+(?:o\s+)?(?:foco|pomodoro)\b/i.test(t)) {
      if (!Foco.ativo()) return { resposta: 'Não tem foco rodando agora.', acoes: [] };
      Foco.encerrar();
      return { resposta: 'Foco encerrado. Os avisos que estavam esperando já saíram.', acoes: [] };
    }
    if (/^\s*(?:(?:começa|começar|comece|inicia|iniciar|liga|ligar|bora|quero|vamos)\s+)?(?:(?:um|uma|o|modo)\s+)*(?:foco|pomodoro|focar)\b/i.test(t)) {
      const m = t.match(/(\d{1,3})\s*(?:min|minutos?)\b/i), h = t.match(/(\d)\s*h(?:oras?)?\b/i);
      const min = Math.min(240, Math.max(1, m ? +m[1] : h ? +h[1] * 60 : R().foco.minutos));
      Foco.comecar(min);
      return { resposta: `Foco de ${min} min começou. Os avisos dos sites esperam até o fim; lembretes e agenda continuam chegando.`, acoes: [] };
    }
    if (/^\s*(?:grava|gravar|grave|começa a gravar|começar a gravar)\b.*\btela\b/i.test(t)) {
      Gravacao.comecar();
      return { resposta: 'Abri a lista de telas e janelas: escolha o que gravar. Para parar, use o botão vermelho no topo do Hub ou a tecla de gravar.', acoes: [] };
    }
    return null;
  }

  async function responderLocal(texto) {
    if (anexo) {
      const a = anexo;
      let conteudo = '';
      if (a.pdf) conteudo = await invoke('pdf_texto', { pdf: a.b64 }).catch(() => '');
      else conteudo = new TextDecoder().decode(Uint8Array.from(atob(a.b64), (c) => c.charCodeAt(0)));
      const refeicoes = lerDieta(conteudo);
      if (refeicoes.length) {
        const padrao = refeicoes.some((r) => r.padrao);
        return { resposta: `Li o plano em ${a.nome} e achei ${refeicoes.length} refeições. Separei cada uma num aviso diário com o que comer.${padrao ? ' Onde o plano não dizia a hora, usei o horário usual: ajuste se quiser.' : ''}`, acoes: refeicoes };
      }
      if (!conteudo.trim()) return { resposta: `Não consegui ler texto em ${a.nome}: parece um PDF escaneado (imagem). Com a chave do Claude em Configurações → Assistente, eu leio esse tipo também.`, acoes: [] };
      return { resposta: `Li ${a.nome}, mas não achei refeições nem horários. Me diga o que quer lembrar (ex.: "todo dia às 8h tomar o remédio").`, acoes: [] };
    }
    if (/^(o que|quais?|minhas?|lista|mostra).*(hoje|rotinas?|lembretes?|agenda|marcado)/i.test(texto)) {
      return { resposta: `Isto é o que está marcado:\n${Inicio.resumo()}`, acoes: [] };
    }
    const partes = texto.split(/\s*(?:;|\n|\be também\b)\s*/i).filter(Boolean);
    const acoes = partes.map(lerPedido).filter(Boolean);
    if (acoes.length) return { resposta: acoes.length === 1 ? 'Entendi assim:' : `Entendi ${acoes.length} pedidos:`, acoes };
    return {
      resposta: 'Ainda não entendi esse pedido. Funciona assim: "me lembra de beber água a cada 2 horas", "todo dia às 21h tomar o remédio", '
        + '"amanhã às 14h consulta no dentista", ou anexe o PDF da dieta. Com a chave do Claude (Configurações → Assistente), converso sobre qualquer coisa.',
      acoes: [],
    };
  }

  // =================================================================================================
  // conversa
  // =================================================================================================

  function contexto() {
    const d = new Date();
    return `Agora: ${d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ${pad(d.getHours())}:${pad(d.getMinutes())} (data ISO ${hoje()}).\nJá marcado no Hub:\n${Inicio.resumo()}`;
  }

  async function enviar() {
    const caixa = $('#ch-txt');
    const texto = caixa.value.trim();
    if ((!texto && !anexo) || pensando) return;
    const c = C();
    c.msgs.push({ papel: 'eu', texto: texto || `(anexo: ${anexo.nome})`, anexo: anexo?.nome, t: Date.now() });
    caixa.value = ''; ajustarCaixa();
    pensando = true; render();
    let r;
    try {
      const rapido = !anexo && comandoRapido(texto);
      if (rapido) r = rapido;
      else if (comIA && NO_APP) {
        const historico = c.msgs.slice(-20).map((m) => ({ papel: m.papel, texto: m.texto }));
        const txtAnexo = anexo && !anexo.pdf ? `\n\n[conteúdo de ${anexo.nome}]\n${new TextDecoder().decode(Uint8Array.from(atob(anexo.b64), (ch) => ch.charCodeAt(0)))}` : '';
        if (txtAnexo) historico[historico.length - 1].texto += txtAnexo;
        r = await invoke('ia_conversar', { historico, contexto: contexto(), pdf: anexo?.pdf ? anexo.b64 : null });
      } else r = await responderLocal(texto);
    } catch (e) {
      r = { resposta: `Não deu certo agora: ${e}`, acoes: [] };
    }
    anexo = null; mostrarAnexo();
    pensando = false;
    c.msgs.push({ papel: 'hub', texto: r.resposta, acoes: (r.acoes || []).map((a) => ({ ...a, sel: true })), t: Date.now() });
    if (c.msgs.length > 100) c.msgs.splice(0, c.msgs.length - 100);
    gravar(); render();
  }

  /** cria as ações marcadas de uma resposta */
  function criarAcoes(m) {
    const escolhidas = m.acoes.filter((a) => a.sel);
    if (!escolhidas.length) return aviso('Marque pelo menos um item');
    for (const a of escolhidas) Inicio.criar(a);
    m.criado = escolhidas.length;
    const nomes = escolhidas.map((a) => a.texto);
    Historico.registrar({ tipo: 'chat', titulo: escolhidas.length === 1 ? `${nomes[0]} criado pelo chat` : `${escolhidas.length} itens criados pelo chat`, corpo: nomes.join(', ') });
    C().msgs.push({ papel: 'hub', texto: `Pronto: ${escolhidas.length === 1 ? 'criado' : `${escolhidas.length} itens criados`}. Ficam em Lembretes, no Início${escolhidas.some((a) => a.tipo !== 'lembrete') ? ', e os horários fixos aparecem na Agenda' : ''}.`, t: Date.now() });
    gravar(); render();
  }

  /** quando cada ação vai avisar, em português */
  function quandoDe(a) {
    if (a.tipo === 'rotina') return Inicio.rotinaTexto(a.intervalo_min ? { intervalo: a.intervalo_min } : { hora: a.hora || '08:00', dias: a.dias || [] });
    const dia = a.data ? new Date(`${a.data}T12:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '') : 'hoje';
    return `${a.data === hoje() ? 'hoje' : dia}${a.hora ? ` ${a.hora}` : ''}`;
  }

  function cartaoAcoes(m) {
    const ic = { rotina: 'relogio', lembrete: 'sino', compromisso: 'calendario' };
    const rotuloCriar = () => `Criar ${m.acoes.filter((a) => a.sel).length || ''}`.trim();
    const criar = el('button', { type: 'button', class: 'btn btn-primario' }, rotuloCriar());
    criar.onclick = () => criarAcoes(m);
    const linhas = m.acoes.map((a) => {
      const cb = el('input', { type: 'checkbox', checked: !!a.sel, disabled: !!m.criado, 'aria-label': a.texto });
      cb.onchange = () => { a.sel = cb.checked; criar.textContent = rotuloCriar(); gravar(); };
      // hora editável direto no cartão (rotinas e lembretes de horário fixo)
      let hora = null;
      if (!m.criado && a.hora && !a.intervalo_min) {
        hora = el('input', { type: 'time', class: 'entrada ch-hora', value: a.hora, 'aria-label': `Hora de ${a.texto}` });
        hora.onchange = () => { a.hora = hora.value || a.hora; a.padrao = false; gravar(); render(); };
      }
      return el('label', { class: 'ch-acao' }, cb, el('span', { class: 'ch-acao-ic' }, icone(ic[a.tipo] || 'sino')),
        el('span', { class: 'ch-acao-txt' }, el('strong', {}, a.texto), a.detalhes ? el('small', {}, a.detalhes) : null),
        hora || el('span', { class: 'nota ch-quando' }, quandoDe(a)));
    });
    const rodape = m.criado
      ? el('p', { class: 'nota' }, `${m.criado} criado${m.criado > 1 ? 's' : ''}`)
      : el('div', { class: 'int-botoes' },
        criar,
        Object.assign(el('button', { type: 'button', class: 'btn btn-texto' }, 'Descartar'), { onclick: () => { m.criado = 0; m.acoes = []; gravar(); render(); } }));
    return el('div', { class: 'ch-acoes' }, ...linhas, rodape);
  }

  function render() {
    const c = C();
    const box = $('#ch-msgs');
    const falas = c.msgs.map((m) => el('div', { class: `ch-msg ${m.papel === 'eu' ? 'eu' : 'hub'}` },
      m.anexo ? el('span', { class: 'h-chip ch-anexo' }, icone('clipe'), m.anexo) : null,
      m.texto && !(m.anexo && m.texto.startsWith('(anexo:')) ? el('p', {}, m.texto) : null,
      m.acoes?.length ? cartaoAcoes(m) : null));
    if (!c.msgs.length) {
      falas.push(el('div', { class: 'ch-vazio' },
        el('strong', {}, 'Organizo seu dia por aqui'),
        el('p', { class: 'nota' }, 'Peça lembretes e rotinas em português, ou anexe o PDF de uma dieta: eu separo as refeições e marco os avisos. Nada é criado sem você confirmar.'),
        el('div', { class: 'ch-sugestoes' }, ...['me lembra de beber água a cada 2 horas', 'todo dia às 21h tomar o remédio', 'amanhã às 14h consulta no dentista'].map((s) => {
          const b = el('button', { type: 'button', class: 'h-chip' }, s);
          b.onclick = () => { $('#ch-txt').value = s; enviar(); };
          return b;
        }))));
    }
    if (pensando) falas.push(el('div', { class: 'ch-msg hub pensando' }, el('p', {}, comIA ? 'Pensando…' : 'Lendo…')));
    box.replaceChildren(...falas);
    box.scrollTop = box.scrollHeight;
  }

  // =================================================================================================
  // anexos e caixa de texto
  // =================================================================================================

  function mostrarAnexo() {
    const a = $('#ch-anexo');
    a.hidden = !anexo;
    if (!anexo) { atualizarModo(comIA); return; }
    const x = el('button', { type: 'button', class: 'btn-icone', 'aria-label': 'Tirar o anexo' }, icone('fechar'));
    x.onclick = () => { anexo = null; mostrarAnexo(); };
    a.replaceChildren(icone('clipe'), anexo.nome, x);
    $('#ch-txt').placeholder = 'Algo a dizer sobre o arquivo? (opcional)';
  }

  /** arquivo escolhido no seletor */
  async function anexarArquivo(f) {
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) return aviso('Arquivo grande demais (até 20 MB)', true);
    const buf = new Uint8Array(await f.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    anexo = { nome: f.name, b64: btoa(bin), pdf: /\.pdf$/i.test(f.name) };
    mostrarAnexo();
    $('#ch-txt').focus();
  }

  /** arquivos soltos com a aba Chat aberta (caminhos do Windows, vindos do app.js) */
  async function soltar(caminhos) {
    try {
      const [nome, b64] = await invoke('arquivo_b64', { caminho: caminhos[0] });
      anexo = { nome, b64, pdf: /\.pdf$/i.test(nome) };
      mostrarAnexo();
      $('#ch-txt').focus();
    } catch (e) { aviso(String(e), true); }
  }

  function ajustarCaixa() {
    const t = $('#ch-txt');
    t.style.height = 'auto';
    t.style.height = `${Math.min(140, t.scrollHeight + 2)}px`;
    t.style.overflowY = t.scrollHeight > 140 ? 'auto' : 'hidden';
  }

  function atualizarModo(tem) {
    comIA = !!tem;
    $('#ch-txt').placeholder = comIA ? 'Pergunte ou peça algo (o Claude responde)' : 'Ex.: me lembra de beber água a cada 2 horas';
  }

  function mostrar() {
    render();
    setTimeout(() => $('#ch-txt')?.focus(), 60);
  }

  async function iniciar() {
    $('#ch-form').addEventListener('submit', (e) => { e.preventDefault(); enviar(); });
    const t = $('#ch-txt');
    t.addEventListener('input', ajustarCaixa);
    t.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') return;
      e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); }
    });
    // o seletor de arquivo do Windows tira o foco: segura o painel aberto enquanto ele está na tela
    $('#ch-anexar').onclick = () => { estado.segurar = true; $('#ch-arquivo').click(); setTimeout(() => (estado.segurar = false), 60_000); };
    $('#ch-arquivo').addEventListener('change', (e) => { estado.segurar = false; anexarArquivo(e.target.files[0]); e.target.value = ''; });
    $('#ch-arquivo').addEventListener('cancel', () => { estado.segurar = false; });
    if (NO_APP) {
      atualizarModo(await invoke('ia_chave', { chave: null }).catch(() => false));
      TAURI.event.listen('abrir-chat', async () => { if (estado.modo === 'bolha') await abrirPainel(); mostrarAba('chat'); });
    } else atualizarModo(false);
  }

  return { iniciar, mostrar, soltar, atualizarModo, lerDieta, lerPedido };
})();
