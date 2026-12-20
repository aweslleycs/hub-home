//! Assistente do chat do Hub.
//!
//! Dois níveis:
//! - **local** (sempre disponível, sem internet): a interface entende pedidos simples ("me lembra de beber água a
//!   cada 2 horas") e lê o texto de PDFs com [`pdf_texto`] para montar a rotina de uma dieta;
//! - **Claude** (opcional, com a chave de API da própria pessoa guardada no Cofre de Credenciais do Windows): conversa
//!   livre e leitura do PDF inteiro, inclusive PDF escaneado. A resposta vem em JSON validado ([`Resposta`]): o
//!   texto para a pessoa e as ações propostas (lembretes, rotinas, compromissos), que a interface só cria depois
//!   que a pessoa confirma.
//!
//! A chave nunca passa pela interface: ela é gravada e lida só aqui.

use anthropic::types::beta::messages::{
    BetaContentBlockParam, BetaEffortLevel, BetaFallbacksParam, BetaMessageParam, BetaOutputConfig,
    BetaRequestDocumentBlock, MessageCreateParams,
};
use base64::Engine;

/// mesmo cofre das integrações (o nome antigo fica para não perder o que já foi salvo)
const COFRE: &str = "HubCasa";
const ENTRADA: &str = "ia-claude";
const MODELO: &str = "claude-opus-5-5";

/// instruções fixas (sem data nem nada que mude a cada pedido, para o cache do prompt funcionar)
const SISTEMA: &str = "Você é o assistente do Hub Home, um app de bandeja do Windows. Fale em português do Brasil, \
curto e direto, como alguém que ajuda no dia a dia.

Você organiza o tempo da pessoa propondo ações, que ela confirma antes de valerem:
- \"lembrete\": aviso único. Use \"data\" (AAAA-MM-DD) e \"hora\" (HH:MM).
- \"rotina\": aviso que se repete. Use \"hora\" e \"dias\" (0 = domingo ... 6 = sábado; lista vazia = todos os dias), \
ou \"intervalo_min\" para repetir ao longo do dia (das 8h às 22h).
- \"compromisso\": entra na agenda. Use \"data\" e, se houver, \"hora\".
Em \"texto\", um título curto (\"Café da manhã\", \"Tomar remédio\"). Em \"detalhes\", o que a pessoa precisa saber na hora \
do aviso (para refeições, os alimentos e as quantidades, resumidos em uma linha).

Plano de dieta (PDF ou texto): crie uma rotina diária por refeição, na ordem do dia. Use os horários do plano; se o plano não \
tiver horário, use os usuais (café 07:00, lanche da manhã 10:00, almoço 12:30, lanche da tarde 16:00, jantar 19:30, ceia 22:00) \
e diga na resposta que dá para ajustar. Não invente alimentos. Se houver opções (\"ou\"), mantenha as opções.

Sem pedido de organização, responda normalmente e deixe \"acoes\" vazia. Não repita na resposta a lista de ações: a tela já \
mostra cada uma com o botão de confirmar.";

/// uma fala da conversa (vinda da interface)
#[derive(serde::Deserialize)]
pub struct Fala {
    /// "eu" (a pessoa) ou "hub" (o assistente)
    pub papel: String,
    pub texto: String,
}

/// resposta estruturada do assistente
#[derive(serde::Serialize, serde::Deserialize, schemars::JsonSchema)]
pub struct Resposta {
    /// o que mostrar no chat
    pub resposta: String,
    /// ações propostas (vazia quando não há o que organizar)
    pub acoes: Vec<Acao>,
}

#[derive(serde::Serialize, serde::Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Tipo {
    Lembrete,
    Rotina,
    Compromisso,
}

#[derive(serde::Serialize, serde::Deserialize, schemars::JsonSchema)]
pub struct Acao {
    pub tipo: Tipo,
    pub texto: String,
    pub detalhes: Option<String>,
    /// HH:MM
    pub hora: Option<String>,
    /// AAAA-MM-DD
    pub data: Option<String>,
    /// dias da semana da rotina (0 = domingo); vazia = todos
    pub dias: Vec<u8>,
    /// rotina que se repete a cada N minutos durante o dia
    pub intervalo_min: Option<u32>,
}

fn cofre() -> Result<keyring::Entry, String> {
    keyring::Entry::new(COFRE, ENTRADA).map_err(|e| e.to_string())
}

/// grava (Some), apaga (Some vazio) ou só consulta (None) a chave; devolve se há chave guardada
pub fn chave(nova: Option<String>) -> Result<bool, String> {
    let e = cofre()?;
    match nova.as_deref().map(str::trim) {
        Some("") => { let _ = e.delete_credential(); Ok(false) }
        Some(k) => {
            if !k.starts_with("sk-ant-") { return Err("a chave da API da Anthropic começa com sk-ant-".into()); }
            e.set_password(k).map_err(|e| e.to_string())?;
            Ok(true)
        }
        None => Ok(e.get_password().is_ok()),
    }
}

/// manda a conversa (e o PDF, se houver) para o Claude e devolve a resposta validada
pub async fn conversar(historico: Vec<Fala>, contexto: String, pdf_b64: Option<String>) -> Result<Resposta, String> {
    let chave = cofre()?.get_password().map_err(|_| "sem chave do Claude: adicione em Configurações → Assistente".to_string())?;
    let cliente = anthropic::Client::new(chave).map_err(|e| e.to_string())?;

    // as últimas 20 falas bastam para o contexto do dia a dia
    let inicio = historico.len().saturating_sub(20);
    let falas: Vec<&Fala> = historico[inicio..].iter().filter(|f| !f.texto.trim().is_empty())
        // a API exige que a conversa comece pela pessoa
        .skip_while(|f| f.papel == "hub")
        .collect();
    let mut mensagens: Vec<BetaMessageParam> = falas.iter()
        .map(|f| if f.papel == "hub" { BetaMessageParam::assistant(f.texto.as_str()) } else { BetaMessageParam::user(f.texto.as_str()) })
        .collect();

    // data, hora e rotinas atuais vão no fim (mudam a cada pedido)
    let mut ultimo: Vec<BetaContentBlockParam> = Vec::new();
    let tem_pdf = pdf_b64.is_some();
    if let Some(b64) = pdf_b64 {
        let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(|e| e.to_string())?;
        ultimo.push(BetaRequestDocumentBlock::from_pdf_bytes(bytes).into());
    }
    ultimo.push(BetaContentBlockParam::text(format!("[contexto do Hub, não é fala da pessoa]\n{contexto}")));
    mensagens.push(BetaMessageParam::user(ultimo));

    // PDF pede mais cuidado na leitura; conversa comum vai bem com esforço baixo
    let esforco = if tem_pdf { BetaEffortLevel::Medium } else { BetaEffortLevel::Low };
    let params = MessageCreateParams::new(MODELO, mensagens, 16000)
        .system(SISTEMA)
        .output_config(BetaOutputConfig::new().effort(esforco))
        // se o modelo recusar por engano, a própria API tenta no modelo indicado para o caso
        .add_beta("server-side-fallback-2026-07-01")
        .fallbacks(BetaFallbacksParam::Default);

    let r = cliente.beta().messages().parse::<Resposta>(params).await.map_err(erro_amigavel)?;
    r.parsed_output.map_err(|e| format!("o Claude não conseguiu responder agora ({e})"))
}

fn erro_amigavel(e: anthropic::CallError) -> String {
    use anthropic::{ApiErrorKind, CallError};
    match e {
        CallError::Api(a) if a.kind() == ApiErrorKind::Authentication => "a chave do Claude foi recusada; confira em Configurações → Assistente".into(),
        CallError::Api(a) if a.kind() == ApiErrorKind::RateLimit => "limite de uso do Claude atingido; tente daqui a pouco".into(),
        CallError::Api(a) => format!("o Claude respondeu com erro: {a}"),
        CallError::Timeout(_) => "o Claude demorou demais para responder".into(),
        outro => format!("sem conexão com o Claude ({outro})"),
    }
}

/// texto de um PDF com camada de texto (PDF escaneado volta vazio: aí só o Claude consegue ler)
pub fn pdf_texto(b64: &str) -> Result<String, String> {
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(|e| e.to_string())?;
    // a biblioteca entra em pânico em alguns PDFs malformados: isola para não derrubar o app
    std::panic::catch_unwind(|| pdf_extract::extract_text_from_mem(&bytes))
        .map_err(|_| "não consegui ler este PDF".to_string())?
        .map_err(|e| format!("não consegui ler este PDF ({e})"))
}

/// arquivo solto no chat: só PDF ou texto, até 20 MB; devolve (nome, conteúdo em base64)
pub fn arquivo_b64(caminho: &str) -> Result<(String, String), String> {
    let p = std::path::Path::new(caminho);
    let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    if !matches!(ext.as_str(), "pdf" | "txt" | "md") { return Err("o chat lê PDF ou texto (.txt)".into()); }
    let tam = std::fs::metadata(p).map_err(|e| e.to_string())?.len();
    if tam > 20 * 1024 * 1024 { return Err("arquivo grande demais (até 20 MB)".into()); }
    let bytes = std::fs::read(p).map_err(|e| e.to_string())?;
    let nome = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    Ok((nome, base64::engine::general_purpose::STANDARD.encode(bytes)))
}
