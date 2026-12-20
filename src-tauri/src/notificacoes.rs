// Hub Home: notificações dos sites (WhatsApp, Discord...). O WebView2 entrega cada notificação ao Hub em vez de
// mostrar a dele; a interface decide se avisa (sino do site, "silenciar todas") e o balão aparece ao lado da bolinha,
// acompanhando quando ela é movida. Com jogo ou apresentação em tela cheia, o balão espera (não rouba a tela).
use serde::Serialize;
use std::sync::atomic::{AtomicU32, Ordering};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize};

/// largura do balão (lógica) e altura atual informada pela página do balão (0 = escondido)
pub const BALAO_W: f64 = 340.0;
static BALAO_H: AtomicU32 = AtomicU32::new(0);
static PROXIMA: AtomicU32 = AtomicU32::new(1);

#[derive(Serialize, Clone)]
struct Aviso { id: u32, site: String, titulo: String, corpo: String, icone: String }

#[cfg(windows)]
thread_local! {
    // notificações em aberto, para avisar o site quando a pessoa clica (o WhatsApp abre a conversa certa)
    static ABERTAS: std::cell::RefCell<std::collections::BTreeMap<u32, webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Notification>> =
        const { std::cell::RefCell::new(std::collections::BTreeMap::new()) };
}

/// liga as notificações de uma aba de site: permissão já concedida para a origem e entrega ao Hub
pub fn ligar(app: &AppHandle, wv: &tauri::Webview, site: &str, origem: &str) {
    #[cfg(windows)]
    {
        let (app, site, origem) = (app.clone(), site.to_string(), origem.to_string());
        let _ = wv.with_webview(move |p| unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::*;
            use webview2_com::{NotificationCloseRequestedEventHandler, NotificationReceivedEventHandler, PermissionRequestedEventHandler, SetPermissionStateCompletedHandler};
            use windows_core::{Interface, HSTRING, PWSTR};
            let Ok(core) = p.controller().CoreWebView2() else { return };
            // o site já começa com a permissão (Notification.permission === "granted"), sem banner de "ativar"
            if let Ok(perfil) = core.cast::<ICoreWebView2_13>().and_then(|c| c.Profile()).and_then(|p| p.cast::<ICoreWebView2Profile4>()) {
                let _ = perfil.SetPermissionState(COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS, &HSTRING::from(origem.as_str()),
                    COREWEBVIEW2_PERMISSION_STATE_ALLOW, &SetPermissionStateCompletedHandler::create(Box::new(|_| Ok(()))));
            }
            let mut tok = 0i64;
            let _ = core.add_PermissionRequested(&PermissionRequestedEventHandler::create(Box::new(|_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut tipo = COREWEBVIEW2_PERMISSION_KIND::default();
                args.PermissionKind(&mut tipo)?;
                if tipo == COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS { args.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW)?; }
                Ok(())
            })), &mut tok);
            let Ok(c24) = core.cast::<ICoreWebView2_24>() else { return };
            let _ = c24.add_NotificationReceived(&NotificationReceivedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                args.SetHandled(true)?; // o Hub mostra; o WebView2 não abre a notificação dele
                let n = args.Notification()?;
                let ler = |f: &dyn Fn(*mut PWSTR) -> windows_core::Result<()>| {
                    let mut s = PWSTR::null();
                    if f(&mut s).is_ok() && !s.is_null() { webview2_com::take_pwstr(s) } else { String::new() }
                };
                let aviso = Aviso {
                    id: PROXIMA.fetch_add(1, Ordering::Relaxed),
                    site: site.clone(),
                    titulo: ler(&|s| n.Title(s)),
                    corpo: ler(&|s| n.Body(s)),
                    icone: ler(&|s| n.IconUri(s)),
                };
                let _ = n.ReportShown();
                // o site fechou a notificação (ex.: mensagem lida no celular): sai do balão também
                let (app2, id) = (app.clone(), aviso.id);
                let mut t = 0i64;
                let _ = n.add_CloseRequested(&NotificationCloseRequestedEventHandler::create(Box::new(move |_, _| {
                    let _ = app2.emit("notificacao-fechada", id);
                    ABERTAS.with(|m| m.borrow_mut().remove(&id));
                    Ok(())
                })), &mut t);
                ABERTAS.with(|m| {
                    let mut m = m.borrow_mut();
                    m.insert(aviso.id, n);
                    while m.len() > 60 { let primeira = *m.keys().next().unwrap(); m.remove(&primeira); }
                });
                let _ = app.emit("notificacao-site", aviso);
                Ok(())
            })), &mut tok);
        });
    }
    #[cfg(not(windows))]
    let _ = (app, wv, site, origem);
}

/// a pessoa clicou no aviso: o site recebe o clique (abre a conversa) — precisa rodar na thread principal
pub fn clicada(app: &AppHandle, id: u32) {
    #[cfg(windows)]
    let _ = app.run_on_main_thread(move || {
        if let Some(n) = ABERTAS.with(|m| m.borrow_mut().remove(&id)) { unsafe { let _ = n.ReportClicked(); } }
    });
    #[cfg(not(windows))]
    let _ = (app, id);
}

/// jogo ou apresentação em tela cheia, ou "não incomodar": o balão espera
pub fn ocupado() -> bool {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::UI::Shell::*;
        if let Ok(e) = SHQueryUserNotificationState() {
            return e == QUNS_BUSY || e == QUNS_RUNNING_D3D_FULL_SCREEN || e == QUNS_PRESENTATION_MODE;
        }
    }
    false
}

/// põe o balão ao lado da bolinha (ou do painel): do lado que tiver espaço, alinhado ao topo
pub fn posicionar(app: &AppHandle) {
    let h = BALAO_H.load(Ordering::Relaxed);
    if h == 0 { return; }
    let (Some(main), Some(b)) = (app.get_window("main"), app.get_webview_window("balao")) else { return };
    let (Ok(p), Ok(s), Ok(esc)) = (main.outer_position(), main.outer_size(), main.scale_factor()) else { return };
    let (bw, bh, folga) = ((BALAO_W * esc) as i32, (h as f64 * esc) as i32, (10.0 * esc) as i32);
    let (mx, my, mw, mh) = match main.current_monitor().ok().flatten() {
        Some(m) => { let a = m.work_area(); (a.position.x, a.position.y, a.size.width as i32, a.size.height as i32) }
        None => (0, 0, 1920, 1080),
    };
    let w = s.width as i32;
    let cabe_direita = p.x + w + folga + bw <= mx + mw;
    let esquerda = (p.x + w / 2 > mx + mw / 2 || !cabe_direita) && p.x - folga - bw >= mx;
    let x = if esquerda { p.x - folga - bw } else { p.x + w + folga };
    let y = p.y.min(my + mh - bh).max(my);
    let _ = b.set_size(PhysicalSize::new(bw as u32, bh as u32));
    let _ = b.set_position(PhysicalPosition::new(x, y));
}

/// depois do modo jogo: volta a mostrar o balão se ainda houver aviso nele
pub fn reaparecer(app: &AppHandle) {
    let h = BALAO_H.load(Ordering::Relaxed);
    if h > 0 { tamanho(app, h as f64); }
}

/// a página do balão informa a altura do conteúdo; 0 esconde
pub fn tamanho(app: &AppHandle, h: f64) {
    BALAO_H.store(h.max(0.0).round() as u32, Ordering::Relaxed);
    let Some(b) = app.get_webview_window("balao") else { return };
    if h > 0.0 && crate::jogo::jogando() { return; } // guarda a altura; aparece quando o jogo sair
    if h <= 0.0 {
        // mostrado pela API do Windows, escondido por ela também (o Tauri não sabe que está visível)
        #[cfg(windows)]
        if let Ok(hw) = b.hwnd() {
            use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_HIDE};
            unsafe { let _ = ShowWindow(windows::Win32::Foundation::HWND(hw.0 as *mut _), SW_HIDE); }
            return;
        }
        let _ = b.hide();
        return;
    }
    posicionar(app);
    // aparece sem roubar o foco de quem está digitando ou jogando
    #[cfg(windows)]
    if let Ok(hw) = b.hwnd() {
        use windows::Win32::UI::WindowsAndMessaging::*;
        let hw = windows::Win32::Foundation::HWND(hw.0 as *mut _);
        unsafe {
            let _ = ShowWindow(hw, SW_SHOWNOACTIVATE);
            let _ = SetWindowPos(hw, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        }
    }
    #[cfg(not(windows))]
    let _ = b.show();
}

/// cria o balão escondido no começo (a página já fica pronta para receber avisos)
pub fn criar_balao(app: &tauri::App) -> tauri::Result<()> {
    tauri::WebviewWindowBuilder::new(app, "balao", tauri::WebviewUrl::App("balao.html".into()))
        .title("Hub Home: avisos")
        .inner_size(BALAO_W, 120.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .build()?;
    Ok(())
}
