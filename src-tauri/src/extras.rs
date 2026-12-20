// Hub Home: o que está tocando (controles de mídia do Windows), tempo de uso dos programas e integrações.
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

// ---------- mídia: o mesmo controle do Windows que aparece no volume (Spotify, YouTube no navegador...) ----------
#[derive(Serialize, Default)]
pub struct Midia {
    titulo: String,
    artista: String,
    app: String,
    tocando: bool,
    capa: Option<String>,
}

#[cfg(windows)]
pub(crate) fn com_mta<T: Send + 'static>(f: impl FnOnce() -> Option<T> + Send + 'static) -> Option<T> {
    std::thread::spawn(move || unsafe {
        use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let r = f();
        CoUninitialize();
        r
    })
    .join()
    .ok()
    .flatten()
}

#[cfg(windows)]
pub fn midia_info(com_capa: bool) -> Option<Midia> {
    com_mta(move || {
        use windows::Media::Control::{
            GlobalSystemMediaTransportControlsSessionManager as Gerente,
            GlobalSystemMediaTransportControlsSessionPlaybackStatus as Estado,
        };
        let g = Gerente::RequestAsync().ok()?.get().ok()?;
        let s = g.GetCurrentSession().ok()?;
        let p = s.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
        let titulo = p.Title().ok()?.to_string();
        if titulo.is_empty() { return None; }
        let tocando = s.GetPlaybackInfo().ok().and_then(|i| i.PlaybackStatus().ok()).map(|e| e == Estado::Playing).unwrap_or(false);
        let capa = if com_capa { p.Thumbnail().ok().and_then(|t| ler_imagem(&t)) } else { None };
        Some(Midia {
            titulo,
            artista: p.Artist().map(|a| a.to_string()).unwrap_or_default(),
            app: s.SourceAppUserModelId().map(|a| a.to_string()).unwrap_or_default(),
            tocando,
            capa,
        })
    })
}

#[cfg(windows)]
fn ler_imagem(r: &windows::Storage::Streams::IRandomAccessStreamReference) -> Option<String> {
    use base64::Engine;
    use windows::Storage::Streams::DataReader;
    let st = r.OpenReadAsync().ok()?.get().ok()?;
    let n = st.Size().ok()? as u32;
    if n == 0 { return None; }
    let leitor = DataReader::CreateDataReader(&st).ok()?;
    leitor.LoadAsync(n).ok()?.get().ok()?;
    let mut buf = vec![0u8; n as usize];
    leitor.ReadBytes(&mut buf).ok()?;
    let tipo = if buf.starts_with(&[0x89, b'P']) { "png" } else { "jpeg" };
    Some(format!("data:image/{tipo};base64,{}", base64::engine::general_purpose::STANDARD.encode(buf)))
}

#[cfg(windows)]
pub fn midia_acao(acao: String) -> bool {
    com_mta(move || {
        use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager as Gerente;
        let s = Gerente::RequestAsync().ok()?.get().ok()?.GetCurrentSession().ok()?;
        let op = match acao.as_str() {
            "tocar" => s.TryTogglePlayPauseAsync(),
            "proxima" => s.TrySkipNextAsync(),
            "anterior" => s.TrySkipPreviousAsync(),
            _ => return None,
        };
        op.ok()?.get().ok()
    })
    .unwrap_or(false)
}

#[cfg(not(windows))]
pub fn midia_info(_: bool) -> Option<Midia> { None }
#[cfg(not(windows))]
pub fn midia_acao(_: String) -> bool { false }

// ---------- tempo de uso: qual programa está em primeiro plano, a cada 15 s (só no seu PC) ----------
const IGNORAR: &[&str] = &[
    "explorer.exe", "hub-casa.exe", "hub-home.exe", "applicationframehost.exe", "lockapp.exe", "searchhost.exe", "shellexperiencehost.exe",
    "startmenuexperiencehost.exe", "textinputhost.exe", "searchapp.exe", "systemsettings.exe", "taskmgr.exe", "dwm.exe",
    "rundll32.exe", "consent.exe", "openwith.exe", "widgets.exe", "shellhost.exe",
];

#[derive(Serialize, Deserialize, Default)]
pub struct Uso {
    dia: u64,
    /// exe -> segundos (com esquecimento de 15% por dia, para valer o uso recente)
    segundos: HashMap<String, f64>,
    nomes: HashMap<String, String>,
}

pub struct EstadoUso {
    pub uso: Mutex<Uso>,
    arquivo: PathBuf,
}

#[derive(Serialize)]
pub struct Programa {
    exe: String,
    nome: String,
    minutos: u32,
    /// app da Microsoft Store (pasta WindowsApps): família do pacote, para abrir e pegar o ícone pelo AppID
    pacote: Option<String>,
}

/// C:\\Program Files\\WindowsApps\\5319275A.WhatsAppDesktop_2.24_x64__cv1g1gvanyjgm\\WhatsApp.Root.exe -> 5319275A.WhatsAppDesktop_cv1g1gvanyjgm
fn pacote_de(exe: &str) -> Option<String> {
    let i = exe.to_lowercase().find("\\windowsapps\\")?;
    let pasta = exe[i + 13..].split('\\').next()?;
    let partes: Vec<&str> = pasta.split('_').collect();
    (partes.len() >= 3).then(|| format!("{}_{}", partes[0], partes[partes.len() - 1]))
}

fn hoje() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() / 86_400).unwrap_or(0)
}

impl EstadoUso {
    pub fn abrir(pasta: &Path) -> Self {
        let arquivo = pasta.join("uso.json");
        let uso = fs::read_to_string(&arquivo).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        EstadoUso { uso: Mutex::new(uso), arquivo }
    }
    pub fn somar(&self, exe: &str, seg: f64) {
        let mut u = self.uso.lock().unwrap();
        let d = hoje();
        if u.dia != d {
            let dias = if u.dia == 0 { 0 } else { d.saturating_sub(u.dia).min(60) };
            let fator = 0.85f64.powi(dias as i32);
            u.segundos.values_mut().for_each(|v| *v *= fator);
            u.segundos.retain(|_, v| *v > 30.0);
            u.dia = d;
        }
        *u.segundos.entry(exe.to_string()).or_default() += seg;
        if !u.nomes.contains_key(exe) {
            let nome = descricao(exe).unwrap_or_else(|| nome_do_exe(exe));
            u.nomes.insert(exe.to_string(), nome);
        }
    }
    pub fn salvar(&self) {
        let u = self.uso.lock().unwrap();
        if let Ok(t) = serde_json::to_string(&*u) { let _ = fs::write(&self.arquivo, t); }
    }
    pub fn mais_usados(&self, n: usize) -> Vec<Programa> {
        let u = self.uso.lock().unwrap();
        let mut v: Vec<_> = u.segundos.iter().filter(|(exe, _)| Path::new(exe).exists()).collect();
        v.sort_by(|a, b| b.1.partial_cmp(a.1).unwrap_or(std::cmp::Ordering::Equal));
        v.into_iter().take(n).map(|(exe, s)| Programa {
            exe: exe.clone(),
            nome: limpar_nome(&u.nomes.get(exe).cloned().unwrap_or_else(|| nome_do_exe(exe))),
            minutos: (*s / 60.0).round() as u32,
            pacote: pacote_de(exe),
        }).collect()
    }
}

/// "WhatsApp.Root" -> "WhatsApp"
fn limpar_nome(n: &str) -> String {
    let n = n.trim();
    let n = n.strip_suffix(".exe").unwrap_or(n);
    n.strip_suffix(".Root").unwrap_or(n).to_string()
}

fn nome_do_exe(exe: &str) -> String {
    let s = Path::new(exe).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let mut c = s.chars();
    c.next().map(|p| p.to_uppercase().collect::<String>() + c.as_str()).unwrap_or(s)
}

/// nome bonito do programa (FileDescription do .exe), ex.: "Google Chrome" em vez de "chrome"
#[cfg(windows)]
pub fn descricao(exe: &str) -> Option<String> {
    use windows::core::HSTRING;
    use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
    unsafe {
        let w = HSTRING::from(exe);
        let tam = GetFileVersionInfoSizeW(&w, None);
        if tam == 0 { return None; }
        let mut buf = vec![0u8; tam as usize];
        GetFileVersionInfoW(&w, None, tam, buf.as_mut_ptr() as *mut _).ok()?;
        let mut p: *mut core::ffi::c_void = std::ptr::null_mut();
        let mut l = 0u32;
        if !VerQueryValueW(buf.as_ptr() as *const _, &HSTRING::from("\\VarFileInfo\\Translation"), &mut p, &mut l).as_bool() || l < 4 { return None; }
        let t = p as *const u16;
        let chave = HSTRING::from(format!("\\StringFileInfo\\{:04x}{:04x}\\FileDescription", *t, *t.add(1)));
        if !VerQueryValueW(buf.as_ptr() as *const _, &chave, &mut p, &mut l).as_bool() || l <= 1 { return None; }
        let s = String::from_utf16_lossy(std::slice::from_raw_parts(p as *const u16, l as usize)).trim_end_matches('\0').trim().to_string();
        (!s.is_empty() && s.len() < 60).then_some(s)
    }
}
#[cfg(not(windows))]
pub fn descricao(_: &str) -> Option<String> { None }

#[cfg(windows)]
pub fn em_foco() -> Option<String> {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    unsafe {
        // parado há mais de 3 min (e sem jogo em tela cheia contando à toa): não conta
        let mut li = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        if GetLastInputInfo(&mut li).as_bool() && GetTickCount().wrapping_sub(li.dwTime) > 180_000 { return None; }
        let h = GetForegroundWindow();
        if h.0.is_null() { return None; }
        let mut pid = 0u32;
        GetWindowThreadProcessId(h, Some(&mut pid));
        let proc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut n = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(proc, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut n).is_ok();
        let _ = CloseHandle(proc);
        if !ok { return None; }
        let exe = String::from_utf16_lossy(&buf[..n as usize]);
        let arquivo = Path::new(&exe).file_name()?.to_string_lossy().to_lowercase();
        if IGNORAR.contains(&arquivo.as_str()) || exe.to_lowercase().contains("\\windows\\system32\\") { return None; }
        Some(exe)
    }
}
#[cfg(not(windows))]
pub fn em_foco() -> Option<String> { None }

// ---------- Integrações: cada pessoa conecta os apps dela (Notion, webhook, Discord, Slack, Telegram, ntfy) ----------
// O que é secreto (token, endereço de webhook) fica no Gerenciador de Credenciais do Windows, um item por integração;
// a interface nunca lê de volta, só pergunta se existe. O resto (nome, tipo, página, chat) fica no atalhos.json.
const COFRE: &str = "HubCasa";

fn entrada(id: &str) -> Result<keyring::Entry, String> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') { return Err("integração inválida".into()); }
    keyring::Entry::new(COFRE, &format!("int-{id}")).map_err(|e| e.to_string())
}

/// Some(mapa) grava (mapa vazio apaga); None só responde se há credencial guardada.
pub fn integracao_segredo(id: &str, segredos: Option<serde_json::Map<String, serde_json::Value>>) -> Result<bool, String> {
    let e = entrada(id)?;
    match segredos {
        Some(m) if m.values().any(|v| v.as_str().is_some_and(|s| !s.trim().is_empty())) => {
            e.set_password(&serde_json::Value::Object(m).to_string()).map(|_| true).map_err(|e| e.to_string())
        }
        Some(_) => { let _ = e.delete_credential(); Ok(false) }
        None => Ok(e.get_password().is_ok()),
    }
}

fn texto(v: &serde_json::Value, k: &str) -> String { v.get(k).and_then(|x| x.as_str()).unwrap_or("").trim().to_string() }
fn cortar(s: &str, n: usize) -> String { s.chars().take(n).collect() }
fn https(url: &str) -> Result<&str, String> {
    if url.starts_with("https://") || url.starts_with("http://") { Ok(url) } else { Err("o endereço precisa começar com https://".into()) }
}

fn id_pagina(link: &str) -> Option<String> {
    let hex: String = link.split('?').next()?.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    (hex.len() >= 32).then(|| hex[hex.len() - 32..].to_string())
}

/// Envia um evento ("nota", "aviso", "acao" ou "teste") para a integração.
pub fn integracao_enviar(id: &str, tipo: &str, publico: &serde_json::Value, evento: &str, titulo: &str, corpo: &str, quando: &str) -> Result<(), String> {
    let sec: serde_json::Value = entrada(id)?.get_password().ok()
        .and_then(|s| serde_json::from_str(&s).ok()).ok_or("falta a credencial desta integração: remova e adicione de novo")?;
    let agente = ureq::AgentBuilder::new().timeout(std::time::Duration::from_secs(15)).build();
    let junto = if corpo.is_empty() { titulo.to_string() } else { format!("{titulo}\n{corpo}") };
    let r = match tipo {
        "notion" => {
            let pid = id_pagina(&texto(publico, "pagina")).ok_or("link da página do Notion inválido")?;
            let mut blocos = vec![serde_json::json!({ "object": "block", "type": "heading_3",
                "heading_3": { "rich_text": [{ "type": "text", "text": { "content": cortar(titulo, 1900) } }] } })];
            let chars: Vec<char> = corpo.chars().collect();
            for pedaco in chars.chunks(1900) { // o Notion aceita até 2000 caracteres por trecho
                blocos.push(serde_json::json!({ "object": "block", "type": "paragraph",
                    "paragraph": { "rich_text": [{ "type": "text", "text": { "content": pedaco.iter().collect::<String>() } }] } }));
            }
            agente.patch(&format!("https://api.notion.com/v1/blocks/{pid}/children"))
                .set("Authorization", &format!("Bearer {}", texto(&sec, "token")))
                .set("Notion-Version", "2022-06-28")
                .send_json(serde_json::json!({ "children": blocos }))
        }
        "discord" => agente.post(https(&texto(&sec, "url"))?)
            .send_json(serde_json::json!({ "username": "Hub Home", "content": cortar(&format!("**{titulo}**\n{corpo}"), 2000) })),
        "slack" => agente.post(https(&texto(&sec, "url"))?)
            .send_json(serde_json::json!({ "text": cortar(&format!("*{titulo}*\n{corpo}"), 3900) })),
        "telegram" => agente.post(&format!("https://api.telegram.org/bot{}/sendMessage", texto(&sec, "token")))
            .send_json(serde_json::json!({ "chat_id": texto(publico, "chat"), "text": cortar(&junto, 4000) })),
        "ntfy" => {
            // https://ntfy.sh/meu-topico → publica em JSON na raiz do servidor (aceita acentos no título)
            let url = texto(&sec, "url");
            let (servidor, topico) = https(&url)?.trim_end_matches('/').rsplit_once('/').ok_or("endereço do ntfy inválido")?;
            let mut req = agente.post(servidor);
            let token = texto(&sec, "token");
            if !token.is_empty() { req = req.set("Authorization", &format!("Bearer {token}")); }
            req.send_json(serde_json::json!({ "topic": topico, "title": titulo, "message": if corpo.is_empty() { titulo } else { corpo } }))
        }
        "webhook" => {
            let mut req = agente.post(https(&texto(&sec, "url"))?);
            let token = texto(&sec, "token");
            if !token.is_empty() { req = req.set("Authorization", &format!("Bearer {token}")); }
            req.send_json(serde_json::json!({ "origem": "Hub Home", "evento": evento, "titulo": titulo, "texto": corpo, "quando": quando }))
        }
        _ => return Err("tipo de integração desconhecido".into()),
    };
    r.map(|_| ()).map_err(|e| match e {
        ureq::Error::Status(401 | 403, _) => "credencial recusada: confira o token".into(),
        ureq::Error::Status(404, _) if tipo == "notion" => "página não encontrada: compartilhe a página com a sua integração no Notion".into(),
        ureq::Error::Status(404, _) => "endereço não encontrado".into(),
        ureq::Error::Status(400, r) => format!("pedido recusado: {}", cortar(&r.into_string().unwrap_or_default(), 160)),
        ureq::Error::Status(c, _) => format!("o serviço respondeu {c}"),
        ureq::Error::Transport(t) => format!("sem conexão: {t}"),
    })
}
