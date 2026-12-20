//! Ping durante o jogo e sugestão de trocar a rota no ExitLag.
//!
//! Com o modo jogo ligado, descobre a que servidor o jogo está conectado (as conexões TCP do processo dele) e
//! mede a latência a cada 5 s: por ICMP e, se o servidor não responder a ping, pelo tempo de abrir uma conexão TCP
//! na mesma porta. Se a média do último minuto passar do limite, ou se mais de 10% das medidas falharem, avisa a
//! interface (`ping-alto`) uma vez a cada 10 minutos. Quem usa ExitLag recebe o botão para abrir o programa e trocar
//! a rota (o ExitLag não tem API pública, então a troca em si é feita nele).
//!
//! Jogos que só usam UDP não expõem o servidor ao Windows; para eles vale o "servidor de referência" opcional
//! (por exemplo, o IP do servidor da região do jogo), configurado pela pessoa.

use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream};
use std::sync::atomic::{AtomicU32, Ordering::Relaxed};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

/// cada partida tem um número; parar() troca o número e a thread da partida anterior sai
static PARTIDA: AtomicU32 = AtomicU32::new(0);
static CONFIG: Mutex<Config> = Mutex::new(Config { ativo: false, limite: 90, alvo: String::new() });

#[derive(serde::Deserialize, Clone)]
pub struct Config {
    /// medir o ping durante o jogo
    pub ativo: bool,
    /// média em milissegundos a partir da qual o Hub avisa
    pub limite: u32,
    /// servidor de referência (IP ou nome) para jogos que só usam UDP; vazio = só o servidor descoberto
    pub alvo: String,
}

pub fn configurar(c: Config) {
    if let Ok(mut g) = CONFIG.lock() { *g = c; }
}

/// o que vai para a interface no aviso
#[derive(serde::Serialize, Clone)]
struct Aviso {
    jogo: String,
    /// média do último minuto, em ms (None se nada respondeu)
    media: Option<u32>,
    /// porcentagem de medidas sem resposta
    perda: u32,
    /// servidor medido
    servidor: String,
    exitlag: ExitLag,
}

/// estado do ExitLag no PC
#[derive(serde::Serialize, Clone, Default)]
pub struct ExitLag {
    pub instalado: bool,
    pub aberto: bool,
}

pub fn comecar(app: AppHandle, pid: u32) {
    let cfg = match CONFIG.lock() { Ok(c) => c.clone(), Err(_) => return };
    if !cfg.ativo { return; }
    let partida = PARTIDA.fetch_add(1, Relaxed) + 1;
    std::thread::spawn(move || vigiar(app, pid, cfg, partida));
}

pub fn parar() {
    PARTIDA.fetch_add(1, Relaxed);
}

fn vigiar(app: AppHandle, pid: u32, cfg: Config, partida: u32) {
    let jogo = crate::jogo::nome_do_pid(pid).unwrap_or_else(|| "jogo".into());
    let mut amostras: Vec<Option<u32>> = Vec::new();
    let mut ultimo_aviso: Option<Instant> = None;
    let mut icmp_falhas = 0u8;
    // o jogo pode levar alguns segundos para conectar ao servidor da partida
    std::thread::sleep(Duration::from_secs(10));
    while PARTIDA.load(Relaxed) == partida {
        let Some(servidor) = servidor_do_jogo(pid).or_else(|| resolver(&cfg.alvo)) else {
            std::thread::sleep(Duration::from_secs(15));
            continue;
        };
        // ICMP primeiro; servidor que ignora ping passa a ser medido pelo aperto de mão TCP
        let ms = if icmp_falhas < 3 { icmp(servidor.ip()) } else { None };
        let ms = match ms {
            Some(v) => { icmp_falhas = 0; Some(v) }
            None => { icmp_falhas = icmp_falhas.saturating_add(1); tcp(servidor) }
        };
        amostras.push(ms);
        if amostras.len() > 12 { amostras.remove(0); }
        if amostras.len() >= 6 && ultimo_aviso.map_or(true, |t| t.elapsed() > Duration::from_secs(600)) {
            let ok: Vec<u32> = amostras.iter().flatten().copied().collect();
            let perda = ((amostras.len() - ok.len()) * 100 / amostras.len()) as u32;
            let media = (!ok.is_empty()).then(|| ok.iter().sum::<u32>() / ok.len() as u32);
            if media.map_or(true, |m| m >= cfg.limite) || perda >= 10 {
                ultimo_aviso = Some(Instant::now());
                let _ = app.emit("ping-alto", Aviso { jogo: jogo.clone(), media, perda, servidor: servidor.ip().to_string(), exitlag: exitlag() });
            }
        }
        std::thread::sleep(Duration::from_secs(5));
    }
}

fn resolver(alvo: &str) -> Option<SocketAddr> {
    use std::net::ToSocketAddrs;
    let alvo = alvo.trim();
    if alvo.is_empty() { return None; }
    let com_porta = if alvo.contains(':') { alvo.to_string() } else { format!("{alvo}:443") };
    com_porta.to_socket_addrs().ok()?.find(|a| a.is_ipv4())
}

/// endereço público com que o processo do jogo tem conexão TCP aberta (o servidor da partida ou do jogo)
#[cfg(windows)]
fn servidor_do_jogo(pid: u32) -> Option<SocketAddr> {
    use windows::Win32::NetworkManagement::IpHelper::*;
    use windows::Win32::Networking::WinSock::AF_INET;
    unsafe {
        let mut tam = 0u32;
        let _ = GetExtendedTcpTable(None, &mut tam, false, AF_INET.0 as u32, TCP_TABLE_OWNER_PID_CONNECTIONS, 0);
        if tam == 0 { return None; }
        let mut buf = vec![0u8; tam as usize];
        if GetExtendedTcpTable(Some(buf.as_mut_ptr() as _), &mut tam, false, AF_INET.0 as u32, TCP_TABLE_OWNER_PID_CONNECTIONS, 0) != 0 { return None; }
        let tabela = &*(buf.as_ptr() as *const MIB_TCPTABLE_OWNER_PID);
        let linhas = std::slice::from_raw_parts(tabela.table.as_ptr(), tabela.dwNumEntries as usize);
        linhas.iter()
            .filter(|l| l.dwOwningPid == pid && l.dwState == MIB_TCP_STATE_ESTAB.0 as u32)
            .map(|l| SocketAddr::new(IpAddr::V4(Ipv4Addr::from(u32::from_be(l.dwRemoteAddr))), u16::from_be(l.dwRemotePort as u16)))
            .find(|a| match a.ip() { IpAddr::V4(ip) => !(ip.is_private() || ip.is_loopback() || ip.is_link_local() || ip.is_unspecified()), _ => false })
    }
}
#[cfg(not(windows))]
fn servidor_do_jogo(_: u32) -> Option<SocketAddr> { None }

/// eco ICMP (o "ping" de sempre), sem precisar de administrador
#[cfg(windows)]
fn icmp(ip: IpAddr) -> Option<u32> {
    use windows::Win32::NetworkManagement::IpHelper::*;
    let IpAddr::V4(v4) = ip else { return None };
    unsafe {
        let h = IcmpCreateFile().ok()?;
        let dados = [0x48u8; 32];
        let mut resposta = vec![0u8; std::mem::size_of::<ICMP_ECHO_REPLY>() + dados.len() + 8];
        let n = IcmpSendEcho(h, u32::from(v4).to_be(), dados.as_ptr() as _, dados.len() as u16, None, resposta.as_mut_ptr() as _, resposta.len() as u32, 1000);
        let _ = IcmpCloseHandle(h);
        if n == 0 { return None; }
        let r = &*(resposta.as_ptr() as *const ICMP_ECHO_REPLY);
        (r.Status == 0).then_some(r.RoundTripTime)
    }
}
#[cfg(not(windows))]
fn icmp(_: IpAddr) -> Option<u32> { None }

/// tempo para abrir uma conexão TCP na porta do jogo (aproxima o ping quando o ICMP é bloqueado)
fn tcp(servidor: SocketAddr) -> Option<u32> {
    let t = Instant::now();
    TcpStream::connect_timeout(&servidor, Duration::from_millis(1500)).ok()?;
    Some(t.elapsed().as_millis() as u32)
}

// =====================================================================================================
// ExitLag
// =====================================================================================================

/// onde o instalador do ExitLag costuma pôr o programa
fn caminho_exitlag() -> Option<std::path::PathBuf> {
    let base = [std::env::var("ProgramFiles").ok(), std::env::var("ProgramFiles(x86)").ok(), std::env::var("LOCALAPPDATA").ok().map(|l| format!("{l}\\Programs"))];
    base.into_iter().flatten().map(|b| std::path::Path::new(&b).join("ExitLag").join("ExitLag.exe")).find(|p| p.exists())
}

pub fn exitlag() -> ExitLag {
    let aberto = crate::jogo::processos_com_pid().iter().any(|(n, _)| n == "exitlag.exe");
    ExitLag { instalado: aberto || caminho_exitlag().is_some(), aberto }
}

/// traz a janela do ExitLag para a frente (ou abre o programa), para a pessoa trocar a rota
pub fn abrir_exitlag() -> Result<(), String> {
    #[cfg(windows)]
    if let Some((_, pid)) = crate::jogo::processos_com_pid().into_iter().find(|(n, _)| n == "exitlag.exe") {
        use windows::Win32::Foundation::{HWND, LPARAM};
        use windows::Win32::UI::WindowsAndMessaging::*;
        unsafe extern "system" fn cada(h: HWND, l: LPARAM) -> windows::core::BOOL {
            let pid = l.0 as u32;
            let mut dono = 0u32;
            GetWindowThreadProcessId(h, Some(&mut dono));
            if dono == pid && GetWindowTextLengthW(h) > 0 && GetWindow(h, GW_OWNER).map(|o| o.0.is_null()).unwrap_or(true) {
                let _ = ShowWindow(h, SW_RESTORE);
                let _ = SetForegroundWindow(h);
                return false.into();
            }
            true.into()
        }
        unsafe { let _ = EnumWindows(Some(cada), LPARAM(pid as isize)); }
        return Ok(());
    }
    let exe = caminho_exitlag().ok_or("o ExitLag não foi encontrado neste PC")?;
    std::process::Command::new(exe).spawn().map(|_| ()).map_err(|e| e.to_string())
}
