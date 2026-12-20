//! Gravação de tela: MP4 (H.264 + AAC) de uma janela ou de uma tela inteira, com o som do PC.
//!
//! - Botão do Hub: a interface mostra as telas e as janelas abertas ([`opcoes`]) e grava a escolhida. (O seletor do
//!   próprio Windows não serve: ele fecha sozinho quando o Hub não está na frente e, pelo `windows-capture`, ocupa um
//!   núcleo inteiro enquanto está aberto.)
//! - Tecla de atalho: grava direto a janela que está na frente (o jogo, por exemplo), sem tirar o foco dela.
//!   Apertar de novo para.
//!
//! A captura é a Windows Graphics Capture e a codificação vai para a placa de vídeo (Media Foundation), pelo crate
//! `windows-capture`. O som é o loopback do WASAPI: o que toca no dispositivo de saída padrão, convertido para
//! 48 kHz, 16 bits, estéreo. Quando nada toca, o loopback não entrega pacote nenhum; a thread do som completa com
//! silêncio para o áudio não se adiantar ao vídeo. O arquivo vai para Vídeos\Hub Home.
//!
//! Eventos para a interface (`gravacao`): `gravando` (com o nome do que está sendo gravado), `salvo` (caminho e
//! duração), `cancelado` (fechou o seletor) e `erro`.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use windows_capture::capture::{CaptureControl, Context, GraphicsCaptureApiHandler};
use windows_capture::encoder::{AudioSettingsBuilder, ContainerSettingsBuilder, VideoEncoder, VideoSettingsBuilder, VideoSettingsSubType};
use windows_capture::frame::Frame;
use windows_capture::graphics_capture_api::{GraphicsCaptureApi, InternalCaptureControl};
use windows_capture::monitor::Monitor;
use windows_capture::settings::{
    ColorFormat, CursorCaptureSettings, DirtyRegionSettings, DrawBorderSettings, GraphicsCaptureItemType, MinimumUpdateIntervalSettings,
    SecondaryWindowSettings, Settings,
};
use windows_capture::window::Window;

type Erro = Box<dyn std::error::Error + Send + Sync>;

/// preferências vindas de Configurações
#[derive(serde::Deserialize, Clone, Copy)]
pub struct Opcoes {
    /// gravar o som do PC junto
    pub som: bool,
    /// quadros por segundo (30 ou 60)
    pub fps: u32,
}

static OPCOES: Mutex<Opcoes> = Mutex::new(Opcoes { som: true, fps: 60 });

pub fn configurar(op: Opcoes) {
    if let Ok(mut g) = OPCOES.lock() { *g = op; }
}

/// o que a captura (thread do Windows), a thread do som e os comandos dividem
struct Partilha {
    encoder: Mutex<Option<VideoEncoder>>,
    app: AppHandle,
    caminho: PathBuf,
    inicio: Instant,
    parar_som: AtomicBool,
}

/// gravação em andamento
struct Atual {
    controle: CaptureControl<Gravador, Erro>,
    p: Arc<Partilha>,
}
static ATUAL: Mutex<Option<Atual>> = Mutex::new(None);
/// entre o pedido e a gravação começar de fato (codificador subindo): ignora toques repetidos
static PREPARANDO: AtomicBool = AtomicBool::new(false);

pub fn gravando() -> bool {
    ATUAL.lock().map(|a| a.as_ref().is_some_and(|x| !x.p.parar_som.load(Relaxed))).unwrap_or(false)
}

/// o que gravar: uma tela (índice do monitor) ou uma janela (HWND); vem da lista do Hub
#[derive(serde::Deserialize, Clone, Copy)]
#[serde(tag = "tipo", content = "id", rename_all = "lowercase")]
pub enum Alvo {
    Tela(usize),
    Janela(isize),
}

/// item da lista de escolha
#[derive(serde::Serialize)]
pub struct Opcao {
    tipo: &'static str,
    id: isize,
    titulo: String,
    /// programa dono da janela (nome do .exe) ou descrição da tela
    detalhe: String,
    /// caminho do .exe (a interface busca o ícone)
    exe: Option<String>,
    minimizada: bool,
}

/// telas e janelas que dá para gravar (as do próprio Hub ficam de fora)
pub fn opcoes() -> Vec<Opcao> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    use windows::Win32::UI::WindowsAndMessaging::IsIconic;
    let mut lista = Vec::new();
    // id = posição na lista do Windows, contando de 1 (o que Monitor::from_index espera)
    let principal = Monitor::primary().ok().and_then(|m| m.device_name().ok());
    for (n, m) in Monitor::enumerate().unwrap_or_default().into_iter().enumerate() {
        let (i, w, h) = (n + 1, m.width().unwrap_or(0), m.height().unwrap_or(0));
        let eh_principal = principal.is_some() && m.device_name().ok() == principal;
        let nome = m.name().ok().filter(|x| !x.trim().is_empty());
        lista.push(Opcao {
            tipo: "tela", id: i as isize,
            titulo: if eh_principal { format!("Tela {i} (principal)") } else { format!("Tela {i}") },
            detalhe: nome.map_or(format!("{w} × {h}"), |x| format!("{x} · {w} × {h}")), exe: None, minimizada: false,
        });
    }
    let meu = std::process::id();
    for w in Window::enumerate().unwrap_or_default() {
        let titulo = w.title().unwrap_or_default();
        if titulo.trim().is_empty() || !w.is_valid() || w.process_id().map_or(true, |p| p == meu) { continue; }
        let h = HWND(w.as_raw_hwnd());
        // janela "escondida" pelo Windows (app suspenso, outra área de trabalho virtual): não aparece na tela
        let mut oculta = 0u32;
        unsafe { let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut oculta as *mut _ as *mut _, 4); }
        if oculta != 0 { continue; }
        let exe = w.process_id().ok().and_then(crate::jogo::exe_do_pid);
        // nome do programa ("Google Chrome"); sem descrição no .exe, o nome do arquivo
        // apps da Loja (Calculadora, Fotos) moram dentro do ApplicationFrameHost
        let loja = exe.as_deref().is_some_and(|e| e.to_lowercase().ends_with("applicationframehost.exe"));
        let detalhe = if loja { Some("App do Windows".to_string()) } else { None }
            .or_else(|| exe.as_deref().and_then(crate::extras::descricao))
            .or_else(|| exe.as_deref().and_then(|e| e.rsplit('\\').next()).map(|e| e.trim_end_matches(".exe").to_string()))
            .unwrap_or_default();
        lista.push(Opcao { tipo: "janela", id: h.0 as isize, titulo, detalhe, exe, minimizada: unsafe { IsIconic(h).as_bool() } });
    }
    lista
}

/// começa (ou, se já estiver gravando, para). Sem alvo (tecla de atalho): a janela da frente
pub fn alternar(app: AppHandle, alvo: Option<Alvo>) {
    if gravando() { return parar(app); }
    let op = OPCOES.lock().map(|g| *g).unwrap_or(Opcoes { som: true, fps: 60 });
    if PREPARANDO.swap(true, Relaxed) { return; }
    std::thread::spawn(move || {
        if let Err(e) = comecar(&app, alvo, op) {
            let _ = app.emit("gravacao", serde_json::json!({ "estado": "erro", "erro": e }));
        }
        PREPARANDO.store(false, Relaxed);
    });
}

pub fn parar(_app: AppHandle) {
    std::thread::spawn(move || {
        let Some(a) = ATUAL.lock().ok().and_then(|mut g| g.take()) else { return };
        let _ = a.controle.stop(); // espera a thread da captura sair: nenhum quadro chega depois disto
        concluir(&a.p);
    });
}

fn comecar(app: &AppHandle, alvo: Option<Alvo>, op: Opcoes) -> Result<(), String> {
    // a gravação anterior pode ter acabado sozinha (janela fechada): solta o controle dela
    if let Ok(mut g) = ATUAL.lock() { if let Some(a) = g.take() { let _ = a.controle.stop(); } }
    let janela = match alvo {
        Some(Alvo::Tela(i)) => {
            let m = Monitor::from_index(i).map_err(|_| "essa tela não está mais conectada".to_string())?;
            let (lar, alt) = (m.width().unwrap_or(1920) as i32, m.height().unwrap_or(1080) as i32);
            return rodar(app, m, lar, alt, format!("Tela {i}"), op);
        }
        Some(Alvo::Janela(h)) => {
            let w = Window::from_raw_hwnd(h as *mut _);
            if !w.is_valid() { return Err("essa janela foi fechada".into()); }
            // minimizada não manda imagem: volta ao tamanho normal
            unsafe {
                use windows::Win32::UI::WindowsAndMessaging::*;
                let hw = windows::Win32::Foundation::HWND(h as *mut _);
                if IsIconic(hw).as_bool() { let _ = ShowWindow(hw, SW_RESTORE); std::thread::sleep(Duration::from_millis(300)); }
            }
            Some(w)
        }
        // tecla: a janela da frente, se não for o próprio Hub
        None => Window::foreground().ok().filter(|w| w.is_valid() && w.process_id().map_or(false, |p| p != std::process::id())),
    };
    match janela {
        Some(w) => {
            let (lar, alt) = tamanho(Window::from_raw_hwnd(w.as_raw_hwnd())).unwrap_or((w.width().unwrap_or(1280), w.height().unwrap_or(720)));
            let nome = w.title().unwrap_or_default();
            rodar(app, w, lar, alt, nome, op)
        }
        None => {
            let m = Monitor::primary().map_err(|e| e.to_string())?;
            let (lar, alt) = (m.width().unwrap_or(1920) as i32, m.height().unwrap_or(1080) as i32);
            rodar(app, m, lar, alt, "Tela inteira".into(), op)
        }
    }
}

/// tamanho do quadro que o Windows entrega (o retângulo da janela inclui bordas invisíveis e não serve):
/// vídeo do tamanho exato do quadro evita o caminho de cópia com moldura do codificador
fn tamanho<T: TryInto<GraphicsCaptureItemType>>(alvo: T) -> Option<(i32, i32)> {
    let (GraphicsCaptureItemType::Window((i, _)) | GraphicsCaptureItemType::Monitor((i, _)) | GraphicsCaptureItemType::Unknown((i, _))) = alvo.try_into().ok()?;
    i.Size().ok().map(|t| (t.Width, t.Height))
}

fn rodar<T>(app: &AppHandle, item: T, w: i32, h: i32, nome: String, op: Opcoes) -> Result<(), String>
where
    T: TryInto<GraphicsCaptureItemType> + Send + 'static,
{

    let caminho = arquivo_novo(app, &nome)?;
    let p = Arc::new(Partilha { encoder: Mutex::new(None), app: app.clone(), caminho: caminho.clone(), inicio: Instant::now(), parar_som: AtomicBool::new(false) });
    let com_som = op.som && som::comecar(p.clone());

    // H.264 pede lados pares; a taxa fica em ~0,1 bit por pixel por quadro (1080p a 60 ≈ 12 Mb/s)
    let (w, h) = ((w.max(2) as u32) & !1, (h.max(2) as u32) & !1);
    let fps = if op.fps >= 50 { 60 } else { 30 };
    let taxa = ((w as u64 * h as u64 * fps as u64) / 10).clamp(4_000_000, 40_000_000) as u32;
    let video = VideoSettingsBuilder::new(w, h).sub_type(VideoSettingsSubType::H264).bitrate(taxa).frame_rate(fps);
    let audio = AudioSettingsBuilder::default().disabled(!com_som);
    let enc = VideoEncoder::new(video, audio, ContainerSettingsBuilder::default(), &caminho).map_err(|e| {
        p.parar_som.store(true, Relaxed);
        format!("o codificador de vídeo não abriu ({e})")
    })?;
    if let Ok(mut g) = p.encoder.lock() { *g = Some(enc); }

    // sem isto, monitor de 144 Hz manda 144 quadros por segundo para um vídeo de 60
    let intervalo = if GraphicsCaptureApi::is_minimum_update_interval_supported().unwrap_or(false) {
        MinimumUpdateIntervalSettings::Custom(Duration::from_micros(1_000_000 / fps as u64))
    } else {
        MinimumUpdateIntervalSettings::Default
    };
    let settings = Settings::new(item, CursorCaptureSettings::Default, DrawBorderSettings::Default, SecondaryWindowSettings::Default,
        intervalo, DirtyRegionSettings::Default, ColorFormat::Bgra8, p.clone());
    let controle = match Gravador::start_free_threaded(settings) {
        Ok(c) => c,
        Err(e) => {
            p.parar_som.store(true, Relaxed);
            if let Ok(mut g) = p.encoder.lock() { if let Some(e) = g.take() { let _ = e.finish(); } }
            let _ = std::fs::remove_file(&caminho);
            return Err(format!("o Windows não deixou gravar essa janela ({e})"));
        }
    };
    if let Ok(mut g) = ATUAL.lock() { *g = Some(Atual { controle, p }); }
    let _ = app.emit("gravacao", serde_json::json!({ "estado": "gravando", "nome": nome, "som": com_som }));
    Ok(())
}

/// fecha o arquivo e avisa a interface; roda uma vez só (parar pela tecla e janela fechada podem chegar juntos)
fn concluir(p: &Partilha) {
    p.parar_som.store(true, Relaxed);
    let Some(enc) = p.encoder.lock().ok().and_then(|mut g| g.take()) else { return };
    let segundos = p.inicio.elapsed().as_secs();
    // o fechamento do MP4 roda à parte: se a Media Foundation travar, a interface não fica presa em "gravando"
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || { let _ = tx.send(enc.finish().map_err(|e| e.to_string())); });
    let _ = match rx.recv_timeout(Duration::from_secs(20)) {
        Ok(Ok(())) => p.app.emit("gravacao", serde_json::json!({ "estado": "salvo", "caminho": p.caminho, "segundos": segundos })),
        Ok(Err(e)) => p.app.emit("gravacao", serde_json::json!({ "estado": "erro", "erro": format!("o vídeo não fechou direito ({e})") })),
        Err(_) => p.app.emit("gravacao", serde_json::json!({ "estado": "erro", "erro": "o Windows não terminou de salvar o vídeo" })),
    };
}

struct Gravador {
    p: Arc<Partilha>,
}


impl GraphicsCaptureApiHandler for Gravador {
    type Flags = Arc<Partilha>;
    type Error = Erro;

    fn new(ctx: Context<Self::Flags>) -> Result<Self, Self::Error> {
        Ok(Self { p: ctx.flags })
    }

    fn on_frame_arrived(&mut self, frame: &mut Frame, _: InternalCaptureControl) -> Result<(), Self::Error> {
        if let Ok(mut g) = self.p.encoder.lock() {
            if let Some(e) = g.as_mut() { e.send_frame(frame)?; }
        }
        Ok(())
    }

    /// a janela gravada fechou: o vídeo termina ali
    fn on_closed(&mut self) -> Result<(), Self::Error> {
        concluir(&self.p);
        Ok(())
    }
}

/// Vídeos\Hub Home\Gravação 2026-12-20 18-40-12 - Nome da janela.mp4
fn arquivo_novo(app: &AppHandle, nome: &str) -> Result<PathBuf, String> {
    let base = app.path().video_dir().map_err(|e| e.to_string())?.join("Hub Home");
    std::fs::create_dir_all(&base).map_err(|e| format!("não deu para criar a pasta de vídeos ({e})"))?;
    let limpo: String = nome.chars().filter(|c| !r#"\/:*?"<>|"#.contains(*c) && !c.is_control()).take(48).collect();
    let limpo = limpo.trim();
    let arq = if limpo.is_empty() { format!("Gravação {}.mp4", agora()) } else { format!("Gravação {} - {limpo}.mp4", agora()) };
    Ok(base.join(arq))
}

/// data e hora local no formato do nome do arquivo
fn agora() -> String {
    #[cfg(windows)]
    {
        let t = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
        return format!("{:04}-{:02}-{:02} {:02}-{:02}-{:02}", t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond);
    }
    #[allow(unreachable_code)]
    String::from("agora")
}

/// som do PC (loopback do dispositivo de saída padrão)
mod som {
    use super::Partilha;
    use std::sync::atomic::Ordering::Relaxed;
    use std::sync::{mpsc, Arc};
    use std::time::{Duration, Instant};
    use windows::Win32::Media::Audio::*;
    use windows::Win32::System::Com::*;

    const TAXA: u64 = 48_000;
    /// 2 canais × 16 bits
    const QUADRO: usize = 4;

    /// abre o loopback numa thread própria; devolve se deu certo (sem som, a gravação segue só com vídeo)
    pub fn comecar(p: Arc<Partilha>) -> bool {
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            match abrir() {
                Ok((cliente, captura)) => { let _ = tx.send(true); laco(&p, &cliente, &captura); let _ = cliente.Stop(); }
                Err(_) => { let _ = tx.send(false); }
            }
            CoUninitialize();
        });
        rx.recv_timeout(Duration::from_secs(3)).unwrap_or(false)
    }

    unsafe fn abrir() -> windows::core::Result<(IAudioClient, IAudioCaptureClient)> {
        let lista: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let saida = lista.GetDefaultAudioEndpoint(eRender, eConsole)?;
        let cliente: IAudioClient = saida.Activate::<IAudioClient>(CLSCTX_ALL, None)?;
        // o Windows converte do formato do dispositivo (geralmente float 32 bits) para PCM 16 bits a 48 kHz
        let formato = WAVEFORMATEX {
            wFormatTag: WAVE_FORMAT_PCM as u16,
            nChannels: 2,
            nSamplesPerSec: TAXA as u32,
            nAvgBytesPerSec: TAXA as u32 * QUADRO as u32,
            nBlockAlign: QUADRO as u16,
            wBitsPerSample: 16,
            cbSize: 0,
        };
        let bandeiras = AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
        cliente.Initialize(AUDCLNT_SHAREMODE_SHARED, bandeiras, 1_000_000, 0, &formato, None)?; // buffer de 100 ms
        let captura: IAudioCaptureClient = cliente.GetService()?;
        cliente.Start()?;
        Ok((cliente, captura))
    }

    /// a cada 10 ms passa o que chegou para o codificador; o relógio do som começa quando o codificador existe
    unsafe fn laco(p: &Partilha, _cliente: &IAudioClient, captura: &IAudioCaptureClient) {
        let mut inicio: Option<Instant> = None;
        let mut enviados: u64 = 0;
        while !p.parar_som.load(Relaxed) {
            std::thread::sleep(Duration::from_millis(10));
            let mut lote: Vec<u8> = Vec::new();
            while captura.GetNextPacketSize().unwrap_or(0) > 0 {
                let (mut dados, mut quadros, mut bandeiras) = (std::ptr::null_mut(), 0u32, 0u32);
                if captura.GetBuffer(&mut dados, &mut quadros, &mut bandeiras, None, None).is_err() { break; }
                let bytes = quadros as usize * QUADRO;
                if bandeiras & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0 || dados.is_null() {
                    lote.resize(lote.len() + bytes, 0);
                } else {
                    lote.extend_from_slice(std::slice::from_raw_parts(dados, bytes));
                }
                let _ = captura.ReleaseBuffer(quadros);
            }
            let Ok(mut g) = p.encoder.lock() else { break };
            let Some(enc) = g.as_mut() else { continue }; // codificador ainda subindo: descarta
            let t0 = *inicio.get_or_insert_with(Instant::now);
            // nada tocando: completa com silêncio até 150 ms atrás do relógio
            let esperado = t0.elapsed().as_micros() as u64 * TAXA / 1_000_000;
            let (tem, falta) = (enviados + (lote.len() / QUADRO) as u64, 0u64);
            let falta = if esperado > tem + TAXA * 15 / 100 { esperado - tem } else { falta };
            lote.resize(lote.len() + falta as usize * QUADRO, 0);
            if lote.is_empty() { continue; }
            if enc.send_audio_buffer(&lote, 0).is_err() { break; }
            enviados += (lote.len() / QUADRO) as u64;
        }
    }
}
