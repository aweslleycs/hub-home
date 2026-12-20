//! Temperatura da CPU pelo driver PawnIO (o mesmo que o LibreHardwareMonitor usa desde a 0.9.5).
//!
//! O driver só atende processos de administrador, então o Hub trabalha em três papéis:
//! - **instalação** (`hub-home.exe --instalar-sensores`, com a permissão de administrador pedida uma vez):
//!   instala o PawnIO, copia o leitor para `C:\Program Files\Hub Home Sensores` e cria a tarefa agendada
//!   `Hub Home\Sensores`, que roda esse leitor com privilégio máximo;
//! - **leitor** (`hub-home-sensores.exe --sensores`, iniciado por essa tarefa sem pedir permissão de novo): lê a
//!   temperatura a cada 2 s e grava na mesma pasta; sai sozinho quando o Hub fecha;
//! - **app normal**: dispara a tarefa quando precisa e lê o arquivo ([`temperatura`]).
//!
//! A tarefa é consultada, disparada e apagada pela API do Agendador de Tarefas (COM), sem abrir o `schtasks.exe`:
//! fica mais leve e não parece, para o antivírus, um programa mexendo em tarefas a cada minuto.
//!
//! Segurança: tudo o que roda como administrador fica em Program Files, onde só administrador escreve. Se a tarefa
//! apontasse para o Hub em `%LOCALAPPDATA%` (pasta do usuário), qualquer programa comum poderia trocar o executável e
//! ganhar administrador sem UAC. Pelo mesmo motivo o instalador do driver é baixado na pasta protegida, não na TEMP.
//!
//! AMD (Zen, família 17h em diante) é lida no registrador SMN `THM_TCON_CUR_TMP`; Intel, pelos MSRs
//! `IA32_PACKAGE_THERM_STATUS` e `MSR_TEMPERATURE_TARGET` (TjMax). Os módulos do PawnIO (LGPL-2.1, de
//! github.com/namazso/PawnIO.Modules) vão embutidos; o instalador do driver é baixado do repositório oficial.

use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// pasta e nome da tarefa agendada que roda o leitor com privilégio de administrador
const PASTA: &str = r"\Hub Home";
const TAREFA: &str = "Sensores";
/// instalador oficial do driver
const URL_PAWNIO: &str = "https://github.com/namazso/PawnIO.Setup/releases/latest/download/PawnIO_setup.exe";
/// leitura mais velha que isto é descartada (o leitor grava a cada 2 s)
const VALIDADE: Duration = Duration::from_secs(8);

/// pasta protegida do leitor (só administrador escreve; o usuário lê)
fn pasta_leitor() -> PathBuf {
    let base = std::env::var_os("ProgramW6432").or_else(|| std::env::var_os("ProgramFiles")).map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Program Files"));
    base.join("Hub Home Sensores")
}

/// o leitor copiado para a pasta protegida (é o próprio Hub, que entra direto no papel de leitor)
const EXE_LEITOR: &str = "hub-home-sensores.exe";

/// arquivo que o leitor (administrador) escreve e o app lê
fn arquivo() -> PathBuf {
    pasta_leitor().join("leitura.json")
}

/// existindo este arquivo, o leitor sai (só administrador consegue criá-lo na pasta protegida)
fn sinal_parar() -> PathBuf {
    pasta_leitor().join("parar")
}

#[derive(serde::Serialize, serde::Deserialize, Default)]
struct Gravado {
    /// °C, já com o deslocamento de cada modelo aplicado
    cpu: Option<f32>,
    /// segundos desde 1970, para saber se a leitura ainda vale
    t: u64,
}

fn agora() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

// =====================================================================================================
// app normal
// =====================================================================================================

/// estado mostrado em Configurações → Temperatura
#[derive(serde::Serialize)]
pub struct Estado {
    /// o driver PawnIO está instalado
    pub driver: bool,
    /// a tarefa agendada do leitor existe
    pub tarefa: bool,
    /// há leitura recente (o leitor está rodando)
    pub lendo: bool,
    /// fabricante e modelo da CPU, para a tela explicar o que será lido
    pub cpu: String,
    /// a CPU é de um tipo que o leitor sabe ler
    pub suportada: bool,
}

pub fn estado() -> Estado {
    let id = cpu::identificar();
    Estado { driver: driver_instalado(), tarefa: tarefa_existe(), lendo: leitura().is_some(), suportada: id.suportada(), cpu: id.nome }
}

/// se a tarefa existe, guardado em memória: (existe, quando conferiu). Instalar e remover zeram o cache.
static TAREFA_CACHE: std::sync::Mutex<Option<(bool, u64)>> = std::sync::Mutex::new(None);

/// a tarefa existe? Confere no Agendador no máximo a cada 10 minutos
fn tarefa_existe_cache() -> bool {
    let Ok(mut c) = TAREFA_CACHE.lock() else { return false };
    if let Some((existe, quando)) = *c {
        if agora().saturating_sub(quando) < 600 { return existe; }
    }
    let existe = tarefa_existe();
    *c = Some((existe, agora()));
    existe
}

/// temperatura da CPU lida pelo leitor; se ela está velha e a tarefa existe, dá a partida no leitor
/// (no máximo uma vez por minuto) e devolve None até a primeira leitura chegar
pub fn temperatura() -> Option<f32> {
    if let Some(t) = leitura() { return Some(t); }
    use std::sync::Mutex;
    static ULTIMA: Mutex<u64> = Mutex::new(0);
    if let Ok(mut u) = ULTIMA.lock() {
        if agora().saturating_sub(*u) >= 60 && tarefa_existe_cache() {
            *u = agora();
            iniciar_leitor();
        }
    }
    None
}

fn leitura() -> Option<f32> {
    let g: Gravado = serde_json::from_slice(&std::fs::read(arquivo()).ok()?).ok()?;
    (agora().saturating_sub(g.t) <= VALIDADE.as_secs()).then_some(g.cpu).flatten()
}

/// roda a tarefa agendada (sem pedir permissão: ela foi criada com privilégio máximo na instalação)
pub fn iniciar_leitor() {
    let _ = agendador::rodar();
}

fn tarefa_existe() -> bool {
    agendador::existe()
}

fn driver_instalado() -> bool {
    #[cfg(windows)]
    {
        use winreg::{enums::*, RegKey};
        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        return hklm
            .open_subkey_with_flags(r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PawnIO", KEY_READ | KEY_WOW64_64KEY)
            .is_ok();
    }
    #[cfg(not(windows))]
    false
}

/// pede permissão de administrador (uma janela do Windows) e roda a instalação; espera terminar.
/// Devolve Ok se o driver e a tarefa ficaram prontos.
pub fn instalar() -> Result<(), String> {
    let r = elevar("--instalar-sensores").and_then(|codigo| match codigo {
        0 => Ok(()),
        2 => Err("não consegui baixar o driver (sem internet?)".into()),
        3 => Err("o instalador do driver não terminou".into()),
        5 => Err("este processador não tem leitura de temperatura conhecida".into()),
        _ => Err("não consegui criar a tarefa do leitor".into()),
    });
    if let Ok(mut c) = TAREFA_CACHE.lock() { *c = None; }
    r
}

/// roda o próprio Hub como administrador com o argumento dado (o Windows pede a permissão) e devolve o código de saída
fn elevar(argumento: &str) -> Result<u32, String> {
    #[cfg(windows)]
    unsafe {
        use windows::core::{w, HSTRING, PCWSTR};
        use windows::Win32::Foundation::CloseHandle;
        use windows::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject, INFINITE};
        use windows::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
        use windows::Win32::UI::WindowsAndMessaging::SW_HIDE;
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let exe = HSTRING::from(exe.as_os_str());
        let argumento = HSTRING::from(argumento);
        let mut info = SHELLEXECUTEINFOW {
            cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
            fMask: SEE_MASK_NOCLOSEPROCESS,
            lpVerb: w!("runas"),
            lpFile: PCWSTR(exe.as_ptr()),
            lpParameters: PCWSTR(argumento.as_ptr()),
            nShow: SW_HIDE.0,
            ..Default::default()
        };
        // recusar a janela do Windows também cai aqui
        ShellExecuteExW(&mut info).map_err(|_| "a permissão de administrador não foi dada".to_string())?;
        if info.hProcess.is_invalid() { return Err("não consegui acompanhar a instalação".into()); }
        WaitForSingleObject(info.hProcess, INFINITE);
        let mut codigo = 1u32;
        let _ = GetExitCodeProcess(info.hProcess, &mut codigo);
        let _ = CloseHandle(info.hProcess);
        return Ok(codigo);
    }
    #[cfg(not(windows))]
    { let _ = argumento; Err("só no Windows".into()) }
}

/// desfaz a tarefa (o driver fica: outros programas, como o LibreHardwareMonitor, podem usá-lo).
/// A tarefa foi criada como administrador; se o Windows não deixar apagar daqui, pede a permissão uma vez.
pub fn remover() {
    if !agendador::apagar() { let _ = elevar("--remover-sensores"); }
    if let Ok(mut c) = TAREFA_CACHE.lock() { *c = None; }
}

/// `--remover-sensores` (como administrador): apaga a tarefa e a pasta do leitor (o leitor sai sozinho antes)
pub fn papel_remover() -> i32 {
    let ok = agendador::apagar();
    let _ = std::fs::write(sinal_parar(), b"");
    for _ in 0..10 {
        if std::fs::remove_dir_all(pasta_leitor()).is_ok() || !pasta_leitor().exists() { break; }
        std::thread::sleep(Duration::from_secs(1)); // leitor ainda aberto: espera ele sair
    }
    if ok { 0 } else { 1 }
}

/// `--sensores-instalado`: 0 se a tarefa do leitor existe (o desinstalador pergunta se tira)
pub fn papel_instalado() -> i32 {
    if tarefa_existe() { 0 } else { 1 }
}

/// processo sem janela de console
fn comando(exe: &str) -> std::process::Command {
    let mut c = std::process::Command::new(exe);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    c
}

// =====================================================================================================
// papel de instalação (já como administrador)
// =====================================================================================================

/// `--instalar-sensores`: instala o PawnIO se faltar e cria a tarefa. Código de saída:
/// 0 = pronto, 2 = falhou o download, 3 = falhou o instalador do driver, 4 = falhou a tarefa.
pub fn papel_instalar() -> i32 {
    // CPU sem leitura conhecida (ex.: AMD anterior ao Ryzen): não instala nada à toa
    if !cpu::identificar().suportada() { return 5; }
    // a pasta protegida vem antes de tudo: o instalador do driver é baixado nela
    if std::fs::create_dir_all(pasta_leitor()).is_err() { return 4; }
    if !driver_instalado() {
        let destino = pasta_leitor().join("PawnIO_setup.exe");
        let baixou = comando("curl.exe")
            .args(["-fsSL", "--retry", "2", "-o"])
            .arg(&destino)
            .arg(URL_PAWNIO)
            .status()
            .map(|s| s.success())
            .unwrap_or(false);
        if !baixou { return 2; }
        // silencioso primeiro; se o instalador não aceitar, mostra a tela dele
        let ok = |args: &[&str]| comando(destino.to_str().unwrap_or_default()).args(args).status().map(|s| matches!(s.code(), Some(0 | 3010))).unwrap_or(false);
        let instalou = ok(&["-install", "-silent"]) || ok(&["-install"]);
        let _ = std::fs::remove_file(&destino);
        if !instalou || !driver_instalado() { return 3; }
    }
    if criar_tarefa() { iniciar_leitor(); 0 } else { 4 }
}

/// para o instalador: 0 se vale oferecer a temperatura (CPU suportada e o leitor ainda não configurado), 1 se não
pub fn papel_precisa() -> i32 {
    if cpu::identificar().suportada() && !(driver_instalado() && tarefa_existe()) { 0 } else { 1 }
}

/// copia o leitor para a pasta protegida e cria a tarefa sem gatilho (o Hub a dispara), com privilégio máximo,
/// sem limite de tempo e sem parar na bateria
fn criar_tarefa() -> bool {
    let Ok(origem) = std::env::current_exe() else { return false };
    let exe = pasta_leitor().join(EXE_LEITOR);
    // leitor de uma instalação anterior ainda rodando segura o arquivo: pede para ele sair e tenta por alguns segundos
    let parar = sinal_parar();
    let _ = std::fs::write(&parar, b"");
    let copiou = (0..8).any(|i| {
        if i > 0 { std::thread::sleep(Duration::from_secs(1)); }
        std::fs::copy(&origem, &exe).is_ok()
    });
    let _ = std::fs::remove_file(&parar);
    if !copiou { return false; }
    let usuario = format!("{}\\{}", std::env::var("USERDOMAIN").unwrap_or_default(), std::env::var("USERNAME").unwrap_or_default());
    let esc = |s: &str| s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    let xml = format!(
        r#"<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Hub Home: lê a temperatura da CPU pelo driver PawnIO enquanto o Hub está aberto.</Description></RegistrationInfo>
  <Principals><Principal id="Autor"><UserId>{usuario}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>HighestAvailable</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>7</Priority>
    <Hidden>true</Hidden>
  </Settings>
  <Actions Context="Autor"><Exec><Command>{exe}</Command><Arguments>--sensores</Arguments></Exec></Actions>
</Task>"#,
        usuario = esc(&usuario),
        exe = esc(&exe.to_string_lossy()),
    );
    agendador::registrar(&xml)
}

// =====================================================================================================
// Agendador de Tarefas pela API COM (ITaskService), sem abrir o schtasks.exe
// =====================================================================================================

mod agendador {
    #[cfg(windows)]
    use windows::{core::BSTR, Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER}, Win32::System::TaskScheduler::*,
        Win32::System::Variant::VARIANT};

    /// conecta no Agendador (numa thread MTA própria) e entrega a pasta raiz
    #[cfg(windows)]
    fn com<T: Send + 'static>(f: impl FnOnce(&ITaskFolder) -> Option<T> + Send + 'static) -> Option<T> {
        crate::extras::com_mta(move || unsafe {
            let svc: ITaskService = CoCreateInstance(&TaskScheduler, None, CLSCTX_INPROC_SERVER).ok()?;
            let v = VARIANT::default();
            svc.Connect(&v, &v, &v, &v).ok()?;
            let raiz = svc.GetFolder(&BSTR::from("\\")).ok()?;
            f(&raiz)
        })
    }

    #[cfg(windows)]
    fn caminho() -> BSTR { BSTR::from(format!("{}\\{}", super::PASTA, super::TAREFA)) }

    pub fn existe() -> bool {
        #[cfg(windows)]
        // tarefa do formato antigo (leitor na pasta do usuário) não conta: precisa ser refeita
        return com(|raiz| unsafe {
            let xml = raiz.GetTask(&caminho()).ok()?.Xml().ok()?.to_string().to_lowercase();
            xml.contains(&super::EXE_LEITOR.to_lowercase()).then_some(())
        }).is_some();
        #[cfg(not(windows))]
        false
    }

    pub fn rodar() -> bool {
        #[cfg(windows)]
        return com(|raiz| unsafe { raiz.GetTask(&caminho()).ok()?.Run(&VARIANT::default()).ok().map(|_| ()) }).is_some();
        #[cfg(not(windows))]
        false
    }

    pub fn apagar() -> bool {
        #[cfg(windows)]
        return com(|raiz| unsafe {
            let pasta = raiz.GetFolder(&BSTR::from(super::PASTA)).ok()?;
            pasta.DeleteTask(&BSTR::from(super::TAREFA), 0).ok()?;
            // a pasta vazia sai junto
            let _ = raiz.DeleteFolder(&BSTR::from(super::PASTA.trim_start_matches('\\')), 0);
            Some(())
        }).is_some();
        #[cfg(not(windows))]
        false
    }

    /// cria (ou atualiza) a tarefa a partir do XML; precisa de administrador
    pub fn registrar(xml: &str) -> bool {
        #[cfg(windows)]
        {
            let xml = xml.to_string(); // BSTR não atravessa threads: vira BSTR já dentro da thread COM
            return com(move |raiz| unsafe {
                let xml = BSTR::from(xml);
                let v = VARIANT::default();
                let pasta = raiz.GetFolder(&BSTR::from(super::PASTA))
                    .or_else(|_| raiz.CreateFolder(&BSTR::from(super::PASTA.trim_start_matches('\\')), &v)).ok()?;
                pasta.RegisterTask(&BSTR::from(super::TAREFA), &xml, TASK_CREATE_OR_UPDATE.0, &v, &v, TASK_LOGON_INTERACTIVE_TOKEN, &v).ok()?;
                Some(())
            }).is_some();
        }
        #[cfg(not(windows))]
        { let _ = xml; false }
    }
}

// =====================================================================================================
// papel de leitor (já como administrador, iniciado pela tarefa)
// =====================================================================================================

/// `--sensores`: grava a temperatura a cada 2 s enquanto houver um Hub aberto
pub fn papel_leitor() {
    let leitor = cpu::Leitor::abrir();
    let (mut sem_hub, mut volta) = (0u8, 0u8);
    loop {
        let g = Gravado { cpu: leitor.as_ref().and_then(|l| l.ler()), t: agora() };
        if let Ok(json) = serde_json::to_vec(&g) {
            // grava e renomeia: o app nunca lê um arquivo pela metade
            let tmp = arquivo().with_extension("tmp");
            if std::fs::write(&tmp, json).is_ok() { let _ = std::fs::rename(&tmp, arquivo()); }
        }
        if leitor.is_none() || sinal_parar().exists() { break; } // sem suporte, driver ausente ou pedido para sair
        std::thread::sleep(Duration::from_secs(2));
        // conferir os processos custa mais que ler o sensor: só a cada 10 s; sai depois de 20 s sem Hub aberto
        volta = volta.wrapping_add(1);
        if volta % 5 == 0 {
            sem_hub = if hub_aberto() { 0 } else { sem_hub + 1 };
            if sem_hub >= 2 { break; }
        }
    }
}

/// o Hub (hub-home.exe) ainda está aberto
fn hub_aberto() -> bool {
    crate::jogo::processos_com_pid().iter().any(|(arq, _)| arq == "hub-home.exe")
}

// =====================================================================================================
// cliente do PawnIO e leitura por fabricante
// =====================================================================================================

#[cfg(windows)]
mod pawnio {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{CloseHandle, GENERIC_READ, GENERIC_WRITE, HANDLE};
    use windows::Win32::Storage::FileSystem::{CreateFileW, FILE_FLAGS_AND_ATTRIBUTES, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING};
    use windows::Win32::System::IO::DeviceIoControl;

    /// códigos de controle do driver (iguais aos do PawnIOLib)
    const TIPO: u32 = 41394 << 16;
    const CARREGAR: u32 = TIPO | (0x821 << 2);
    const EXECUTAR: u32 = TIPO | (0x841 << 2);
    /// o nome da função vai num campo fixo de 32 bytes, antes dos argumentos
    const NOME: usize = 32;

    /// uma conexão com o driver com um módulo carregado (cada conexão guarda um módulo)
    pub struct Modulo(HANDLE);

    impl Modulo {
        pub fn abrir(binario: &[u8]) -> Option<Self> {
            let caminho: Vec<u16> = r"\\?\GLOBALROOT\Device\PawnIO".encode_utf16().chain([0]).collect();
            unsafe {
                let h = CreateFileW(PCWSTR(caminho.as_ptr()), (GENERIC_READ | GENERIC_WRITE).0, FILE_SHARE_READ | FILE_SHARE_WRITE, None, OPEN_EXISTING, FILE_FLAGS_AND_ATTRIBUTES(0), None).ok()?;
                if DeviceIoControl(h, CARREGAR, Some(binario.as_ptr() as _), binario.len() as u32, None, 0, None, None).is_err() {
                    let _ = CloseHandle(h);
                    return None;
                }
                Some(Self(h))
            }
        }

        /// chama uma função do módulo (ex.: `ioctl_read_smn`) com argumentos e saídas de 64 bits
        pub fn executar(&self, funcao: &str, entrada: &[u64], saidas: usize) -> Option<Vec<u64>> {
            let mut buf = vec![0u8; NOME + entrada.len() * 8];
            let n = funcao.len().min(NOME - 1);
            buf[..n].copy_from_slice(&funcao.as_bytes()[..n]);
            for (i, v) in entrada.iter().enumerate() {
                buf[NOME + i * 8..NOME + (i + 1) * 8].copy_from_slice(&v.to_le_bytes());
            }
            let mut saida = vec![0u64; saidas];
            let mut lidos = 0u32;
            unsafe {
                DeviceIoControl(self.0, EXECUTAR, Some(buf.as_ptr() as _), buf.len() as u32, Some(saida.as_mut_ptr() as _), (saidas * 8) as u32, Some(&mut lidos), None).ok()?;
            }
            (lidos as usize >= saidas * 8).then_some(saida)
        }
    }

    impl Drop for Modulo {
        fn drop(&mut self) {
            unsafe { let _ = CloseHandle(self.0); }
        }
    }
}

mod cpu {
    /// módulos do PawnIO (LGPL-2.1; licença em src-tauri/recursos/pawnio/COPYING)
    #[cfg(windows)]
    const AMD17: &[u8] = include_bytes!("../recursos/pawnio/AMDFamily17.bin");
    #[cfg(windows)]
    const INTEL: &[u8] = include_bytes!("../recursos/pawnio/IntelMSR.bin");

    #[derive(PartialEq)]
    pub enum Marca { Amd, Intel, Outra }

    pub struct Id {
        pub marca: Marca,
        pub familia: u32,
        pub nome: String,
    }

    impl Id {
        /// AMD Zen (família 17h, 19h, 1Ah...) ou Intel Core
        pub fn suportada(&self) -> bool {
            match self.marca { Marca::Amd => self.familia >= 0x17, Marca::Intel => self.familia == 6, Marca::Outra => false }
        }
    }

    /// fabricante, família e nome pela instrução CPUID
    pub fn identificar() -> Id {
        #[cfg(target_arch = "x86_64")]
        {
            // CPUID é seguro no x86_64 (as versões novas do Rust nem pedem `unsafe`)
            use std::arch::x86_64::__cpuid;
            let v = __cpuid(0);
            let fab: Vec<u8> = [v.ebx, v.edx, v.ecx].iter().flat_map(|r| r.to_le_bytes()).collect();
            let marca = match &fab[..] { b"AuthenticAMD" => Marca::Amd, b"GenuineIntel" => Marca::Intel, _ => Marca::Outra };
            let a = __cpuid(1).eax;
            let base = (a >> 8) & 0xF;
            let familia = if base == 0xF { base + ((a >> 20) & 0xFF) } else { base };
            let mut nome = Vec::new();
            for f in 0x8000_0002u32..=0x8000_0004 {
                let r = __cpuid(f);
                for x in [r.eax, r.ebx, r.ecx, r.edx] { nome.extend_from_slice(&x.to_le_bytes()); }
            }
            let nome = String::from_utf8_lossy(&nome).trim_matches(char::from(0)).trim().to_string();
            return Id { marca, familia, nome };
        }
        #[allow(unreachable_code)]
        Id { marca: Marca::Outra, familia: 0, nome: String::new() }
    }

    pub struct Leitor {
        #[cfg(windows)]
        modulo: super::pawnio::Modulo,
        id: Id,
        /// AMD: Tctl → Tdie em alguns modelos antigos (tabela do k10temp do Linux)
        deslocamento: f32,
    }

    impl Leitor {
        pub fn abrir() -> Option<Self> {
            let id = identificar();
            if !id.suportada() { return None; }
            #[cfg(windows)]
            {
                let modulo = super::pawnio::Modulo::abrir(if id.marca == Marca::Amd { AMD17 } else { INTEL })?;
                let n = &id.nome;
                let deslocamento = if ["1600X", "1700X", "1800X"].iter().any(|m| n.contains(m)) { -20.0 }
                    else if n.contains("Threadripper 19") || n.contains("Threadripper 29") { -27.0 }
                    else if n.contains("2700X") { -10.0 }
                    else { 0.0 };
                return Some(Self { modulo, id, deslocamento });
            }
            #[allow(unreachable_code)]
            None
        }

        /// °C da CPU (pacote), ou None se a leitura falhar ou vier fora do razoável
        pub fn ler(&self) -> Option<f32> {
            #[cfg(windows)]
            {
                let t = if self.id.marca == Marca::Amd { self.amd()? } else { self.intel()? };
                return (t > 0.0 && t < 125.0).then_some(t);
            }
            #[allow(unreachable_code)]
            None
        }

        /// THM_TCON_CUR_TMP: bits 31:21 em passos de 0,125 °C; RANGE_SEL (bit 19) ou TJ_SEL (17:16) somam −49 °C
        #[cfg(windows)]
        fn amd(&self) -> Option<f32> {
            const CUR_TMP: u64 = 0x0005_9800;
            let v = self.modulo.executar("ioctl_read_smn", &[CUR_TMP], 1)?[0] as u32;
            let mut t = (v >> 21) as f32 * 0.125;
            if v & 0x8_0000 != 0 || v & 0x3_0000 == 0x3_0000 { t -= 49.0; }
            Some(t + self.deslocamento)
        }

        /// TjMax (MSR 0x1A2, bits 23:16) menos a distância até ele (MSR 0x1B1 do pacote, ou 0x19C do núcleo)
        #[cfg(windows)]
        fn intel(&self) -> Option<f32> {
            let msr = |i: u64| self.modulo.executar("ioctl_read_msr", &[i], 1).map(|v| v[0]);
            let tjmax = msr(0x1A2).map(|v| ((v >> 16) & 0xFF) as f32).filter(|t| *t > 0.0).unwrap_or(100.0);
            let falta = msr(0x1B1).or_else(|| msr(0x19C).filter(|v| v & (1 << 31) != 0))?;
            Some(tjmax - ((falta >> 16) & 0x7F) as f32)
        }
    }
}
