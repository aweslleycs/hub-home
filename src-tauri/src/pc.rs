// Monitor do PC: CPU, memória, disco, GPU, temperaturas e bateria, em qualquer Windows, sem driver nem administrador.
// - CPU, memória e disco: APIs do Windows.
// - GPU (uso): contador "GPU Engine" do Windows, que vale para NVIDIA, AMD e Intel.
// - GPU NVIDIA: temperatura, memória e consumo pela NVML (vem com o driver da NVIDIA).
// - Temperatura da CPU: LibreHardwareMonitor aberto (WMI) ou, se não houver, a zona térmica ACPI do Windows
//   (comum em notebook). Muitos desktops não expõem nenhuma das duas sem driver: aí a interface explica.
// - Bateria: só aparece em notebook.
use serde::Serialize;
use std::sync::Mutex;
use std::time::Instant;

#[derive(Serialize, Default)]
pub struct Leitura {
    cpu: Option<f32>,
    cpu_nome: String,
    cpu_temp: Option<f32>,
    cpu_temp_fonte: Option<&'static str>,
    nucleos: u32,
    mem_usada: u64,
    mem_total: u64,
    disco_usado: u64,
    disco_total: u64,
    gpu_nome: Option<String>,
    gpu: Option<f32>,
    gpu_temp: Option<u32>,
    gpu_mem_usada: Option<u64>,
    gpu_mem_total: Option<u64>,
    gpu_watts: Option<f32>,
    bateria: Option<u8>,
    carregando: Option<bool>,
}

#[cfg(windows)]
pub fn ler() -> Leitura {
    let mut l = Leitura { cpu: cpu_uso(), cpu_nome: cpu_nome(), nucleos: nucleos(), ..Default::default() };
    memoria(&mut l);
    disco(&mut l);
    bateria(&mut l);
    if let Some(n) = nvml::ler() {
        l.gpu_nome = Some(n.nome);
        l.gpu = Some(n.uso as f32);
        l.gpu_temp = Some(n.temp);
        l.gpu_mem_usada = Some(n.mem_usada);
        l.gpu_mem_total = Some(n.mem_total);
        l.gpu_watts = n.watts;
    } else {
        l.gpu = pdh::gpu_uso();
        l.gpu_nome = gpu_nome();
    }
    // ordem: leitor próprio (driver PawnIO, instalado pelo Hub) → LibreHardwareMonitor aberto → zona ACPI
    if let Some(t) = crate::sensores::temperatura() {
        l.cpu_temp = Some(t);
        l.cpu_temp_fonte = Some("driver PawnIO");
    } else if let Some(t) = lhm::temp_cpu() {
        l.cpu_temp = Some(t);
        l.cpu_temp_fonte = Some("LibreHardwareMonitor");
    } else if let Some(t) = pdh::zona_termica() {
        l.cpu_temp = Some(t);
        l.cpu_temp_fonte = Some("sensor ACPI do Windows");
    }
    l
}

#[cfg(not(windows))]
pub fn ler() -> Leitura { Leitura::default() }

// ---------- CPU, memória, disco, bateria ----------
#[cfg(windows)]
fn cpu_uso() -> Option<f32> {
    use windows::Win32::Foundation::FILETIME;
    use windows::Win32::System::Threading::GetSystemTimes;
    static ANTES: Mutex<Option<(u64, u64, u64)>> = Mutex::new(None);
    let v = |f: FILETIME| ((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64;
    let (mut i, mut k, mut u) = (FILETIME::default(), FILETIME::default(), FILETIME::default());
    unsafe { GetSystemTimes(Some(&mut i), Some(&mut k), Some(&mut u)).ok()? };
    let agora = (v(i), v(k), v(u));
    let mut a = ANTES.lock().ok()?;
    let r = a.map(|(i0, k0, u0)| {
        let ocioso = agora.0.saturating_sub(i0) as f64;
        let total = (agora.1.saturating_sub(k0) + agora.2.saturating_sub(u0)) as f64; // kernel inclui o ocioso
        if total <= 0.0 { 0.0 } else { (100.0 * (1.0 - ocioso / total)).clamp(0.0, 100.0) as f32 }
    });
    *a = Some(agora);
    r
}

#[cfg(windows)]
fn cpu_nome() -> String {
    use winreg::{enums::HKEY_LOCAL_MACHINE, RegKey};
    static NOME: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    NOME.get_or_init(|| {
        RegKey::predef(HKEY_LOCAL_MACHINE)
            .open_subkey(r"HARDWARE\DESCRIPTION\System\CentralProcessor\0")
            .and_then(|k| k.get_value::<String, _>("ProcessorNameString"))
            .map(|s| s.split_whitespace().collect::<Vec<_>>().join(" "))
            .unwrap_or_default()
    })
    .clone()
}

#[cfg(windows)]
fn nucleos() -> u32 {
    std::thread::available_parallelism().map(|n| n.get() as u32).unwrap_or(0)
}

#[cfg(windows)]
fn memoria(l: &mut Leitura) {
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    let mut m = MEMORYSTATUSEX { dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    if unsafe { GlobalMemoryStatusEx(&mut m) }.is_ok() {
        l.mem_total = m.ullTotalPhys;
        l.mem_usada = m.ullTotalPhys.saturating_sub(m.ullAvailPhys);
    }
}

#[cfg(windows)]
fn disco(l: &mut Leitura) {
    use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let raiz = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into()) + "\\";
    let w: Vec<u16> = raiz.encode_utf16().chain([0]).collect();
    let (mut livre, mut total) = (0u64, 0u64);
    if unsafe { GetDiskFreeSpaceExW(windows::core::PCWSTR(w.as_ptr()), None, Some(&mut total), Some(&mut livre)) }.is_ok() {
        l.disco_total = total;
        l.disco_usado = total.saturating_sub(livre);
    }
}

#[cfg(windows)]
fn bateria(l: &mut Leitura) {
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    let mut s = SYSTEM_POWER_STATUS::default();
    if unsafe { GetSystemPowerStatus(&mut s) }.is_ok() && s.BatteryFlag & 128 == 0 && s.BatteryLifePercent <= 100 {
        l.bateria = Some(s.BatteryLifePercent);
        l.carregando = Some(s.ACLineStatus == 1);
    }
}

#[cfg(windows)]
fn gpu_nome() -> Option<String> {
    use winreg::{enums::HKEY_LOCAL_MACHINE, RegKey};
    static NOME: std::sync::OnceLock<Option<String>> = std::sync::OnceLock::new();
    NOME.get_or_init(|| {
        // a primeira placa de vídeo de verdade cadastrada no Windows (ignora adaptadores virtuais)
        let classe = RegKey::predef(HKEY_LOCAL_MACHINE)
            .open_subkey(r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}").ok()?;
        classe.enum_keys().flatten()
            .filter_map(|k| classe.open_subkey(&k).ok()?.get_value::<String, _>("DriverDesc").ok())
            .find(|n| !n.to_lowercase().contains("basic") && !n.to_lowercase().contains("virtual") && !n.to_lowercase().contains("remote"))
    })
    .clone()
}

// ---------- contadores do Windows (PDH): uso da GPU de qualquer marca e zona térmica ACPI ----------
#[cfg(windows)]
mod pdh {
    use std::sync::Mutex;
    use windows::core::PCWSTR;
    use windows::Win32::System::Performance::*;

    struct Consulta { q: isize, c: isize }
    unsafe impl Send for Consulta {}

    fn abrir(caminho: &str) -> Option<Consulta> {
        unsafe {
            let mut q = PDH_HQUERY::default();
            if PdhOpenQueryW(PCWSTR::null(), 0, &mut q) != 0 { return None; }
            let w: Vec<u16> = caminho.encode_utf16().chain([0]).collect();
            let mut c = PDH_HCOUNTER::default();
            // nome em inglês: funciona em Windows de qualquer idioma
            if PdhAddEnglishCounterW(q, PCWSTR(w.as_ptr()), 0, &mut c) != 0 { let _ = PdhCloseQuery(q); return None; }
            let _ = PdhCollectQueryData(q);
            Some(Consulta { q: q.0 as isize, c: c.0 as isize })
        }
    }

    /// soma (ou maior valor) de todas as instâncias de um contador
    fn ler(cons: &Consulta, somar: bool) -> Option<f64> {
        unsafe {
            let q = PDH_HQUERY(cons.q as _);
            let c = PDH_HCOUNTER(cons.c as _);
            if PdhCollectQueryData(q) != 0 { return None; }
            let (mut tam, mut n) = (0u32, 0u32);
            let _ = PdhGetFormattedCounterArrayW(c, PDH_FMT_DOUBLE, &mut tam, &mut n, None);
            if tam == 0 { return None; }
            let mut buf = vec![0u8; tam as usize];
            if PdhGetFormattedCounterArrayW(c, PDH_FMT_DOUBLE, &mut tam, &mut n, Some(buf.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W)) != 0 { return None; }
            let itens = std::slice::from_raw_parts(buf.as_ptr() as *const PDH_FMT_COUNTERVALUE_ITEM_W, n as usize);
            let vals = itens.iter().filter(|i| i.FmtValue.CStatus == 0).map(|i| i.FmtValue.Anonymous.doubleValue);
            if somar { Some(vals.sum()) } else { vals.fold(None, |m: Option<f64>, v| Some(m.map_or(v, |m| m.max(v)))) }
        }
    }

    static GPU: Mutex<Option<Option<Consulta>>> = Mutex::new(None);
    static ZONA: Mutex<Option<Option<Consulta>>> = Mutex::new(None);

    pub fn gpu_uso() -> Option<f32> {
        let mut g = GPU.lock().ok()?;
        let cons = g.get_or_insert_with(|| abrir(r"\GPU Engine(*engtype_3D)\Utilization Percentage")).as_ref()?;
        ler(cons, true).map(|v| v.clamp(0.0, 100.0) as f32)
    }

    pub fn zona_termica() -> Option<f32> {
        let mut z = ZONA.lock().ok()?;
        let cons = z.get_or_insert_with(|| abrir(r"\Thermal Zone Information(*)\Temperature")).as_ref()?;
        // vem em kelvin; descarta leitura absurda (sensor fixo ou desligado)
        // CPU ligada não fica abaixo de 30 °C; e muita placa-mãe de desktop devolve um valor fixo de mentira.
        // Só confia no sensor depois de ver o valor mudar.
        static VISTOS: Mutex<(Option<f32>, bool)> = Mutex::new((None, false));
        let c = ler(cons, false).map(|k| (k - 273.15) as f32).filter(|c| *c > 30.0 && *c < 125.0)?;
        let mut v = VISTOS.lock().ok()?;
        if v.0.is_some_and(|a| (a - c).abs() > 0.05) { v.1 = true; }
        v.0 = Some(c);
        v.1.then_some(c)
    }
}

// ---------- NVIDIA: NVML, a biblioteca que acompanha o driver ----------
#[cfg(windows)]
mod nvml {
    use std::ffi::c_void;
    use std::sync::OnceLock;
    use windows::core::{s, w};
    use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};

    type FnInit = unsafe extern "C" fn() -> i32;
    type FnHandle = unsafe extern "C" fn(u32, *mut *mut c_void) -> i32;
    type FnTemp = unsafe extern "C" fn(*mut c_void, u32, *mut u32) -> i32;
    #[repr(C)] #[derive(Default)] struct Uso { gpu: u32, memoria: u32 }
    type FnUso = unsafe extern "C" fn(*mut c_void, *mut Uso) -> i32;
    #[repr(C)] #[derive(Default)] struct Mem { total: u64, livre: u64, usada: u64 }
    type FnMem = unsafe extern "C" fn(*mut c_void, *mut Mem) -> i32;
    type FnPotencia = unsafe extern "C" fn(*mut c_void, *mut u32) -> i32;
    type FnNome = unsafe extern "C" fn(*mut c_void, *mut u8, u32) -> i32;

    struct Nvml { dev: usize, temp: FnTemp, uso: FnUso, mem: FnMem, potencia: FnPotencia, nome: String }

    pub struct Gpu { pub nome: String, pub uso: u32, pub temp: u32, pub mem_usada: u64, pub mem_total: u64, pub watts: Option<f32> }

    fn carregar() -> Option<Nvml> {
        unsafe {
            let h = LoadLibraryW(w!("nvml.dll")).ok()?;
            macro_rules! f { ($n:expr, $t:ty) => { std::mem::transmute::<_, $t>(GetProcAddress(h, $n)?) } }
            let init: FnInit = f!(s!("nvmlInit_v2"), FnInit);
            if init() != 0 { return None; }
            let handle: FnHandle = f!(s!("nvmlDeviceGetHandleByIndex_v2"), FnHandle);
            let mut dev = std::ptr::null_mut();
            if handle(0, &mut dev) != 0 { return None; }
            let nome_f: FnNome = f!(s!("nvmlDeviceGetName"), FnNome);
            let mut buf = [0u8; 96];
            let nome = if nome_f(dev, buf.as_mut_ptr(), buf.len() as u32) == 0 {
                String::from_utf8_lossy(&buf[..buf.iter().position(|b| *b == 0).unwrap_or(0)]).to_string()
            } else { "GPU NVIDIA".into() };
            Some(Nvml {
                dev: dev as usize,
                temp: f!(s!("nvmlDeviceGetTemperature"), FnTemp),
                uso: f!(s!("nvmlDeviceGetUtilizationRates"), FnUso),
                mem: f!(s!("nvmlDeviceGetMemoryInfo"), FnMem),
                potencia: f!(s!("nvmlDeviceGetPowerUsage"), FnPotencia),
                nome,
            })
        }
    }

    pub fn ler() -> Option<Gpu> {
        static N: OnceLock<Option<Nvml>> = OnceLock::new();
        let n = N.get_or_init(carregar).as_ref()?;
        let dev = n.dev as *mut c_void;
        unsafe {
            let mut t = 0u32;
            if (n.temp)(dev, 0, &mut t) != 0 { return None; }
            let mut u = Uso::default();
            let _ = (n.uso)(dev, &mut u);
            let mut m = Mem::default();
            let _ = (n.mem)(dev, &mut m);
            let mut mw = 0u32;
            let watts = ((n.potencia)(dev, &mut mw) == 0).then(|| mw as f32 / 1000.0);
            Some(Gpu { nome: n.nome.clone(), uso: u.gpu, temp: t, mem_usada: m.usada, mem_total: m.total, watts })
        }
    }
}

// ---------- LibreHardwareMonitor aberto: temperatura real da CPU pelo WMI dele ----------
#[cfg(windows)]
mod lhm {
    use super::*;

    pub fn temp_cpu() -> Option<f32> {
        // sem o LibreHardwareMonitor, não pergunta de novo por 30 s (a consulta falha rápido, mas não precisa)
        static SEM: Mutex<Option<Instant>> = Mutex::new(None);
        if SEM.lock().ok()?.is_some_and(|t| t.elapsed().as_secs() < 30) { return None; }
        let r = crate::extras::com_mta(consultar);
        if r.is_none() { if let Ok(mut s) = SEM.lock() { *s = Some(Instant::now()); } }
        r
    }

    fn consultar() -> Option<f32> {
        use windows::core::{BSTR, w};
        use windows::Win32::System::Com::*;
        use windows::Win32::System::Variant::{VariantClear, VARIANT, VT_BSTR, VT_R4, VT_R8};
        use windows::Win32::System::Wmi::*;
        unsafe {
            let loc: IWbemLocator = CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER).ok()?;
            let svc = loc.ConnectServer(&BSTR::from(r"root\LibreHardwareMonitor"), &BSTR::new(), &BSTR::new(), &BSTR::new(), 0, &BSTR::new(), None).ok()?;
            let en = svc.ExecQuery(
                &BSTR::from("WQL"),
                &BSTR::from("SELECT Name, Value, Parent FROM Sensor WHERE SensorType='Temperature'"),
                WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
                None,
            ).ok()?;
            let mut melhor: Option<(u8, f32)> = None;
            loop {
                let mut objs = [None];
                let mut n = 0u32;
                if en.Next(WBEM_INFINITE, &mut objs, &mut n).is_err() || n == 0 { break; }
                let Some(o) = objs[0].take() else { break };
                let texto = |campo: windows::core::PCWSTR| -> String {
                    let mut v = VARIANT::default();
                    if o.Get(campo, 0, &mut v, None, None).is_err() { return String::new(); }
                    let r = if v.Anonymous.Anonymous.vt == VT_BSTR { v.Anonymous.Anonymous.Anonymous.bstrVal.to_string() } else { String::new() };
                    let _ = VariantClear(&mut v);
                    r
                };
                let pai = texto(w!("Parent")).to_lowercase();
                if !pai.contains("cpu") { continue; }
                let nome = texto(w!("Name")).to_lowercase();
                let mut v = VARIANT::default();
                if o.Get(w!("Value"), 0, &mut v, None, None).is_err() { continue; }
                let tipo = v.Anonymous.Anonymous.vt;
                let valor = if tipo == VT_R4 { v.Anonymous.Anonymous.Anonymous.fltVal } else if tipo == VT_R8 { v.Anonymous.Anonymous.Anonymous.dblVal as f32 } else { let _ = VariantClear(&mut v); continue };
                let _ = VariantClear(&mut v);
                // prioridade: pacote (Intel) ou Tctl/Tdie (AMD); depois qualquer sensor da CPU
                let peso = if nome.contains("package") || nome.contains("tctl") || nome.contains("tdie") { 2 } else { 1 };
                if valor > 0.0 && melhor.is_none_or(|(p, v)| peso > p || (peso == p && valor > v)) { melhor = Some((peso, valor)); }
            }
            melhor.map(|(_, v)| v)
        }
    }
}
