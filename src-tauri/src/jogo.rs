// Modo jogo: com um jogo (ou qualquer app em tela cheia) na frente, o Hub some e passa a gastar o mínimo.
// Esconde a bolinha e o balão sem roubar foco, congela a renderização das páginas, pede ao WebView2 que libere
// memória dos sites e baixa a prioridade do processo (EcoQoS). Quando o jogo sai da frente, tudo volta como estava.
// O modo também pode ser ligado à mão (tecla de atalho), e o "desempenho máximo" pode ser sempre, perguntado ou nunca.
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering::Relaxed};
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
/// a pessoa pode desligar a detecção automática em Configurações
static ATIVO: AtomicBool = AtomicBool::new(true);
/// modo jogo ligado pela tecla de atalho (vale mesmo sem detecção automática)
static MANUAL: AtomicBool = AtomicBool::new(false);
/// processo da janela que fez o modo entrar (o monitor de ping mede a conexão dele)
static PID_JOGO: AtomicU32 = AtomicU32::new(0);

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
            let agora = MANUAL.load(Relaxed) || (ATIVO.load(Relaxed) && detectar());
            let antes = JOGANDO.load(Relaxed);
            if agora { fora = 0; } else if antes { fora += 1; if fora < 3 { continue; } }
            if agora == antes { continue; }
            JOGANDO.store(agora, Relaxed);
            let liberado = LIBERADO.swap(false, Relaxed);
            let a = app.clone();
            let _ = app.run_on_main_thread(move || if agora { entrar(&a) } else if !liberado { sair(&a) } else { economizar(false) });
            // pré-jogo fora da thread da interface: energia e apps a fechar/reabrir
            let a = app.clone();
            std::thread::spawn(move || if agora { pre::preparar(&a) } else { pre::restaurar() });
            if agora { crate::rede::comecar(app.clone(), PID_JOGO.load(Relaxed)); } else { crate::rede::parar(); }
            let _ = app.emit("modo-jogo", agora);
        }
    });
}

/// tecla de atalho: liga ou desliga o modo jogo na hora; devolve o novo estado
pub fn alternar_manual() -> bool {
    let novo = !(MANUAL.load(Relaxed) || JOGANDO.load(Relaxed));
    MANUAL.store(novo, Relaxed);
    if novo { PID_JOGO.store(pid_em_foco(), Relaxed); }
    novo
}

/// tecla de atalho ou botão do aviso: liga/desliga o desempenho máximo (None = inverte); devolve o novo estado
pub fn desempenho(ligar: Option<bool>) -> bool {
    let ligar = ligar.unwrap_or(!pre::desempenho_ligado());
    pre::energia(ligar);
    pre::desempenho_ligado()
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
            // site que continua escondido depois do jogo segue dormindo (memória baixa, ver dormir_site no main.rs)
            let segue_dormindo = !sim && !reexibir && rotulo.starts_with("web-");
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
                    let nivel = if sim || segue_dormindo { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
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
        PID_JOGO.store(pid, Relaxed);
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

/// processo da janela em primeiro plano
fn pid_em_foco() -> u32 {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
        let mut pid = 0u32;
        GetWindowThreadProcessId(GetForegroundWindow(), Some(&mut pid));
        return pid;
    }
    #[allow(unreachable_code)]
    0
}

/// nome do executável (minúsculas) e PID de todos os processos; barato, sem abrir nenhum deles
pub fn processos_com_pid() -> Vec<(String, u32)> {
    let mut r = Vec::new();
    #[cfg(windows)]
    unsafe {
        use windows::Win32::System::Diagnostics::ToolHelp::*;
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return r };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut ok = Process32FirstW(snap, &mut e).is_ok();
        while ok {
            let n = e.szExeFile.iter().position(|c| *c == 0).unwrap_or(e.szExeFile.len());
            r.push((String::from_utf16_lossy(&e.szExeFile[..n]).to_lowercase(), e.th32ProcessID));
            ok = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = windows::Win32::Foundation::CloseHandle(snap);
    }
    r
}

/// nome amigável de um processo (arquivo sem .exe), para os avisos
pub fn nome_do_pid(pid: u32) -> Option<String> {
    #[cfg(windows)]
    {
        let exe = exe_do_pid(pid)?;
        let arq = exe.rsplit('\\').next().unwrap_or(&exe);
        return Some(arq.trim_end_matches(".exe").to_string());
    }
    #[allow(unreachable_code)]
    { let _ = pid; None }
}

#[cfg(windows)]
pub fn exe_do_pid(pid: u32) -> Option<String> {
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

// ---------- configuração vinda da interface ----------
#[derive(serde::Deserialize, Default, Clone)]
pub struct Config {
    /// detectar jogo automaticamente (com isto desligado, só a tecla de atalho liga o modo)
    pub ativo: bool,
    /// desempenho máximo ao jogar: "sempre", "perguntar" (aviso com botão) ou "nunca"
    pub desempenho: String,
    /// executáveis para fechar ao jogar
    pub fechar: Vec<String>,
    /// reabrir esses programas quando o jogo terminar
    pub reabrir: bool,
}

pub fn configurar(c: Config) {
    ATIVO.store(c.ativo, Relaxed);
    if let Ok(mut p) = pre::CONFIG.lock() { *p = c; }
}

/// programas com janela aberta agora (para a pessoa escolher o que fechar ao jogar)
#[cfg(windows)]
pub fn apps_abertos() -> Vec<(String, String)> {
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::*;
    let mut pids: Vec<u32> = Vec::new();
    unsafe extern "system" fn cada(h: HWND, l: LPARAM) -> windows::core::BOOL {
        let v = &mut *(l.0 as *mut Vec<u32>);
        if IsWindowVisible(h).as_bool() && GetWindowTextLengthW(h) > 0 && GetWindow(h, GW_OWNER).map(|o| o.0.is_null()).unwrap_or(true) {
            let mut pid = 0;
            GetWindowThreadProcessId(h, Some(&mut pid));
            if pid != 0 && !v.contains(&pid) { v.push(pid); }
        }
        true.into()
    }
    unsafe { let _ = EnumWindows(Some(cada), LPARAM(&mut pids as *mut _ as isize)); }
    let mut lista: Vec<(String, String)> = Vec::new();
    for pid in pids {
        if pid == std::process::id() { continue; }
        let Some(exe) = exe_do_pid(pid) else { continue };
        if exe.contains("\\windows\\") { continue; }
        let arq = exe.rsplit('\\').next().unwrap_or(&exe).to_string();
        if lista.iter().any(|(a, _)| *a == arq) || arq.starts_with("hub-home") || arq.starts_with("hub-casa") { continue; }
        lista.push((arq, exe));
    }
    // OneDrive fica só na bandeja, sem janela: entra na lista se estiver rodando
    if let Some(od) = pre::processos().into_iter().find(|(a, _)| a == "onedrive.exe") {
        if !lista.iter().any(|(a, _)| a == "onedrive.exe") { lista.push(od); }
    }
    lista.sort();
    lista
}
#[cfg(not(windows))]
pub fn apps_abertos() -> Vec<(String, String)> { Vec::new() }

mod pre {
    use super::*;

    pub static CONFIG: Mutex<Config> = Mutex::new(Config { ativo: true, desempenho: String::new(), fechar: Vec::new(), reabrir: true });
    /// plano de energia antes do jogo (para voltar) e se foi trocado o "modo de energia" (notebook)
    static PLANO: Mutex<Option<windows_guid::G>> = Mutex::new(None);
    static OVERLAY: Mutex<Option<windows_guid::G>> = Mutex::new(None);
    /// caminhos dos programas fechados para o jogo (para reabrir depois)
    static FECHADOS: Mutex<Vec<String>> = Mutex::new(Vec::new());

    pub fn preparar(app: &AppHandle) {
        let c = CONFIG.lock().map(|c| c.clone()).unwrap_or_default();
        match c.desempenho.as_str() {
            "sempre" => energia(true),
            // a interface mostra o aviso "que tal ligar o desempenho?" com botão e a tecla de atalho
            "perguntar" if !desempenho_ligado() => {
                let jogo = nome_do_pid(PID_JOGO.load(Relaxed)).unwrap_or_default();
                let _ = app.emit("jogo-sugestao", jogo);
            }
            _ => {}
        }
        if !c.fechar.is_empty() { fechar(&c.fechar); }
    }

    /// o plano "Alto desempenho" (ou o modo "Melhor desempenho") está ativo agora
    #[cfg(windows)]
    pub fn desempenho_ligado() -> bool {
        use windows::core::GUID;
        use windows::Win32::System::Power::PowerGetActiveScheme;
        const ALTO: GUID = GUID::from_u128(0x8c5e7fda_e8bf_4a96_9a85_a6e23a8c635c);
        const OV_MAX: GUID = GUID::from_u128(0xded574b5_45a0_4f42_8737_46345c09c238);
        unsafe {
            let mut p: *mut GUID = std::ptr::null_mut();
            if PowerGetActiveScheme(None, &mut p).is_ok() && !p.is_null() {
                let atual = *p;
                let _ = windows::Win32::Foundation::LocalFree(Some(windows::Win32::Foundation::HLOCAL(p as _)));
                if atual == ALTO { return true; }
            }
            overlay(None) == Some(OV_MAX)
        }
    }
    #[cfg(not(windows))]
    pub fn desempenho_ligado() -> bool { false }

    pub fn restaurar() {
        energia(false);
        let reabrir = CONFIG.lock().map(|c| c.reabrir).unwrap_or(true);
        let lista = FECHADOS.lock().map(|mut f| std::mem::take(&mut *f)).unwrap_or_default();
        if reabrir {
            for exe in lista {
                let mut cmd = std::process::Command::new(&exe);
                if exe.to_lowercase().ends_with("onedrive.exe") { cmd.arg("/background"); }
                let _ = cmd.spawn();
            }
        }
    }

    // GUID sem depender de mais features do crate windows
    mod windows_guid {
        #[derive(Clone, Copy, PartialEq)]
        pub struct G(pub windows::core::GUID);
        unsafe impl Send for G {}
    }
    use windows_guid::G;

    /// "Alto desempenho" se o PC tem esse plano; senão (notebook moderno), o modo de energia "Melhor desempenho"
    #[cfg(windows)]
    pub fn energia(ligar: bool) {
        use windows::core::GUID;
        use windows::Win32::System::Power::{PowerGetActiveScheme, PowerSetActiveScheme};
        const ALTO: GUID = GUID::from_u128(0x8c5e7fda_e8bf_4a96_9a85_a6e23a8c635c);
        const OV_MAX: GUID = GUID::from_u128(0xded574b5_45a0_4f42_8737_46345c09c238);
        unsafe {
            if ligar {
                let mut p: *mut GUID = std::ptr::null_mut();
                if PowerGetActiveScheme(None, &mut p).is_err() || p.is_null() { return; }
                let atual = *p;
                let _ = windows::Win32::Foundation::LocalFree(Some(windows::Win32::Foundation::HLOCAL(p as _)));
                if atual == ALTO { return; } // já está no máximo
                if overlay(None) == Some(OV_MAX) { return; }
                if PowerSetActiveScheme(None, Some(&ALTO)).is_ok() {
                    if let Ok(mut s) = PLANO.lock() { *s = Some(G(atual)); }
                } else if let Some(antes) = overlay(Some(OV_MAX)) {
                    if let Ok(mut s) = OVERLAY.lock() { *s = Some(G(antes)); }
                }
            } else {
                if let Some(G(antes)) = PLANO.lock().ok().and_then(|mut s| s.take()) { let _ = PowerSetActiveScheme(None, Some(&antes)); }
                if let Some(G(antes)) = OVERLAY.lock().ok().and_then(|mut s| s.take()) { overlay(Some(antes)); }
            }
        }
    }
    #[cfg(not(windows))]
    pub fn energia(_: bool) {}

    /// modo de energia do Windows 10/11 (o controle deslizante da bateria). API do powrprof sem cabeçalho público:
    /// lê o atual e, se pedido, troca; devolve o anterior
    #[cfg(windows)]
    unsafe fn overlay(novo: Option<windows::core::GUID>) -> Option<windows::core::GUID> {
        use windows::core::{s, w, GUID};
        use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
        type Get = unsafe extern "system" fn(*mut GUID) -> u32;
        type Set = unsafe extern "system" fn(*const GUID) -> u32;
        let h = LoadLibraryW(w!("powrprof.dll")).ok()?;
        let get: Get = std::mem::transmute(GetProcAddress(h, s!("PowerGetEffectiveOverlayScheme"))?);
        let set: Set = std::mem::transmute(GetProcAddress(h, s!("PowerSetActiveOverlayScheme"))?);
        let mut atual = GUID::zeroed();
        if get(&mut atual) != 0 { return None; }
        if let Some(n) = novo { if set(&n) != 0 { return None; } }
        Some(atual)
    }

    /// todos os processos (nome do arquivo em minúsculas, caminho)
    #[cfg(windows)]
    pub fn processos() -> Vec<(String, String)> {
        use windows::Win32::System::Diagnostics::ToolHelp::*;
        let mut r = Vec::new();
        unsafe {
            let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return r };
            let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
            let mut ok = Process32FirstW(snap, &mut e).is_ok();
            while ok {
                let n = e.szExeFile.iter().position(|c| *c == 0).unwrap_or(e.szExeFile.len());
                let nome = String::from_utf16_lossy(&e.szExeFile[..n]).to_lowercase();
                if let Some(exe) = exe_do_pid(e.th32ProcessID) { r.push((nome, exe)); }
                ok = Process32NextW(snap, &mut e).is_ok();
            }
            let _ = windows::Win32::Foundation::CloseHandle(snap);
        }
        r
    }

    /// fecha com educação (como clicar no X): o programa salva o que precisa. OneDrive pelo próprio /shutdown
    #[cfg(windows)]
    fn fechar(nomes: &[String]) {
        use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
        use windows::Win32::UI::WindowsAndMessaging::*;
        let alvo: Vec<String> = nomes.iter().map(|n| n.to_lowercase()).collect();
        let procs: Vec<(String, String)> = processos().into_iter().filter(|(n, _)| alvo.contains(n)).collect();
        let mut fechados = FECHADOS.lock().map(|f| f.clone()).unwrap_or_default();
        for (nome, exe) in &procs {
            if fechados.iter().any(|f| f.eq_ignore_ascii_case(exe)) { continue; }
            if nome == "onedrive.exe" {
                let _ = std::process::Command::new(exe).arg("/shutdown").spawn();
            }
            fechados.push(exe.clone());
        }
        // WM_CLOSE nas janelas de cada programa escolhido
        let pids: Vec<u32> = processos_com_pid().into_iter().filter(|(n, _)| alvo.contains(n) && n != "onedrive.exe").map(|(_, p)| p).collect();
        unsafe extern "system" fn cada(h: HWND, l: LPARAM) -> windows::core::BOOL {
            let pids = &*(l.0 as *const Vec<u32>);
            let mut pid = 0;
            GetWindowThreadProcessId(h, Some(&mut pid));
            if pids.contains(&pid) && IsWindowVisible(h).as_bool() { let _ = PostMessageW(Some(h), WM_CLOSE, WPARAM(0), LPARAM(0)); }
            true.into()
        }
        if !pids.is_empty() { unsafe { let _ = EnumWindows(Some(cada), LPARAM(&pids as *const _ as isize)); } }
        if let Ok(mut f) = FECHADOS.lock() { *f = fechados; }
    }
    #[cfg(not(windows))]
    fn fechar(_: &[String]) {}
    #[cfg(not(windows))]
    pub fn processos() -> Vec<(String, String)> { Vec::new() }
}
