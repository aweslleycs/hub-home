// Hub Home: casca Tauri. Bolinha na tela (janela "main"), bandeja, início com o Windows, instância única.
// A interface (webview "ui") ocupa a janela inteira; WhatsApp e Instagram são webviews filhas da mesma janela,
// mostradas por cima da área de conteúdo quando a aba delas está aberta. Elas não têm acesso a nenhum comando.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod assistente;
mod downloads;
mod extras;
#[cfg(windows)]
mod area;
#[cfg(windows)]
mod gravar;
mod jogo;
mod notificacoes;
mod pc;
mod rede;
mod sensores;
mod sistema;
mod teclas;

use std::fs;
use std::path::PathBuf;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::WebviewBuilder,
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, WindowEvent,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_opener::OpenerExt;

const BOLHA: f64 = 80.0;

fn pasta(app: &AppHandle) -> PathBuf {
    let p = app.path().app_data_dir().unwrap_or_else(|_| std::env::temp_dir().join("hub-casa"));
    let _ = fs::create_dir_all(&p);
    p
}

fn mostrar(app: &AppHandle) {
    jogo::liberar(app);
    if let Some(w) = app.get_window("main") {
        let _ = w.show();
        let _ = w.set_focus();
    }
    let _ = app.emit_to("ui", "abrir-painel", ());
}

// ---------- dados (categorias e atalhos) ----------
#[tauri::command]
fn dados_ler(app: AppHandle) -> Option<String> {
    fs::read_to_string(pasta(&app).join("atalhos.json")).ok()
}

#[tauri::command]
fn dados_gravar(app: AppHandle, json: String) -> Result<(), String> {
    let p = pasta(&app);
    let tmp = p.join("atalhos.json.tmp");
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    fs::rename(&tmp, p.join("atalhos.json")).map_err(|e| e.to_string())
}

// ---------- abrir programa, jogo ou site ----------
#[tauri::command]
fn abrir(app: AppHandle, alvo: String) -> Result<(), String> {
    let caminho = std::path::Path::new(&alvo);
    if alvo.starts_with("shell:") {
        // programa instalado (Menu Iniciar / Microsoft Store): o Explorer abre pelo AppID
        std::process::Command::new("explorer").arg(&alvo).spawn().map(|_| ()).map_err(|e| e.to_string())
    } else if alvo.contains("://") && !caminho.exists() {
        app.opener().open_url(&alvo, None::<&str>).map_err(|e| e.to_string())
    } else if caminho.exists() {
        app.opener().open_path(&alvo, None::<&str>).map_err(|e| e.to_string())
    } else {
        Err("o arquivo não existe mais".into())
    }
}

// ---------- gravação de tela (ver gravar.rs) ----------
/// grava a tela ou a janela escolhida na lista (sem alvo: a janela da frente). Se já estiver gravando, para.
#[cfg(windows)]
#[tauri::command]
fn gravar_alternar(app: AppHandle, alvo: Option<gravar::Alvo>) {
    gravar::alternar(app, alvo);
}

/// telas e janelas que dá para gravar
#[cfg(windows)]
#[tauri::command]
async fn gravar_opcoes() -> Vec<gravar::Opcao> {
    gravar::opcoes()
}

#[tauri::command]
fn gravar_config(som: bool, fps: u32) {
    #[cfg(windows)]
    gravar::configurar(gravar::Opcoes { som, fps });
    #[cfg(not(windows))]
    let _ = (som, fps);
}

#[tauri::command]
fn gravar_estado() -> bool {
    #[cfg(windows)]
    return gravar::gravando();
    #[allow(unreachable_code)]
    false
}

// ---------- histórico da área de transferência (ver area.rs) ----------
#[tauri::command]
fn area_config(ativo: bool) {
    #[cfg(windows)]
    area::ligar(ativo);
    #[cfg(not(windows))]
    let _ = ativo;
}

/// põe um item do histórico de volta na área de transferência; `colar` manda Ctrl + V no programa de antes
#[tauri::command]
fn area_copiar(texto: Option<String>, arquivo: Option<String>, colar: bool) -> Result<(), String> {
    #[cfg(windows)]
    return area::copiar(texto, arquivo, colar);
    #[allow(unreachable_code)]
    { let _ = (texto, arquivo, colar); Err("só no Windows".into()) }
}

#[tauri::command]
fn area_apagar(arquivo: String) {
    #[cfg(windows)]
    area::apagar(&arquivo);
    #[cfg(not(windows))]
    let _ = arquivo;
}

/// abre o Explorer com o arquivo selecionado
#[tauri::command]
fn mostrar_na_pasta(caminho: String) -> Result<(), String> {
    if !std::path::Path::new(&caminho).exists() { return Err("o arquivo não existe mais".into()); }
    std::process::Command::new("explorer").arg(format!("/select,{caminho}")).spawn().map(|_| ()).map_err(|e| e.to_string())
}

// ---------- Windows: área de trabalho, Steam, ícones ----------
#[tauri::command]
async fn area_de_trabalho() -> Vec<sistema::ItemMesa> {
    sistema::area_de_trabalho()
}

#[tauri::command]
async fn instalados() -> Vec<sistema::ItemMesa> {
    sistema::instalados()
}

#[tauri::command]
async fn descrever(caminhos: Vec<String>) -> Vec<sistema::ItemMesa> {
    sistema::descrever(&caminhos)
}

/// capas da Steam são copiadas para a pasta do app (a interface só lê de lá, e sobrevivem a limpar o cache da Steam)
#[tauri::command]
async fn steam_jogos(app: AppHandle) -> Vec<sistema::Jogo> {
    let capas = pasta(&app).join("capas");
    sistema::steam_jogos().into_iter().map(|mut j| {
        j.capa = j.capa.and_then(|c| sistema::copiar_capa(&c, &capas).ok());
        j
    }).collect()
}

#[tauri::command]
async fn steam_capa(app: AppHandle, appid: String) -> Option<String> {
    sistema::steam_capa(&appid).and_then(|c| sistema::copiar_capa(&c, &pasta(&app).join("capas")).ok())
}

#[tauri::command]
async fn copiar_capa(app: AppHandle, origem: String) -> Result<String, String> {
    sistema::copiar_capa(&origem, &pasta(&app).join("capas"))
}

#[tauri::command]
async fn icone(app: AppHandle, caminho: String) -> Option<String> {
    sistema::icone(&caminho, &pasta(&app).join("icones"))
}

#[tauri::command]
async fn guardar(app: AppHandle, caminho: String) -> Result<String, String> {
    sistema::guardar(&caminho, &pasta(&app).join("guardados"))
}

#[tauri::command]
async fn guardar_admin(app: AppHandle, caminhos: Vec<String>) -> Vec<Option<String>> {
    sistema::guardar_admin(&caminhos, &pasta(&app).join("guardados"))
}

#[tauri::command]
async fn devolver(caminho: String) -> Result<String, String> {
    sistema::devolver(&caminho)
}

#[tauri::command]
fn pasta_guardados(app: AppHandle) -> String {
    pasta(&app).join("guardados").to_string_lossy().to_string()
}

// ---------- abas com site (WhatsApp, Instagram, Discord...) ----------
fn conferir_site(nome: &str, url: &str) -> Result<(), String> {
    if !url.starts_with("https://") { return Err("o endereço precisa começar com https://".into()); }
    if !nome.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') { return Err("nome de aba inválido".into()); }
    Ok(())
}

/// cria a aba de site (escondida ou não): login em janela própria, links externos no navegador e notificações ligadas
fn criar_site(app: &AppHandle, nome: &str, url: &str, pos: LogicalPosition<f64>, tam: LogicalSize<f64>) -> Result<tauri::Webview, String> {
    let janela = app.get_window("main").ok_or("janela principal fechada")?;
    let endereco: tauri::Url = url.parse().map_err(|_| "endereço inválido")?;
    let origem = endereco.origin().ascii_serialization();
    let fora = app.clone();
    let wb = WebviewBuilder::new(format!("web-{nome}"), WebviewUrl::External(endereco))
        // janela de login (Google, Apple, Microsoft...) abre dentro do app, para o site receber a resposta;
        // qualquer outro link que abriria outra janela (target=_blank) vai para o navegador padrão
        .on_new_window(move |destino, recursos| {
            if eh_login(&destino) {
                static N: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
                let n = N.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                let jan = tauri::WebviewWindowBuilder::new(&fora, format!("login-{n}"), WebviewUrl::External("about:blank".parse().unwrap()))
                    .window_features(recursos)
                    .title("Entrar")
                    .inner_size(520.0, 700.0)
                    .center()
                    .always_on_top(true)
                    .build();
                if let Ok(window) = jan { return tauri::webview::NewWindowResponse::Create { window }; }
            }
            let _ = fora.opener().open_url(destino.as_str(), None::<&str>);
            tauri::webview::NewWindowResponse::Deny
        });
    let wv = janela.add_child(wb, pos, tam).map_err(|e| e.to_string())?;
    notificacoes::ligar(app, &wv, nome, &origem);
    Ok(wv)
}

// async: criar webview num comando síncrono trava no Windows
#[tauri::command]
async fn web_mostrar(app: AppHandle, nome: String, url: String, x: f64, y: f64, w: f64, h: f64) -> Result<(), String> {
    conferir_site(&nome, &url)?;
    let rotulo = format!("web-{nome}");
    for (r, wv) in app.webviews() {
        if r.starts_with("web-") && r != rotulo { let _ = wv.hide(); dormir_site(&wv, true); }
    }
    let (pos, tam) = (LogicalPosition::new(x, y), LogicalSize::new(w, h));
    if let Some(wv) = app.get_webview(&rotulo) {
        wv.set_position(pos).map_err(|e| e.to_string())?;
        wv.set_size(tam).map_err(|e| e.to_string())?;
        wv.show().map_err(|e| e.to_string())?;
        dormir_site(&wv, false);
        let _ = wv.set_focus();
        return Ok(());
    }
    criar_site(&app, &nome, &url, pos, tam)?;
    Ok(())
}

/// abre o site escondido, em segundo plano, para ele poder mandar notificações sem a aba ter sido aberta
#[tauri::command]
async fn web_preparar(app: AppHandle, nome: String, url: String) -> Result<(), String> {
    conferir_site(&nome, &url)?;
    if app.get_webview(&format!("web-{nome}")).is_some() { return Ok(()); }
    let wv = criar_site(&app, &nome, &url, LogicalPosition::new(6.0, 52.0), LogicalSize::new(1000.0, 700.0))?;
    dormir_site(&wv, true);
    wv.hide().map_err(|e| e.to_string())
}

// ---------- notificações e balão ----------
/// mostra um aviso no balão; false se há jogo/apresentação em tela cheia (a interface tenta de novo depois)
/// monitor do PC: uma leitura de recursos e temperaturas
#[tauri::command]
async fn pc_leitura() -> pc::Leitura {
    tauri::async_runtime::spawn_blocking(pc::ler).await.unwrap_or_default()
}

/// modo jogo: ligado ou não, e o pré-jogo (desempenho, apps a fechar e reabrir)
#[tauri::command]
fn modo_jogo_config(config: jogo::Config) {
    jogo::configurar(config);
}

/// programas abertos agora, para escolher o que fechar ao jogar
#[tauri::command]
async fn apps_abertos() -> Vec<(String, String)> {
    tauri::async_runtime::spawn_blocking(jogo::apps_abertos).await.unwrap_or_default()
}

/// teclas de atalho globais: mapa ação → combinação; devolve os erros por ação
#[tauri::command]
fn teclas_definir(app: AppHandle, mapa: std::collections::HashMap<String, String>) -> std::collections::HashMap<String, String> {
    teclas::definir(&app, mapa)
}

/// solta as teclas enquanto a pessoa grava uma combinação nova
#[tauri::command]
fn teclas_pausar(app: AppHandle) {
    teclas::pausar(&app);
}

/// modo jogo ligado/desligado à mão; devolve o novo estado
#[tauri::command]
fn jogo_alternar() -> bool {
    jogo::alternar_manual()
}

/// desempenho máximo (None = inverte); devolve o novo estado
#[tauri::command]
async fn desempenho_alternar(ligar: Option<bool>) -> bool {
    tauri::async_runtime::spawn_blocking(move || jogo::desempenho(ligar)).await.unwrap_or(false)
}

/// posição do mouse na tela (pixels físicos), para o rosto da bolinha olhar para ele
#[tauri::command]
fn cursor_pos() -> (i32, i32) {
    #[cfg(windows)]
    unsafe {
        let mut p = windows::Win32::Foundation::POINT::default();
        let _ = windows::Win32::UI::WindowsAndMessaging::GetCursorPos(&mut p);
        return (p.x, p.y);
    }
    #[allow(unreachable_code)]
    (0, 0)
}

// ---------- temperatura da CPU (driver PawnIO) ----------
#[tauri::command]
async fn sensores_estado() -> sensores::Estado {
    tauri::async_runtime::spawn_blocking(sensores::estado).await.expect("estado dos sensores")
}

/// pede a permissão de administrador e instala o driver e a tarefa do leitor
#[tauri::command]
async fn sensores_instalar() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(sensores::instalar).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn sensores_remover() {
    let _ = tauri::async_runtime::spawn_blocking(sensores::remover).await;
}

// ---------- ping no jogo e ExitLag ----------
#[tauri::command]
fn rede_config(config: rede::Config) {
    rede::configurar(config);
}

#[tauri::command]
async fn exitlag_estado() -> rede::ExitLag {
    tauri::async_runtime::spawn_blocking(rede::exitlag).await.unwrap_or_default()
}

#[tauri::command]
fn exitlag_abrir() -> Result<(), String> {
    rede::abrir_exitlag()
}

// ---------- organizador de downloads ----------
#[tauri::command]
fn downloads_config(config: downloads::Config) {
    downloads::configurar(config);
}

#[tauri::command]
async fn downloads_organizar() -> Vec<downloads::Movido> {
    tauri::async_runtime::spawn_blocking(downloads::organizar).await.unwrap_or_default()
}

#[tauri::command]
async fn downloads_desfazer(lista: Vec<downloads::Movido>) -> usize {
    tauri::async_runtime::spawn_blocking(move || downloads::desfazer(lista)).await.unwrap_or(0)
}

#[tauri::command]
fn downloads_pasta() -> String {
    downloads::pasta().to_string_lossy().into()
}

// ---------- assistente do chat ----------
/// grava, apaga ("") ou consulta (null) a chave do Claude; devolve se há chave
#[tauri::command]
fn ia_chave(chave: Option<String>) -> Result<bool, String> {
    assistente::chave(chave)
}

#[tauri::command]
async fn ia_conversar(historico: Vec<assistente::Fala>, contexto: String, pdf: Option<String>) -> Result<assistente::Resposta, String> {
    assistente::conversar(historico, contexto, pdf).await
}

/// arquivo arrastado para o chat (PDF ou texto): nome e conteúdo em base64
#[tauri::command]
async fn arquivo_b64(caminho: String) -> Result<(String, String), String> {
    tauri::async_runtime::spawn_blocking(move || assistente::arquivo_b64(&caminho)).await.map_err(|e| e.to_string())?
}

/// texto de um PDF (base64), para o assistente local
#[tauri::command]
async fn pdf_texto(pdf: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || assistente::pdf_texto(&pdf)).await.map_err(|e| e.to_string())?
}

/// atualização: procura uma versão nova na release do GitHub
#[tauri::command]
async fn atualizacao_verificar(app: AppHandle) -> Result<Option<serde_json::Value>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let u = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| {
        let m = e.to_string();
        if m.contains("release JSON") { "ainda não há versão publicada com atualização automática".to_string() }
        else if m.to_lowercase().contains("network") || m.to_lowercase().contains("dns") || m.to_lowercase().contains("connect") { "sem conexão com o GitHub agora".to_string() }
        else { m }
    })?;
    Ok(u.map(|u| serde_json::json!({ "versao": u.version, "atual": u.current_version, "notas": u.body })))
}

/// baixa, confere a assinatura e instala; o instalador fecha e reabre o app
#[tauri::command]
async fn atualizacao_instalar(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_updater::UpdaterExt;
    let u = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?
        .ok_or("o Hub já está na versão mais nova")?;
    u.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
    app.restart();
}

/// executáveis da categoria Jogos: com um deles na frente, o Hub entra no modo jogo mesmo em janela
#[tauri::command]
fn jogos_conhecidos(lista: Vec<String>) {
    jogo::conhecidos(lista);
}

#[tauri::command]
fn modo_jogo() -> bool {
    jogo::jogando()
}

#[tauri::command]
fn balao_mostrar(app: AppHandle, aviso: serde_json::Value) -> bool {
    // avisos do próprio jogo (sugestão de desempenho, ping alto) aparecem por cima, sem tirar o foco
    let durante_jogo = aviso.get("durante_jogo").and_then(|v| v.as_bool()).unwrap_or(false);
    if !durante_jogo && (notificacoes::ocupado() || jogo::jogando()) { return false; }
    let _ = app.emit_to("balao", "balao-novo", aviso);
    true
}

#[tauri::command]
fn balao_tamanho(app: AppHandle, h: f64) {
    notificacoes::tamanho(&app, h);
}

#[tauri::command]
fn notificacao_clicada(app: AppHandle, id: u32) {
    notificacoes::clicada(&app, id);
}

#[tauri::command]
async fn navegadores() -> Vec<sistema::ItemMesa> {
    sistema::navegadores()
}

/// claro/escuro dos sites: a preferência fica no perfil do WebView2, que todas as abas compartilham
/// (o tema da janela não chega aos webviews quando muda pelo app, só quando o Windows muda)
#[tauri::command]
fn tema_sites(app: AppHandle, modo: String) {
    #[cfg(windows)]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::*;
        use windows_core::Interface;
        let esquema = match modo.as_str() {
            "dark" => COREWEBVIEW2_PREFERRED_COLOR_SCHEME_DARK,
            "light" => COREWEBVIEW2_PREFERRED_COLOR_SCHEME_LIGHT,
            _ => COREWEBVIEW2_PREFERRED_COLOR_SCHEME_AUTO,
        };
        for (_, wv) in app.webviews() {
            let _ = wv.with_webview(move |p| unsafe {
                let perfil = p.controller().CoreWebView2().and_then(|c| c.cast::<ICoreWebView2_13>()).and_then(|c| c.Profile());
                if let Ok(perfil) = perfil { let _ = perfil.SetPreferredColorScheme(esquema); }
            });
        }
    }
    #[cfg(not(windows))]
    let _ = (app, modo);
}

/// quais protocolos (discord, spotify, whatsapp...) têm app instalado que os atende
#[tauri::command]
fn protocolos(lista: Vec<String>) -> Vec<String> {
    #[cfg(windows)]
    {
        use winreg::{enums::HKEY_CLASSES_ROOT, RegKey};
        let raiz = RegKey::predef(HKEY_CLASSES_ROOT);
        lista.into_iter()
            .filter(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'))
            .filter(|p| raiz.open_subkey(p).map(|k| k.get_raw_value("URL Protocol").is_ok()).unwrap_or(false))
            .collect()
    }
    #[cfg(not(windows))]
    { let _ = lista; vec![] }
}

/// endereços de login que precisam abrir como janela do próprio site (OAuth em popup)
fn eh_login(u: &tauri::Url) -> bool {
    let host = u.host_str().unwrap_or("");
    const HOSTS: [&str; 8] = ["accounts.google.com", "appleid.apple.com", "login.microsoftonline.com", "login.live.com",
        "auth.openai.com", "auth0.openai.com", "www.facebook.com", "discord.com"];
    HOSTS.contains(&host) && (host != "discord.com" || u.path().starts_with("/oauth2"))
        || (host == "github.com" && u.path().starts_with("/login"))
        || u.path().contains("oauth") || u.path().contains("/auth/")
}

/// fecha a aba de site de vez (ao remover um site da lista)
#[tauri::command]
fn web_fechar(app: AppHandle, nome: String) {
    if let Some(wv) = app.get_webview(&format!("web-{nome}")) { let _ = wv.close(); }
}

// ---------- Início: mídia, mais usados, integrações ----------
#[tauri::command]
async fn midia_info(com_capa: bool) -> Option<extras::Midia> {
    extras::midia_info(com_capa)
}

#[tauri::command]
async fn midia_acao(acao: String) -> bool {
    extras::midia_acao(acao)
}

#[tauri::command]
fn mais_usados(estado: tauri::State<std::sync::Arc<extras::EstadoUso>>) -> Vec<extras::Programa> {
    estado.mais_usados(60)
}

#[tauri::command]
async fn integracao_segredo(id: String, segredos: Option<serde_json::Map<String, serde_json::Value>>) -> Result<bool, String> {
    extras::integracao_segredo(&id, segredos)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn integracao_enviar(id: String, tipo: String, publico: serde_json::Value, evento: String, titulo: String, texto: String, quando: String) -> Result<(), String> {
    extras::integracao_enviar(&id, &tipo, &publico, &evento, &titulo, &texto, &quando)
}

#[tauri::command]
fn web_esconder(app: AppHandle) {
    for (r, wv) in app.webviews() {
        if r.starts_with("web-") { let _ = wv.hide(); dormir_site(&wv, true); }
    }
}

/// site escondido vira "aba em segundo plano" de verdade: invisível para o WebView2 (para de desenhar, e os timers da
/// página desaceleram como numa aba de fundo do navegador; mensagens e notificações continuam chegando) e com o nível
/// de memória baixo. Sem isso, a página escondida achava que estava na tela e redesenhava o tempo todo.
fn dormir_site(wv: &tauri::Webview, dormir: bool) {
    #[cfg(windows)]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::*;
        use windows_core::Interface;
        let _ = wv.with_webview(move |p| unsafe {
            let c = p.controller();
            let _ = c.SetIsVisible(!dormir);
            if let Ok(c19) = c.CoreWebView2().and_then(|w| w.cast::<ICoreWebView2_19>()) {
                let _ = c19.SetMemoryUsageTargetLevel(if dormir { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL });
            }
        });
    }
    #[cfg(not(windows))]
    let _ = (wv, dormir);
}

#[tauri::command]
fn web_recarregar(app: AppHandle, nome: String) {
    if let Some(wv) = app.get_webview(&format!("web-{nome}")) {
        let _ = wv.eval("location.reload()");
    }
}

fn criar_janela(app: &tauri::App) -> tauri::Result<()> {
    let janela = tauri::window::WindowBuilder::new(app, "main")
        .title("Hub Home")
        .inner_size(BOLHA, BOLHA)
        // sem isto o Windows impõe largura mínima de ~136 px e a bolinha fica com sobra invisível dos lados
        .min_inner_size(BOLHA, BOLHA)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .build()?;
    // o Windows cria com no mínimo ~136 px de largura; depois de criada aceita 80
    janela.set_size(LogicalSize::new(BOLHA, BOLHA))?;
    // a interface acompanha o tamanho exato da janela (ver on_window_event); auto_resize manteria a proporção inicial
    let ui = WebviewBuilder::new("ui", WebviewUrl::App("index.html".into())).transparent(true);
    janela.add_child(ui, LogicalPosition::new(0.0, 0.0), LogicalSize::new(BOLHA, BOLHA))?;
    // posição inicial: borda direita, 40% da altura (o Hub do trabalho fica em 60%); a UI depois lembra onde você deixou
    if let Some(m) = janela.current_monitor().ok().flatten().or_else(|| janela.primary_monitor().ok().flatten()) {
        let f = m.scale_factor();
        let (p, s) = (m.position(), m.size());
        let x = p.x + s.width as i32 - ((BOLHA + 8.0) * f) as i32;
        let y = p.y + (s.height as f64 * 0.4) as i32;
        let _ = janela.set_position(tauri::PhysicalPosition::new(x, y));
    }
    Ok(())
}

fn main() {
    // papéis sem janela, usados pela temperatura da CPU (rodam como administrador; ver sensores.rs)
    if std::env::args().any(|a| a == "--sensores") { return sensores::papel_leitor(); }
    if std::env::args().any(|a| a == "--instalar-sensores") { std::process::exit(sensores::papel_instalar()); }
    if std::env::args().any(|a| a == "--sensores-precisa") { std::process::exit(sensores::papel_precisa()); }
    if std::env::args().any(|a| a == "--remover-sensores") { std::process::exit(sensores::papel_remover()); }
    if std::env::args().any(|a| a == "--sensores-instalado") { std::process::exit(sensores::papel_instalado()); }
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| mostrar(app)))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, atalho, ev| teclas::ao_apertar(app, atalho, ev.state()))
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            dados_ler, dados_gravar, abrir, area_de_trabalho, instalados, descrever, copiar_capa, steam_jogos, steam_capa, icone, guardar, guardar_admin, devolver,
            pasta_guardados, web_mostrar, web_esconder, web_recarregar, web_fechar, midia_info, midia_acao,
            mais_usados, integracao_segredo, integracao_enviar, tema_sites, protocolos,
            web_preparar, balao_mostrar, balao_tamanho, notificacao_clicada, navegadores, jogos_conhecidos, modo_jogo,
            pc_leitura, modo_jogo_config, apps_abertos, atualizacao_verificar, atualizacao_instalar,
            teclas_definir, teclas_pausar, jogo_alternar, desempenho_alternar, cursor_pos,
            sensores_estado, sensores_instalar, sensores_remover, rede_config, exitlag_estado, exitlag_abrir,
            downloads_config, downloads_organizar, downloads_desfazer, downloads_pasta, ia_chave, ia_conversar, pdf_texto, arquivo_b64,
            gravar_alternar, gravar_opcoes, gravar_config, gravar_estado, mostrar_na_pasta, area_config, area_copiar, area_apagar
        ])
        .setup(|app| {
            let abrir_m = MenuItem::with_id(app, "abrir", "Abrir o Hub Home", true, None::<&str>)?;
            let separador = PredefinedMenuItem::separator(app)?;
            let sair = MenuItem::with_id(app, "sair", "Fechar o Hub Home", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&abrir_m, &separador, &sair])?;
            TrayIconBuilder::with_id("principal")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Hub Home")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "abrir" => mostrar(app),
                    "sair" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, e| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                        mostrar(tray.app_handle());
                    }
                })
                .build(app)?;
            if !cfg!(debug_assertions) { let _ = app.autolaunch().enable(); }
            criar_janela(app)?;
            notificacoes::criar_balao(app)?;
            jogo::vigiar(app.handle().clone());
            #[cfg(windows)]
            area::iniciar(app.handle().clone());
            downloads::vigiar(app.handle().clone());
            // tempo de uso dos programas: só neste PC, para montar os "mais usados" do Início
            let uso = std::sync::Arc::new(extras::EstadoUso::abrir(&pasta(app.handle())));
            app.manage(uso.clone());
            std::thread::spawn(move || {
                let mut voltas = 0u32;
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(15));
                    if let Some(exe) = extras::em_foco() { uso.somar(&exe, 15.0); }
                    voltas += 1;
                    if voltas % 20 == 0 { uso.salvar(); }
                }
            });
            Ok(())
        })
        .on_window_event(|w, e| {
            if w.label() != "main" { return; }
            match e {
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    let _ = w.hide();
                }
                WindowEvent::Resized(tam) => {
                    if let Some(ui) = w.app_handle().get_webview("ui") {
                        let _ = ui.set_position(tauri::PhysicalPosition::new(0, 0));
                        let _ = ui.set_size(*tam);
                    }
                    notificacoes::posicionar(w.app_handle());
                }
                // o balão de avisos acompanha a bolinha quando ela é arrastada
                WindowEvent::Moved(_) => notificacoes::posicionar(w.app_handle()),
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Hub Home");
}
