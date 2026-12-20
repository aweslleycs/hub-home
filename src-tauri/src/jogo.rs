// Modo jogo: com um jogo (ou qualquer app em tela cheia) na frente, o Hub some e passa a gastar o mínimo.
// Esconde a bolinha e o balão sem roubar foco, congela a renderização das páginas, pede ao WebView2 que libere
// memória dos sites e baixa a prioridade do processo (EcoQoS). Quando o jogo sai da frente, tudo volta como estava.
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

static JOGANDO: AtomicBool = AtomicBool::new(false);
/// a pessoa abriu o Hub pela bandeja no meio do jogo: fica visível até o jogo sair da frente
static LIBERADO: AtomicBool = AtomicBool::new(false);
/// a bolinha/painel estava na tela quando o jogo entrou (só nesse caso ela volta)
static ESCONDEU: AtomicBool = AtomicBool::new(false);
/// executáveis da categoria Jogos (vêm da interface)
static CONHECIDOS: Mutex<Vec<String>> = Mutex::new(Vec::new());
/// páginas que estavam visíveis antes de congelar
static VISIVEIS: Mutex<Vec<String>> = Mutex::new(Vec::new());

pub fn jogando() -> bool { JOGANDO.load(Relaxed) && !LIBERADO.load(Relaxed) }

pub fn conhecidos(lista: Vec<String>) {
    let lista = lista.into_iter().map(|s| s.to_lowercase()).filter(|s| s.ends_with(".exe")).collect();
    if let Ok(mut c) = CONHECIDOS.lock() { *c = lista; }
}

/// confere a cada 2 s (duas chamadas baratas ao Windows); para sair espera 3 leituras seguidas,
/// assim tela de carregamento que pisca fora da tela cheia não faz a bolinha aparecer e sumir
pub fn vigiar(app: AppHandle) {
    std::thread::spawn(move || {
        let mut fora = 0u8;
        loop {
            std::thread::sleep(Duration::from_secs(2));
            let agora = detectar();
            let antes = JOGANDO.load(Relaxed);
            if agora { fora = 0; } else if antes { fora += 1; if fora < 3 { continue; } }
            if agora == antes { continue; }
            JOGANDO.store(agora, Relaxed);
            let liberado = LIBERADO.swap(false, Relaxed);
            let a = app.clone();
            let _ = app.run_on_main_thread(move || if agora { entrar(&a) } else if !liberado { sair(&a) } else { economizar(false) });
            let _ = app.emit("modo-jogo", agora);
        }
    });
}

/// a pessoa pediu o Hub (bandeja): mostra mesmo com o jogo aberto
pub fn liberar(app: &AppHandle) {
    if !JOGANDO.load(Relaxed) || LIBERADO.swap(true, Relaxed) { return; }
    sair(app);
    let _ = app.emit("modo-jogo", false);
}

fn entrar(app: &AppHandle) {
    economizar(true);
    if let Some(w) = app.get_window("main") {
        ESCONDEU.store(trocar(&w, false), Relaxed);
    }
    if let Some(b) = app.get_window("balao") { trocar(&b, false); }
    congelar(app, true);
}

fn sair(app: &AppHandle) {
    economizar(false);
    congelar(app, false);
    if ESCONDEU.swap(false, Relaxed) {
        if let Some(w) = app.get_window("main") { trocar(&w, true); }
    }
    crate::notificacoes::reaparecer(app);
}

/// esconde/mostra direto pelo Windows, sem ativar a janela (o jogo continua com o foco);
/// devolve se ela estava visível
fn trocar(w: &tauri::Window, mostrar: bool) -> bool {
    #[cfg(windows)]
    if let Ok(h) = w.hwnd() {
        use windows::Win32::UI::WindowsAndMessaging::*;
        let h = windows::Win32::Foundation::HWND(h.0 as *mut _);
        unsafe {
            let estava = IsWindowVisible(h).as_bool();
            if mostrar {
                let _ = ShowWindow(h, SW_SHOWNOACTIVATE);
                let _ = SetWindowPos(h, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            } else if estava {
                let _ = ShowWindow(h, SW_HIDE);
            }
            return estava;
        }
    }
    let _ = (w, mostrar);
    false
}

/// páginas sem desenhar nada e sites com o mínimo de memória (continuam conectados: o WhatsApp
/// ainda recebe, e o aviso espera o jogo terminar)
fn congelar(app: &AppHandle, sim: bool) {
    #[cfg(windows)]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::*;
        use windows_core::Interface;
        let voltar: Vec<String> = if sim { Vec::new() } else { VISIVEIS.lock().map(|mut v| std::mem::take(&mut *v)).unwrap_or_default() };
        for (rotulo, wv) in app.webviews() {
            let reexibir = voltar.contains(&rotulo);
            let _ = wv.with_webview(move |p| unsafe {
                let c = p.controller();
                if sim {
                    let mut vis = windows_core::BOOL(0);
                    if c.IsVisible(&mut vis).is_ok() && vis.as_bool() {
                        if let Ok(mut v) = VISIVEIS.lock() { v.push(rotulo.clone()); }
                        let _ = c.SetIsVisible(false);
                    }
                } else if reexibir {
                    let _ = c.SetIsVisible(true);
                }
                if let Ok(c19) = c.CoreWebView2().and_then(|w| w.cast::<ICoreWebView2_19>()) {
                    let nivel = if sim { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
                    let _ = c19.SetMemoryUsageTargetLevel(nivel);
                }
            });
        }
    }
    #[cfg(not(windows))]
    let _ = (app, sim);
}

/// EcoQoS + prioridade abaixo do normal: o Windows dá a CPU para o jogo primeiro
fn economizar(sim: bool) {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::System::Threading::*;
        let p = GetCurrentProcess();
        let estado = PROCESS_POWER_THROTTLING_STATE {
            Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
            ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
            StateMask: if sim { PROCESS_POWER_THROTTLING_EXECUTION_SPEED } else { 0 },
        };
        let _ = SetProcessInformation(p, ProcessPowerThrottling, &estado as *const _ as *const _, std::mem::size_of::<PROCESS_POWER_THROTTLING_STATE>() as u32);
        let _ = SetPriorityClass(p, if sim { BELOW_NORMAL_PRIORITY_CLASS } else { NORMAL_PRIORITY_CLASS });
    }
    #[cfg(not(windows))]
    let _ = sim;
}

#[cfg(windows)]
fn detectar() -> bool {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::Graphics::Gdi::*;
    use windows::Win32::UI::WindowsAndMessaging::*;
    // jogo em tela cheia exclusiva, app em tela cheia, apresentação ou "não incomodar" do Windows
    if crate::notificacoes::ocupado() { return true; }
    unsafe {
        let h = GetForegroundWindow();
        if h.0.is_null() { return false; }
        let mut pid = 0u32;
        GetWindowThreadProcessId(h, Some(&mut pid));
        if pid == 0 || pid == std::process::id() { return false; }
        let mut cls = [0u16; 64];
        let n = GetClassNameW(h, &mut cls).max(0) as usize;
        if matches!(String::from_utf16_lossy(&cls[..n]).as_str(), "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd") { return false; }
        // tela cheia sem borda: janela sem barra de título cobrindo o monitor inteiro (maximizada não conta)
        let estilo = GetWindowLongW(h, GWL_STYLE) as u32;
        let mut r = RECT::default();
        if !IsZoomed(h).as_bool() && estilo & WS_CAPTION.0 != WS_CAPTION.0 && GetWindowRect(h, &mut r).is_ok() {
            let m = MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST);
            let mut mi = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
            if GetMonitorInfoW(m, &mut mi).as_bool() {
                let t = mi.rcMonitor;
                if r.left <= t.left && r.top <= t.top && r.right >= t.right && r.bottom >= t.bottom { return true; }
            }
        }
        // jogo em janela: pelo executável
        exe_do_pid(pid).map(|e| eh_jogo(&e)).unwrap_or(false)
    }
}

#[cfg(not(windows))]
fn detectar() -> bool { false }

#[cfg(windows)]
fn exe_do_pid(pid: u32) -> Option<String> {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::*;
    unsafe {
        let proc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut n = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(proc, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut n).is_ok();
        let _ = CloseHandle(proc);
        ok.then(|| String::from_utf16_lossy(&buf[..n as usize]).to_lowercase())
    }
}

/// está na categoria Jogos, ou mora na pasta de jogos de uma loja (launchers e clientes ficam de fora)
fn eh_jogo(exe: &str) -> bool {
    if CONHECIDOS.lock().map(|c| c.iter().any(|j| j == exe)).unwrap_or(false) { return true; }
    let nome = exe.rsplit('\\').next().unwrap_or(exe);
    if ["launcher", "client", "crash", "setup", "install", "update", "helper", "steam.exe"].iter().any(|x| nome.contains(x)) { return false; }
    ["\\steamapps\\common\\", "\\epic games\\", "\\riot games\\", "\\xboxgames\\", "\\gog galaxy\\games\\", "\\ubisoft game launcher\\games\\", "\\ea games\\"]
        .iter()
        .any(|p| exe.contains(p))
}
