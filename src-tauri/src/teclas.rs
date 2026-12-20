//! Teclas de atalho globais (funcionam com o Hub recolhido ou em segundo plano).
//!
//! A interface manda o mapa ação → combinação (ex.: `"paleta": "Alt+Space"`), gravado pela pessoa em
//! Configurações. Cada combinação é registrada no Windows; quando apertada, [`ao_apertar`] faz a parte nativa
//! (trazer a janela, ligar o modo jogo...) e avisa a interface.
//!
//! Ações: `paleta`, `hub` (abrir/recolher), `chat`, `jogo` (modo jogo na hora), `desempenho` (energia no máximo),
//! `gravar` (grava a janela da frente; de novo, para) e `copiados` (histórico da área de transferência).

use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

/// id da combinação registrada → ação
static MAPA: Mutex<Vec<(u32, String)>> = Mutex::new(Vec::new());

/// registra o mapa inteiro (troca o anterior); devolve só os erros, por ação, em português
pub fn definir(app: &AppHandle, mapa: HashMap<String, String>) -> HashMap<String, String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let mut registrados = Vec::new();
    let mut erros = HashMap::new();
    for (acao, tecla) in mapa {
        if tecla.trim().is_empty() { continue; }
        let atalho = match tecla.parse::<Shortcut>() {
            Ok(a) => a,
            Err(_) => { erros.insert(acao, "combinação inválida".into()); continue; }
        };
        if registrados.iter().any(|(id, _)| *id == atalho.id()) {
            erros.insert(acao, "a mesma combinação já está em outra ação".into());
            continue;
        }
        match gs.register(atalho) {
            Ok(()) => registrados.push((atalho.id(), acao)),
            Err(_) => { erros.insert(acao, "já é usada por outro programa".into()); }
        }
    }
    if let Ok(mut m) = MAPA.lock() { *m = registrados; }
    erros
}

/// solta todas as teclas (enquanto a pessoa grava uma combinação nova, para a antiga não disparar)
pub fn pausar(app: &AppHandle) {
    let _ = app.global_shortcut().unregister_all();
    if let Ok(mut m) = MAPA.lock() { m.clear(); }
}

/// chamado pelo plugin a cada tecla registrada
pub fn ao_apertar(app: &AppHandle, atalho: &Shortcut, estado: ShortcutState) {
    if estado != ShortcutState::Pressed { return; }
    let Some(acao) = MAPA.lock().ok().and_then(|m| m.iter().find(|(id, _)| *id == atalho.id()).map(|(_, a)| a.clone())) else { return };
    match acao.as_str() {
        "paleta" | "hub" | "chat" => {
            crate::jogo::liberar(app);
            trazer(app);
            let evento = match acao.as_str() { "paleta" => "paleta", "chat" => "abrir-chat", _ => "alternar-painel" };
            let _ = app.emit_to("ui", evento, ());
        }
        // estas duas funcionam no meio do jogo, sem trazer o Hub: a resposta vem num aviso discreto
        "jogo" => { let on = crate::jogo::alternar_manual(); let _ = app.emit_to("ui", "tecla-jogo", on); }
        "desempenho" => {
            let a = app.clone();
            std::thread::spawn(move || { let on = crate::jogo::desempenho(None); let _ = a.emit_to("ui", "tecla-desempenho", on); });
        }
        // grava a janela da frente (o jogo) sem trazer o Hub; de novo, para
        "gravar" => {
            #[cfg(windows)]
            crate::gravar::alternar(app.clone(), None);
        }
        "copiados" => {
            crate::jogo::liberar(app);
            trazer(app);
            let _ = app.emit_to("ui", "abrir-copiados", ());
        }
        _ => {}
    }
}

/// mostra a janela e põe o teclado no webview da interface
fn trazer(app: &AppHandle) {
    if let Some(w) = app.get_window("main") { let _ = w.show(); let _ = w.set_focus(); }
    // o foco vai para a janela; sem isto o teclado não chega à página
    if let Some(v) = app.get_webview("ui") { let _ = v.set_focus(); }
}
