//! Organizador de downloads: separa os arquivos soltos da pasta Downloads em subpastas por tipo
//! (Imagens, Documentos, Instaladores...), conforme as regras que vêm da interface.
//!
//! Regras de segurança: só mexe em arquivos do primeiro nível; ignora downloads em andamento (.crdownload, .part...),
//! arquivos ocultos e arquivos mexidos no último minuto; nunca sobrescreve (renomeia para "nome (2).ext"); e devolve
//! cada movimento para a interface guardar no histórico, de onde ele pode ser desfeito.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::Mutex;
use std::time::{Duration, SystemTime};
use tauri::{AppHandle, Emitter};

/// arquivo modificado há menos que isto pode ainda estar sendo gravado
const IDADE_MINIMA: Duration = Duration::from_secs(60);
/// extensões de download em andamento dos navegadores e gerenciadores
const PARCIAIS: [&str; 7] = ["crdownload", "part", "partial", "download", "opdownload", "tmp", "!ut"];

static AUTOMATICO: AtomicBool = AtomicBool::new(false);
static REGRAS: Mutex<Vec<Regra>> = Mutex::new(Vec::new());

/// uma subpasta e as extensões (sem ponto, minúsculas) que vão para ela
#[derive(serde::Deserialize, Clone)]
pub struct Regra {
    pub pasta: String,
    pub exts: Vec<String>,
}

#[derive(serde::Deserialize)]
pub struct Config {
    /// organizar sozinho, a cada meio minuto
    pub automatico: bool,
    pub regras: Vec<Regra>,
}

/// um arquivo movido (caminhos completos), para o histórico e para desfazer
#[derive(serde::Serialize, serde::Deserialize, Clone)]
pub struct Movido {
    pub de: String,
    pub para: String,
}

pub fn configurar(c: Config) {
    AUTOMATICO.store(c.automatico, Relaxed);
    if let Ok(mut r) = REGRAS.lock() { *r = c.regras; }
}

/// a pasta Downloads do usuário (a de verdade, mesmo se ela foi mudada de lugar)
pub fn pasta() -> PathBuf {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::System::Com::CoTaskMemFree;
        use windows::Win32::UI::Shell::{FOLDERID_Downloads, SHGetKnownFolderPath, KF_FLAG_DEFAULT};
        if let Ok(p) = SHGetKnownFolderPath(&FOLDERID_Downloads, KF_FLAG_DEFAULT, None) {
            let s = p.to_string().unwrap_or_default();
            CoTaskMemFree(Some(p.0 as _));
            if !s.is_empty() { return PathBuf::from(s); }
        }
    }
    PathBuf::from(std::env::var("USERPROFILE").unwrap_or_default()).join("Downloads")
}

/// organiza agora; devolve o que foi movido
pub fn organizar() -> Vec<Movido> {
    let regras = REGRAS.lock().map(|r| r.clone()).unwrap_or_default();
    organizar_em(&pasta(), &regras)
}

/// o organizador em si, para qualquer pasta (os testes usam uma pasta temporária)
fn organizar_em(base: &Path, regras: &[Regra]) -> Vec<Movido> {
    let Ok(itens) = std::fs::read_dir(base) else { return Vec::new() };
    let agora = SystemTime::now();
    let mut movidos = Vec::new();
    for e in itens.flatten() {
        let caminho = e.path();
        let Ok(meta) = e.metadata() else { continue };
        if !meta.is_file() || oculto(&meta) { continue; }
        let nome = e.file_name().to_string_lossy().to_string();
        if nome.starts_with('.') || nome.starts_with("~$") || nome.eq_ignore_ascii_case("desktop.ini") { continue; }
        let ext = caminho.extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
        if PARCIAIS.contains(&ext.as_str()) { continue; }
        if meta.modified().ok().and_then(|m| agora.duration_since(m).ok()).map_or(true, |d| d < IDADE_MINIMA) { continue; }
        let Some(regra) = regras.iter().find(|r| r.exts.iter().any(|x| *x == ext)) else { continue };
        let destino_dir = base.join(&regra.pasta);
        if std::fs::create_dir_all(&destino_dir).is_err() { continue; }
        let destino = livre(&destino_dir, &nome);
        // se o navegador ou outro programa ainda estiver com o arquivo aberto, o Windows recusa e fica para depois
        if std::fs::rename(&caminho, &destino).is_ok() {
            movidos.push(Movido { de: caminho.to_string_lossy().into(), para: destino.to_string_lossy().into() });
        }
    }
    movidos
}

/// devolve os arquivos ao lugar de antes; quantos voltaram
pub fn desfazer(lista: Vec<Movido>) -> usize {
    let mut n = 0;
    for m in lista {
        let de = Path::new(&m.de);
        let (Some(dir), Some(nome)) = (de.parent(), de.file_name()) else { continue };
        let volta = livre(dir, &nome.to_string_lossy());
        if std::fs::rename(&m.para, volta).is_ok() { n += 1; }
    }
    n
}

/// a cada 30 s, se o modo automático estiver ligado (fica parado durante o jogo)
pub fn vigiar(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(30));
        if !AUTOMATICO.load(Relaxed) || crate::jogo::jogando() { continue; }
        let movidos = organizar();
        if !movidos.is_empty() { let _ = app.emit("downloads-movidos", movidos); }
    });
}

/// um nome que ainda não existe na pasta: "foto.png", "foto (2).png", "foto (3).png"...
fn livre(dir: &Path, nome: &str) -> PathBuf {
    let p = dir.join(nome);
    if !p.exists() { return p; }
    let (base, ext) = match nome.rfind('.') { Some(i) if i > 0 => (&nome[..i], &nome[i..]), _ => (nome, "") };
    (2..).map(|i| dir.join(format!("{base} ({i}){ext}"))).find(|p| !p.exists()).unwrap_or(p)
}

fn oculto(meta: &std::fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        return meta.file_attributes() & 0x2 != 0; // FILE_ATTRIBUTE_HIDDEN
    }
    #[allow(unreachable_code)]
    { let _ = meta; false }
}

#[cfg(test)]
mod testes {
    use super::*;

    /// cria um arquivo com data de modificação de 5 minutos atrás (ou agora, se novo = true)
    fn arquivo(dir: &Path, nome: &str, novo: bool) {
        let p = dir.join(nome);
        std::fs::write(&p, nome).unwrap();
        if !novo {
            let f = std::fs::File::options().write(true).open(&p).unwrap();
            f.set_modified(SystemTime::now() - Duration::from_secs(300)).unwrap();
        }
    }

    #[test]
    fn organiza_e_desfaz() {
        let dir = std::env::temp_dir().join(format!("hub-home-teste-dl-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("Imagens")).unwrap();
        arquivo(&dir, "foto.png", false);
        arquivo(&dir.join("Imagens"), "foto.png", false); // já existe no destino: vira "foto (2).png"
        arquivo(&dir, "nota.pdf", false);
        arquivo(&dir, "baixando.crdownload", false); // download pela metade fica
        arquivo(&dir, "agora.png", true); // mexido há menos de um minuto fica
        arquivo(&dir, "sem-regra.xyz", false);
        let regras = vec![
            Regra { pasta: "Imagens".into(), exts: vec!["png".into()] },
            Regra { pasta: "Documentos".into(), exts: vec!["pdf".into()] },
        ];
        let movidos = organizar_em(&dir, &regras);
        assert_eq!(movidos.len(), 2);
        assert!(dir.join("Imagens").join("foto (2).png").exists());
        assert!(dir.join("Documentos").join("nota.pdf").exists());
        for fica in ["baixando.crdownload", "agora.png", "sem-regra.xyz"] { assert!(dir.join(fica).exists(), "{fica} devia ficar"); }
        assert_eq!(desfazer(movidos), 2);
        assert!(dir.join("foto.png").exists() && dir.join("nota.pdf").exists());
        assert!(dir.join("Imagens").join("foto.png").exists(), "o arquivo que já estava no destino não é tocado");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
