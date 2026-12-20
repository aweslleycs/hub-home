//! Histórico da área de transferência (página "Copiados").
//!
//! Uma janela só de mensagens, numa thread própria, recebe `WM_CLIPBOARDUPDATE` a cada cópia (e lê 150 ms depois,
//! quando quem copiou já terminou): nada de varredura periódica. Texto vai direto para a interface; imagem (print) vira PNG na pasta de dados do Hub e a interface
//! recebe o caminho. O que o próprio Hub copia não volta para o histórico.
//!
//! Privacidade: gerenciadores de senha marcam o que copiam com `ExcludeClipboardContentFromMonitorProcessing`,
//! `CanIncludeInClipboardHistory = 0` ou `Clipboard Viewer Ignore` (as mesmas marcas que o histórico do Windows
//! respeita); essas cópias são ignoradas. A pessoa também pode desligar o recurso em Configurações.
//!
//! "Colar" devolve o foco à última janela de outro programa que esteve na frente (acompanhada por um gancho de
//! evento do Windows, sem custo enquanto nada muda) e manda Ctrl + V.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, AtomicU64, Ordering::Relaxed};
use std::sync::OnceLock;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use windows::core::w;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Gdi::BITMAPINFOHEADER;
use windows::Win32::System::DataExchange::*;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Memory::*;
use windows::Win32::System::Ole::{CF_DIB, CF_UNICODETEXT};
use windows::Win32::UI::Accessibility::{SetWinEventHook, HWINEVENTHOOK};
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::*;

static APP: OnceLock<AppHandle> = OnceLock::new();
static ATIVO: AtomicBool = AtomicBool::new(true);
/// janela de mensagens (dona do que o Hub põe na área de transferência)
static JANELA: AtomicIsize = AtomicIsize::new(0);
/// número de sequência da última cópia feita pelo próprio Hub
static PROPRIA: AtomicU32 = AtomicU32::new(0);
/// última janela de outro programa que esteve na frente
static ANTERIOR: AtomicIsize = AtomicIsize::new(0);
/// impressão digital do último print: alguns programas avisam a mesma imagem duas ou três vezes seguidas
static ULTIMA_IMAGEM: AtomicU64 = AtomicU64::new(0);

/// texto maior que isto é cortado (um livro colado não precisa ir inteiro para o histórico)
const MAX_TEXTO: usize = 100_000;
/// prints acima disto (≈ 8K) são ignorados
const MAX_PIXELS: u64 = 40_000_000;

pub fn iniciar(app: AppHandle) {
    if APP.set(app).is_err() { return; }
    std::thread::spawn(|| unsafe { laco() });
}

pub fn ligar(ativo: bool) {
    ATIVO.store(ativo, Relaxed);
}

fn pasta() -> Option<PathBuf> {
    let p = APP.get()?.path().app_data_dir().ok()?.join("copiados");
    std::fs::create_dir_all(&p).ok()?;
    Some(p)
}

unsafe fn laco() {
    let Ok(modulo) = GetModuleHandleW(None) else { return };
    let classe = w!("HubHomeCopiados");
    let wc = WNDCLASSW { lpfnWndProc: Some(mensagens), hInstance: modulo.into(), lpszClassName: classe, ..Default::default() };
    RegisterClassW(&wc);
    let Ok(h) = CreateWindowExW(WINDOW_EX_STYLE(0), classe, w!(""), WINDOW_STYLE(0), 0, 0, 0, 0, Some(HWND_MESSAGE), None, Some(wc.hInstance), None) else { return };
    JANELA.store(h.0 as isize, Relaxed);
    let _ = AddClipboardFormatListener(h);
    // janelas do próprio Hub ficam de fora: "anterior" é sempre outro programa
    let _ = SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, None, Some(frente), 0, 0, WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS);
    let mut msg = MSG::default();
    while GetMessageW(&mut msg, None, 0, 0).as_bool() {
        DispatchMessageW(&msg);
    }
}

unsafe extern "system" fn frente(_: HWINEVENTHOOK, _: u32, h: HWND, objeto: i32, _: i32, _: u32, _: u32) {
    if objeto == OBJID_WINDOW.0 && !h.0.is_null() { ANTERIOR.store(h.0 as isize, Relaxed); }
}

/// espera curta depois do aviso: quem copia pode ainda estar gravando outros formatos (ler no meio atrapalha o
/// programa e gera avisos repetidos); cada aviso novo reinicia a espera
const ESPERA_MS: u32 = 150;
const TIMER_LER: usize = 1;

unsafe extern "system" fn mensagens(h: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    if msg == WM_CLIPBOARDUPDATE {
        if ATIVO.load(Relaxed) { SetTimer(Some(h), TIMER_LER, ESPERA_MS, None); }
        return LRESULT(0);
    }
    if msg == WM_TIMER && w.0 == TIMER_LER {
        let _ = KillTimer(Some(h), TIMER_LER);
        ler(h);
        return LRESULT(0);
    }
    DefWindowProcW(h, msg, w, l)
}

/// abre a área de transferência; outro programa pode estar com ela por alguns milissegundos
unsafe fn abrir(h: HWND) -> bool {
    for _ in 0..6 {
        if OpenClipboard(Some(h)).is_ok() { return true; }
        std::thread::sleep(Duration::from_millis(15));
    }
    false
}

enum Copiado {
    Texto(String),
    Imagem(Vec<u8>),
}

unsafe fn ler(h: HWND) {
    let seq = GetClipboardSequenceNumber();
    if seq == PROPRIA.load(Relaxed) { return; }
    let tem = |f: u32| IsClipboardFormatAvailable(f).is_ok();
    if tem(RegisterClipboardFormatW(w!("ExcludeClipboardContentFromMonitorProcessing"))) || tem(RegisterClipboardFormatW(w!("Clipboard Viewer Ignore"))) {
        return;
    }
    if !abrir(h) { return; }
    let copiado = (|| {
        let pode = RegisterClipboardFormatW(w!("CanIncludeInClipboardHistory"));
        if tem(pode) {
            if let Some(b) = bytes(pode) { if b.len() >= 4 && u32::from_le_bytes([b[0], b[1], b[2], b[3]]) == 0 { return None; } }
        }
        if tem(CF_UNICODETEXT.0 as u32) {
            let b = bytes(CF_UNICODETEXT.0 as u32)?;
            let u: Vec<u16> = b.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|&c| c != 0).take(MAX_TEXTO).collect();
            let t = String::from_utf16_lossy(&u);
            return (!t.trim().is_empty()).then_some(Copiado::Texto(t));
        }
        if tem(CF_DIB.0 as u32) { return bytes(CF_DIB.0 as u32).map(Copiado::Imagem); }
        None
    })();
    let _ = CloseClipboard();
    let Some(app) = APP.get() else { return };
    match copiado {
        Some(Copiado::Texto(t)) => {
            ULTIMA_IMAGEM.store(0, Relaxed);
            let _ = app.emit_to("ui", "area-copiado", serde_json::json!({ "tipo": "texto", "texto": t }));
        }
        // converter um print grande para PNG leva alguns décimos de segundo: fora da thread das mensagens
        Some(Copiado::Imagem(dib)) => {
            use std::hash::{Hash, Hasher};
            let mut hs = std::collections::hash_map::DefaultHasher::new();
            dib.hash(&mut hs);
            if ULTIMA_IMAGEM.swap(hs.finish(), Relaxed) == hs.finish() { return; }
            let app = app.clone();
            std::thread::spawn(move || {
                let Some(dir) = pasta() else { return };
                let arq = dir.join(format!("{seq}-{}.png", std::process::id()));
                if let Some((w, h)) = dib_para_png(&dib, &arq) {
                    let _ = app.emit_to("ui", "area-copiado", serde_json::json!({ "tipo": "imagem", "arquivo": arq, "w": w, "h": h }));
                }
            });
        }
        None => {}
    }
}

/// cópia dos bytes de um formato (com a área de transferência aberta)
unsafe fn bytes(formato: u32) -> Option<Vec<u8>> {
    let dado = GetClipboardData(formato).ok()?;
    let g = HGLOBAL(dado.0);
    let tam = GlobalSize(g);
    let p = GlobalLock(g) as *const u8;
    if p.is_null() || tam == 0 { return None; }
    let v = std::slice::from_raw_parts(p, tam).to_vec();
    let _ = GlobalUnlock(g);
    Some(v)
}

/// DIB de 24 ou 32 bits → PNG; devolve largura e altura
fn dib_para_png(dib: &[u8], destino: &Path) -> Option<(u32, u32)> {
    if dib.len() < std::mem::size_of::<BITMAPINFOHEADER>() { return None; }
    let cab: BITMAPINFOHEADER = unsafe { std::ptr::read_unaligned(dib.as_ptr() as *const _) };
    let bits = cab.biBitCount as usize;
    if bits != 24 && bits != 32 { return None; }
    let (w, h_bruto) = (cab.biWidth.unsigned_abs() as usize, cab.biHeight);
    let h = h_bruto.unsigned_abs() as usize;
    if w == 0 || h == 0 || (w * h) as u64 > MAX_PIXELS { return None; }
    // BI_BITFIELDS com cabeçalho de 40 bytes traz 3 máscaras depois dele
    let mut ini = cab.biSize as usize;
    if cab.biCompression == 3 && cab.biSize == 40 { ini += 12; }
    ini += cab.biClrUsed as usize * 4;
    let passo = (w * bits).div_ceil(32) * 4;
    if dib.len() < ini + passo * h { return None; }
    let px = &dib[ini..];
    let mut rgba = vec![0u8; w * h * 4];
    let mut alfa_util = false;
    for y in 0..h {
        // positivo = de baixo para cima
        let linha = if h_bruto > 0 { h - 1 - y } else { y };
        let origem = &px[linha * passo..linha * passo + w * bits / 8];
        for x in 0..w {
            let (o, d) = (x * bits / 8, (y * w + x) * 4);
            rgba[d] = origem[o + 2];
            rgba[d + 1] = origem[o + 1];
            rgba[d + 2] = origem[o];
            rgba[d + 3] = if bits == 32 { origem[o + 3] } else { 255 };
            alfa_util |= bits == 32 && origem[o + 3] != 0;
        }
    }
    // muitos programas mandam 32 bits com o alfa zerado: aí é opaco
    if !alfa_util { rgba.chunks_exact_mut(4).for_each(|p| p[3] = 255); }
    let arq = std::fs::File::create(destino).ok()?;
    let mut enc = png::Encoder::new(std::io::BufWriter::new(arq), w as u32, h as u32);
    enc.set_color(png::ColorType::Rgba);
    enc.set_depth(png::BitDepth::Eight);
    enc.set_compression(png::Compression::Fast);
    enc.write_header().ok()?.write_image_data(&rgba).ok()?;
    Some((w as u32, h as u32))
}

/// põe texto ou imagem (PNG do histórico) na área de transferência; com `colar`, devolve o foco ao programa
/// de antes e manda Ctrl + V
pub fn copiar(texto: Option<String>, arquivo: Option<String>, colar: bool) -> Result<(), String> {
    let h = HWND(JANELA.load(Relaxed) as *mut _);
    if h.0.is_null() { return Err("a área de transferência ainda não está pronta".into()); }
    let (png_bytes, dib) = match &arquivo {
        Some(a) => {
            let dentro = pasta().is_some_and(|p| Path::new(a).starts_with(p));
            if !dentro { return Err("arquivo fora da pasta do histórico".into()); }
            let b = std::fs::read(a).map_err(|_| "a imagem não existe mais".to_string())?;
            let dib = png_para_dib(&b).ok_or("a imagem não abriu")?;
            (Some(b), Some(dib))
        }
        None => (None, None),
    };
    unsafe {
        if !abrir(h) { return Err("outro programa está usando a área de transferência".into()); }
        let _ = EmptyClipboard();
        if let Some(t) = &texto {
            let u: Vec<u16> = t.encode_utf16().chain(std::iter::once(0)).collect();
            por(CF_UNICODETEXT.0 as u32, std::slice::from_raw_parts(u.as_ptr() as *const u8, u.len() * 2));
        }
        if let Some(d) = &dib { por(CF_DIB.0 as u32, d); }
        // quem entende PNG (navegador, Discord, editores) recebe com transparência
        if let Some(p) = &png_bytes { por(RegisterClipboardFormatW(w!("PNG")), p); }
        let _ = CloseClipboard();
        PROPRIA.store(GetClipboardSequenceNumber(), Relaxed);
    }
    if colar {
        let alvo = ANTERIOR.load(Relaxed);
        std::thread::spawn(move || unsafe {
            std::thread::sleep(Duration::from_millis(80));
            if alvo != 0 { let _ = SetForegroundWindow(HWND(alvo as *mut _)); }
            std::thread::sleep(Duration::from_millis(120));
            ctrl_v();
        });
    }
    Ok(())
}

unsafe fn por(formato: u32, dados: &[u8]) {
    let Ok(g) = GlobalAlloc(GMEM_MOVEABLE, dados.len()) else { return };
    let p = GlobalLock(g) as *mut u8;
    if p.is_null() { let _ = GlobalFree(Some(g)); return; }
    std::ptr::copy_nonoverlapping(dados.as_ptr(), p, dados.len());
    let _ = GlobalUnlock(g);
    // depois de entregue, a memória é da área de transferência
    if SetClipboardData(formato, Some(HANDLE(g.0))).is_err() { let _ = GlobalFree(Some(g)); }
}

/// PNG → DIB de 32 bits, de baixo para cima (o formato que todo programa aceita)
fn png_para_dib(png_bytes: &[u8]) -> Option<Vec<u8>> {
    let mut dec = png::Decoder::new(std::io::Cursor::new(png_bytes));
    dec.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16);
    let mut leitor = dec.read_info().ok()?;
    let mut buf = vec![0u8; leitor.output_buffer_size()];
    let info = leitor.next_frame(&mut buf).ok()?;
    let (w, h) = (info.width as usize, info.height as usize);
    let canais = match info.color_type { png::ColorType::Rgba => 4, png::ColorType::Rgb => 3, png::ColorType::GrayscaleAlpha => 2, _ => 1 };
    let cab = BITMAPINFOHEADER {
        biSize: 40, biWidth: w as i32, biHeight: h as i32, biPlanes: 1, biBitCount: 32, biCompression: 0,
        biSizeImage: (w * h * 4) as u32, ..Default::default()
    };
    let mut dib = Vec::with_capacity(40 + w * h * 4);
    dib.extend_from_slice(unsafe { std::slice::from_raw_parts(&cab as *const _ as *const u8, 40) });
    for y in (0..h).rev() {
        for x in 0..w {
            let o = (y * w + x) * canais;
            let (r, g, b, a) = match canais { 4 => (buf[o], buf[o + 1], buf[o + 2], buf[o + 3]), 3 => (buf[o], buf[o + 1], buf[o + 2], 255), 2 => (buf[o], buf[o], buf[o], buf[o + 1]), _ => (buf[o], buf[o], buf[o], 255) };
            dib.extend_from_slice(&[b, g, r, a]);
        }
    }
    Some(dib)
}

unsafe fn ctrl_v() {
    let tecla = |vk: VIRTUAL_KEY, solta: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, dwFlags: if solta { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) }, ..Default::default() } },
    };
    let seq = [tecla(VK_CONTROL, false), tecla(VK_V, false), tecla(VK_V, true), tecla(VK_CONTROL, true)];
    SendInput(&seq, std::mem::size_of::<INPUT>() as i32);
}

/// apaga uma imagem do histórico (só dentro da pasta do Hub)
pub fn apagar(arquivo: &str) {
    if pasta().is_some_and(|p| Path::new(arquivo).starts_with(p)) { let _ = std::fs::remove_file(arquivo); }
}
