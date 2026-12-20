// Hub Home: o que precisa do Windows. Área de trabalho, ícones em alta (256 px), Steam e mover atalhos.
use serde::Serialize;
use std::collections::hash_map::DefaultHasher;
use std::collections::HashMap;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};

#[derive(Serialize)]
pub struct ItemMesa {
    nome: String,
    caminho: String,
    /// atalho | arquivo | pasta
    tipo: String,
    /// endereço de um .url (steam://, com.epicgames.launcher://, https://)
    url: Option<String>,
    /// categoria sugerida: Jogos | Navegadores | Programas
    sugestao: String,
    /// área de trabalho pública (C:\Users\Public\Desktop): mover pede administrador
    publica: bool,
    /// está numa área de trabalho (só esses são guardados na pasta do Hub)
    mesa: bool,
    /// de onde tirar o ícone quando o caminho não serve (jogo da Epic: o .exe do jogo)
    icone_de: Option<String>,
}

#[derive(Serialize)]
pub struct Jogo {
    pub appid: String,
    nome: String,
    pub capa: Option<String>,
}

const ATALHOS: &[&str] = &["lnk", "url", "exe", "appref-ms"];
const NAVEGADORES: &[&str] = &["brave", "chrome", "firefox", "edge", "opera", "vivaldi", "zen browser", "tor browser", "arc"];
const SINAIS_JOGO: &[&str] = &[
    "\\xboxgames\\", "\\steam\\", "battlenet", "\\gog games\\", "\\ea games\\", "\\ubisoft game launcher\\", "riotclient",
    "\\riot games\\", "\\epic games\\", "unrealengine\\engine\\binaries", "unity", "\\game\\", "game.exe", "launcher.exe",
    "steamapps", "steam://", "epic games", "epicgames", "riot games", "riot client", "battle.net", "ubisoft", "uplay",
    "gog galaxy", "ea app", "origin", "\\games\\", "\\jogos\\", "minecraft", "launcher", "xbox", "ryujinx", "yuzu",
];

// ---------- pastas ----------
#[cfg(windows)]
fn pasta_conhecida(id: &windows::core::GUID) -> Option<PathBuf> {
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{SHGetKnownFolderPath, KF_FLAG_DEFAULT};
    unsafe {
        let p = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let s = p.to_string().ok();
        CoTaskMemFree(Some(p.0 as *const _));
        s.map(PathBuf::from)
    }
}

/// (pasta, é a pública?)
pub fn pastas_mesa() -> Vec<(PathBuf, bool)> {
    let mut v = Vec::new();
    #[cfg(windows)]
    {
        use windows::Win32::UI::Shell::{FOLDERID_Desktop, FOLDERID_PublicDesktop};
        if let Some(p) = pasta_conhecida(&FOLDERID_Desktop) { v.push((p, false)); }
        if let Some(p) = pasta_conhecida(&FOLDERID_PublicDesktop) { v.push((p, true)); }
    }
    v
}

// ---------- área de trabalho ----------
fn ler_url(caminho: &Path) -> Option<String> {
    let t = fs::read_to_string(caminho).ok()?;
    t.lines().find_map(|l| l.trim().strip_prefix("URL=").map(|u| u.trim().to_string()))
}

/// texto "solto" de um .lnk: o caminho do alvo aparece em ASCII ou UTF-16; tirando os zeros, dá para procurar palavras
fn pistas_lnk(caminho: &Path) -> String {
    let b = fs::read(caminho).unwrap_or_default();
    b.iter().take(64 * 1024).filter(|c| **c != 0).map(|c| (*c as char).to_ascii_lowercase()).collect()
}

fn classificar(nome: &str, pistas: &str, url: Option<&str>) -> &'static str {
    let n = nome.to_lowercase();
    if NAVEGADORES.iter().any(|b| n.contains(b)) { return "Navegadores"; }
    if let Some(u) = url {
        let u = u.to_lowercase();
        if !u.starts_with("http") && !u.starts_with("file") { return "Jogos"; }
    }
    if SINAIS_JOGO.iter().any(|s| pistas.contains(s) || n.contains(s)) { return "Jogos"; }
    "Programas"
}

fn descrever_um(caminho: &Path, publica: bool, mesa: bool) -> Option<ItemMesa> {
    let arquivo = caminho.file_name()?.to_string_lossy().to_string();
    if arquivo.eq_ignore_ascii_case("desktop.ini") || arquivo.starts_with("~$") { return None; }
    let pasta_dir = caminho.is_dir();
    let ext = caminho.extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
    let tipo = if pasta_dir { "pasta" } else if ATALHOS.contains(&ext.as_str()) { "atalho" } else { "arquivo" };
    let mut nome = if pasta_dir || tipo == "arquivo" {
        arquivo.clone()
    } else {
        caminho.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or(arquivo.clone())
    };
    for sufixo in [" - Atalho", " - Shortcut", " - atalho"] {
        if let Some(s) = nome.strip_suffix(sufixo) { nome = s.to_string(); }
    }
    let url = if ext == "url" { ler_url(caminho) } else { None };
    let pistas = if ext == "lnk" { pistas_lnk(caminho) } else { caminho.to_string_lossy().to_lowercase() };
    let sugestao = classificar(&nome, &pistas, url.as_deref()).to_string();
    Some(ItemMesa { nome, caminho: caminho.to_string_lossy().to_string(), tipo: tipo.into(), url, sugestao, publica, mesa, icone_de: None })
}

fn ordenar(itens: &mut [ItemMesa]) {
    itens.sort_by(|a, b| (a.tipo != "atalho").cmp(&(b.tipo != "atalho")).then(a.nome.to_lowercase().cmp(&b.nome.to_lowercase())));
}

pub fn area_de_trabalho() -> Vec<ItemMesa> {
    let mut itens = Vec::new();
    for (pasta, publica) in pastas_mesa() {
        let Ok(ler) = fs::read_dir(&pasta) else { continue };
        itens.extend(ler.flatten().filter_map(|e| descrever_um(&e.path(), publica, true)));
    }
    ordenar(&mut itens);
    itens
}

const RUIDO: &[&str] = &[
    "uninstall", "desinstal", "remover ", "readme", "leia-me", "leiame", "help", "ajuda", "documenta", "website", "site da web",
    "release notes", "notas de vers", "license", "licen\u{e7}a", "manual", "changelog", "support", "suporte",
    "atualizador", "updater", "update ", "crash", "reporter", "benchmark",
];

/// navegadores instalados: todo navegador se registra em Clients\StartMenuInternet (usuário e máquina)
pub fn navegadores() -> Vec<ItemMesa> {
    let mut v = Vec::new();
    #[cfg(windows)]
    {
        use winreg::{enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE}, RegKey};
        let mut vistos = std::collections::HashSet::new();
        let raizes = [
            (HKEY_CURRENT_USER, "Software\\Clients\\StartMenuInternet"),
            (HKEY_LOCAL_MACHINE, "SOFTWARE\\Clients\\StartMenuInternet"),
            (HKEY_LOCAL_MACHINE, "SOFTWARE\\WOW6432Node\\Clients\\StartMenuInternet"),
        ];
        for (raiz, sub) in raizes {
            let Ok(k) = RegKey::predef(raiz).open_subkey(sub) else { continue };
            for chave in k.enum_keys().flatten() {
                let Ok(c) = k.open_subkey(&chave) else { continue };
                let nome: String = c.get_value("").unwrap_or_else(|_| chave.clone());
                if nome.to_lowercase().contains("internet explorer") { continue; }
                let Ok(cmd) = c.open_subkey("shell\\open\\command").and_then(|x| x.get_value::<String, _>("")) else { continue };
                let exe = exe_do_comando(&cmd);
                if exe.is_empty() || !Path::new(&exe).exists() || !vistos.insert(exe.to_lowercase()) { continue; }
                v.push(ItemMesa { nome, caminho: exe, tipo: "app".into(), url: None, sugestao: "Navegadores".into(), publica: false, mesa: false, icone_de: None });
            }
        }
    }
    v
}

/// "C:\\...\\brave.exe" --flag  ->  C:\\...\\brave.exe
fn exe_do_comando(c: &str) -> String {
    let c = c.trim();
    if let Some(r) = c.strip_prefix('"') { return r.split('"').next().unwrap_or("").to_string(); }
    let l = c.to_lowercase();
    l.find(".exe").map(|i| c[..i + 4].to_string()).unwrap_or_else(|| c.to_string())
}

/// a pasta de aplicativos do Windows (shell:AppsFolder), lida pela API do Shell: (nome, AppID).
/// É a mesma fonte do Get-StartApps, sem abrir um PowerShell a cada leitura (mais leve, e nada de script escondido).
fn apps_folder() -> Vec<(String, String)> {
    #[cfg(windows)]
    {
        return std::thread::spawn(|| unsafe {
            use windows::Win32::System::Com::{CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED};
            use windows::Win32::UI::Shell::*;
            let co = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            let mut v = Vec::new();
            let texto = |item: &IShellItem, tipo| item.GetDisplayName(tipo).ok().map(|p| {
                let s = p.to_string().unwrap_or_default();
                CoTaskMemFree(Some(p.0 as _));
                s
            });
            if let Ok(pasta) = SHGetKnownFolderItem::<IShellItem>(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, None) {
                if let Ok(lista) = pasta.BindToHandler::<_, IEnumShellItems>(None, &BHID_EnumItems) {
                    loop {
                        let mut um = [None];
                        let mut n = 0u32;
                        if lista.Next(&mut um, Some(&mut n)).is_err() || n == 0 { break; }
                        let Some(item) = um[0].take() else { break };
                        if let (Some(nome), Some(id)) = (texto(&item, SIGDN_NORMALDISPLAY), texto(&item, SIGDN_PARENTRELATIVEPARSING)) {
                            v.push((nome, id));
                        }
                    }
                }
            }
            if co.is_ok() { CoUninitialize(); }
            v
        }).join().unwrap_or_default();
    }
    #[cfg(not(windows))]
    Vec::new()
}

/// programas instalados: a mesma lista do Menu Iniciar (Win32, Microsoft Store e atalhos da Steam)
pub fn instalados() -> Vec<ItemMesa> {
    let lista = apps_folder();
    let destinos = destinos_menu_iniciar();
    let navs: Vec<String> = navegadores().into_iter().map(|n| n.caminho.to_lowercase()).collect();
    let mut vistos = std::collections::HashSet::new();
    let mut itens: Vec<ItemMesa> = lista.into_iter().filter_map(|(nome, id)| {
        let (nome, id) = (nome.trim().to_string(), id.trim().to_string());
        let n = nome.to_lowercase();
        let idl = id.to_lowercase();
        if nome.is_empty() || RUIDO.iter().any(|r| n.contains(r)) || idl.starts_with("http") { return None; }
        if [".txt", ".pdf", ".chm", ".html", ".htm", ".rtf", ".md"].iter().any(|e| idl.ends_with(e)) { return None; }
        if !vistos.insert(n.clone()) { return None; }
        let url = id.contains("://").then(|| id.clone());
        let caminho = url.clone().unwrap_or_else(|| format!("shell:AppsFolder\\{id}"));
        let pistas = format!("{idl} {}", destinos.get(&n).map(String::as_str).unwrap_or(""));
        let sugestao = if navs.iter().any(|e| pistas.contains(e.as_str())) { "Navegadores".to_string() } else { classificar(&nome, &pistas, url.as_deref()).to_string() };
        // ferramentas do próprio Windows (System32, SysWOW64, pasta Windows, apps do sistema) vão para o fim da lista
        let sistema = ["microsoft.autogenerated", "microsoftwindows.", "windows.", "{1ac14e77", "{d65231b0", "{f38bf404", "microsoft.windows"]
            .iter().any(|p| idl.starts_with(p));
        let tipo = if sistema { "sistema" } else { "app" };
        let sugestao = if sistema { "Programas".to_string() } else { sugestao };
        Some(ItemMesa { nome, caminho, tipo: tipo.into(), url, sugestao, publica: false, mesa: false, icone_de: None })
    }).collect();
    // pasta de aplicativos indisponível (Windows muito restrito): lê os atalhos das pastas do Menu Iniciar
    if itens.is_empty() {
        for it in atalhos_menu_iniciar() {
            if vistos.insert(it.nome.to_lowercase()) { itens.push(it); }
        }
    }
    for j in jogos_epic() {
        if vistos.insert(j.nome.to_lowercase()) { itens.push(j); }
    }
    itens.sort_by(|a, b| a.nome.to_lowercase().cmp(&b.nome.to_lowercase()));
    itens
}

/// nome do atalho (minúsculo) -> texto do destino, lido dos .lnk do Menu Iniciar (diz se é jogo pela pasta)
fn destinos_menu_iniciar() -> HashMap<String, String> {
    let mut m = HashMap::new();
    let pastas = [
        std::env::var("APPDATA").map(|a| PathBuf::from(a).join("Microsoft\\Windows\\Start Menu\\Programs")),
        std::env::var("ProgramData").map(|a| PathBuf::from(a).join("Microsoft\\Windows\\Start Menu\\Programs")),
    ];
    fn andar(dir: &Path, m: &mut HashMap<String, String>, fundo: u8) {
        let Ok(ler) = fs::read_dir(dir) else { return };
        for e in ler.flatten() {
            let p = e.path();
            if p.is_dir() && fundo < 4 { andar(&p, m, fundo + 1); continue; }
            let ext = p.extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
            let Some(nome) = p.file_stem().map(|s| s.to_string_lossy().to_lowercase()) else { continue };
            let pistas = match ext.as_str() {
                "lnk" => pistas_lnk(&p),
                "url" => ler_url(&p).unwrap_or_default().to_lowercase(),
                _ => continue,
            };
            m.insert(nome, format!("{} {}", p.to_string_lossy().to_lowercase(), pistas));
        }
    }
    for d in pastas.into_iter().flatten() { andar(&d, &mut m, 0); }
    m
}

/// reserva para quando o Get-StartApps não responde: os .lnk e .url das pastas do Menu Iniciar
fn atalhos_menu_iniciar() -> Vec<ItemMesa> {
    let mut itens = Vec::new();
    fn andar(dir: &Path, itens: &mut Vec<ItemMesa>, fundo: u8) {
        let Ok(ler) = fs::read_dir(dir) else { return };
        for e in ler.flatten() {
            let p = e.path();
            if p.is_dir() && fundo < 4 { andar(&p, itens, fundo + 1); continue; }
            let ext = p.extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
            let Some(nome) = p.file_stem().map(|s| s.to_string_lossy().trim().to_string()) else { continue };
            let n = nome.to_lowercase();
            if nome.is_empty() || RUIDO.iter().any(|r| n.contains(r)) { continue; }
            let (url, pistas) = match ext.as_str() {
                "lnk" => (None, pistas_lnk(&p)),
                "url" => { let u = ler_url(&p); let pistas = u.clone().unwrap_or_default().to_lowercase(); (u, pistas) }
                _ => continue,
            };
            // destino dentro de C:\Windows (ou pasta Ferramentas do Windows) = ferramenta do sistema
            let caminho_l = p.to_string_lossy().to_lowercase();
            let sistema = pistas.contains(":\\windows\\") || caminho_l.contains("\\windows tools\\") || caminho_l.contains("\\administrative tools\\");
            let pistas = format!("{caminho_l} {pistas}");
            let sugestao = if sistema { "Programas".to_string() } else { classificar(&nome, &pistas, url.as_deref()).to_string() };
            itens.push(ItemMesa { nome, caminho: p.to_string_lossy().into_owned(), tipo: if sistema { "sistema" } else { "app" }.into(),
                url, sugestao, publica: false, mesa: false, icone_de: None });
        }
    }
    for d in [std::env::var("APPDATA"), std::env::var("ProgramData")].into_iter().flatten() {
        andar(&PathBuf::from(d).join("Microsoft\\Windows\\Start Menu\\Programs"), &mut itens, 0);
    }
    itens
}

/// jogos instalados pela Epic (manifestos do launcher), abertos pelo próprio launcher
fn jogos_epic() -> Vec<ItemMesa> {
    let dir = PathBuf::from(std::env::var("ProgramData").unwrap_or("C:\\ProgramData".into())).join("Epic\\EpicGamesLauncher\\Data\\Manifests");
    let Ok(ler) = fs::read_dir(dir) else { return vec![] };
    ler.flatten().filter_map(|e| {
        if e.path().extension()?.to_str()? != "item" { return None; }
        let v: serde_json::Value = serde_json::from_str(&fs::read_to_string(e.path()).ok()?).ok()?;
        let txt = |k: &str| v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
        let (nome, app, ns, item) = (txt("DisplayName"), txt("AppName"), txt("CatalogNamespace"), txt("CatalogItemId"));
        if nome.is_empty() || app.is_empty() || v.get("bIsApplication").and_then(|b| b.as_bool()) == Some(false) { return None; }
        if v.get("AppCategories").and_then(|c| c.as_array()).map(|c| c.iter().any(|x| x.as_str() == Some("addons"))).unwrap_or(false) { return None; }
        let url = format!("com.epicgames.launcher://apps/{ns}%3A{item}%3A{app}?action=launch&silent=true");
        let exe = PathBuf::from(txt("InstallLocation")).join(txt("LaunchExecutable"));
        Some(ItemMesa {
            nome, caminho: url.clone(), tipo: "app".into(), url: Some(url), sugestao: "Jogos".into(), publica: false, mesa: false,
            icone_de: exe.exists().then(|| exe.to_string_lossy().to_string()),
        })
    }).collect()
}

/// arquivos soltos na bolinha ou escolhidos em Adicionar
pub fn descrever(caminhos: &[String]) -> Vec<ItemMesa> {
    let mesas = pastas_mesa();
    let mut itens: Vec<ItemMesa> = caminhos.iter().filter_map(|c| {
        let p = PathBuf::from(c);
        let pai = p.parent().map(|x| x.to_string_lossy().to_lowercase());
        let achou = mesas.iter().find(|(d, _)| Some(d.to_string_lossy().to_lowercase()) == pai);
        descrever_um(&p, achou.map(|(_, publ)| *publ).unwrap_or(false), achou.is_some())
    }).collect();
    ordenar(&mut itens);
    itens
}

/// copia uma imagem (capa da Steam ou escolhida) para a pasta do app, onde a interface pode ler
pub fn copiar_capa(origem: &str, capas: &Path) -> Result<String, String> {
    let o = Path::new(origem);
    let mut h = DefaultHasher::new();
    origem.to_lowercase().hash(&mut h);
    if let Ok(m) = fs::metadata(o) { m.len().hash(&mut h); }
    let ext = o.extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or("jpg".into());
    let destino = capas.join(format!("{:016x}.{ext}", h.finish()));
    if !destino.exists() {
        fs::create_dir_all(capas).map_err(|e| e.to_string())?;
        fs::copy(o, &destino).map_err(|e| e.to_string())?;
    }
    Ok(destino.to_string_lossy().to_string())
}

fn destino_livre(guardados: &Path, nome: &str, reservados: &[PathBuf]) -> PathBuf {
    let stem = Path::new(nome).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or(nome.to_string());
    let ext = Path::new(nome).extension().map(|s| format!(".{}", s.to_string_lossy())).unwrap_or_default();
    let mut destino = guardados.join(nome);
    let mut n = 2;
    while destino.exists() || reservados.contains(&destino) {
        destino = guardados.join(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    destino
}

/// tira o atalho da área de trabalho e guarda na pasta do Hub Home (devolve o caminho novo)
pub fn guardar(caminho: &str, guardados: &Path) -> Result<String, String> {
    let origem = PathBuf::from(caminho);
    fs::create_dir_all(guardados).map_err(|e| e.to_string())?;
    let nome = origem.file_name().ok_or("caminho sem nome")?.to_string_lossy().to_string();
    let destino = destino_livre(guardados, &nome, &[]);
    mover(&origem, &destino)?;
    Ok(destino.to_string_lossy().to_string())
}

/// área de trabalho pública: move tudo de uma vez num PowerShell com administrador (um único aviso do Windows)
pub fn guardar_admin(caminhos: &[String], guardados: &Path) -> Vec<Option<String>> {
    if fs::create_dir_all(guardados).is_err() { return vec![None; caminhos.len()]; }
    let mut planos: Vec<(PathBuf, PathBuf)> = Vec::new();
    for c in caminhos {
        let o = PathBuf::from(c);
        let nome = o.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        let reservados: Vec<PathBuf> = planos.iter().map(|(_, d)| d.clone()).collect();
        let d = destino_livre(guardados, &nome, &reservados);
        planos.push((o, d));
    }
    let aspas = |p: &Path| p.to_string_lossy().replace('\'', "''");
    let mut script = String::from("\u{feff}$ErrorActionPreference = 'SilentlyContinue'\r\n");
    for (o, d) in &planos {
        script.push_str(&format!("Move-Item -LiteralPath '{}' -Destination '{}'\r\n", aspas(o), aspas(d)));
    }
    let arq = guardados.parent().unwrap_or(guardados).join("mover-admin.ps1");
    if fs::write(&arq, script).is_ok() {
        let cmd = format!(
            "Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','\"{}\"'",
            aspas(&arq)
        );
        let mut c = std::process::Command::new("powershell");
        c.args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &cmd]);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            c.creation_flags(0x0800_0000); // sem janela de console
        }
        let _ = c.status();
        let _ = fs::remove_file(&arq);
    }
    planos.iter().map(|(o, d)| (d.exists() && !o.exists()).then(|| d.to_string_lossy().to_string())).collect()
}

/// devolve um atalho guardado para a área de trabalho do usuário
pub fn devolver(caminho: &str) -> Result<String, String> {
    let origem = PathBuf::from(caminho);
    let mesa = pastas_mesa().into_iter().find(|(_, p)| !p).map(|(d, _)| d).ok_or("área de trabalho não encontrada")?;
    let destino = mesa.join(origem.file_name().ok_or("caminho sem nome")?);
    if destino.exists() { return Err("já existe um arquivo com esse nome na área de trabalho".into()); }
    mover(&origem, &destino)?;
    Ok(destino.to_string_lossy().to_string())
}

fn mover(origem: &Path, destino: &Path) -> Result<(), String> {
    if fs::rename(origem, destino).is_ok() { return Ok(()); }
    // outro disco: copia e apaga (só arquivo; pasta não é guardada)
    if origem.is_dir() { return Err("pasta em outro disco: não movida".into()); }
    fs::copy(origem, destino).map_err(|e| format!("sem permissão para mover ({e})"))?;
    fs::remove_file(origem).map_err(|e| { let _ = fs::remove_file(destino); format!("sem permissão para mover ({e})") })
}

// ---------- Steam ----------
fn pasta_steam() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        use winreg::{enums::HKEY_CURRENT_USER, RegKey};
        if let Ok(k) = RegKey::predef(HKEY_CURRENT_USER).open_subkey("Software\\Valve\\Steam") {
            if let Ok(p) = k.get_value::<String, _>("SteamPath") {
                let p = PathBuf::from(p.replace('/', "\\"));
                if p.exists() { return Some(p); }
            }
        }
    }
    let p = PathBuf::from("C:\\Program Files (x86)\\Steam");
    p.exists().then_some(p)
}

fn valor_vdf(linha: &str, chave: &str) -> Option<String> {
    let l = linha.trim();
    let resto = l.strip_prefix(&format!("\"{chave}\""))?.trim();
    Some(resto.trim_matches('"').replace("\\\\", "\\"))
}

pub fn steam_capa(appid: &str) -> Option<String> {
    // capa em pé (600x900): library_600x900.jpg (antigo) ou library_capsule.jpg (Steam nova, em subpasta com hash)
    const NOMES: [&str; 2] = ["library_600x900.jpg", "library_capsule.jpg"];
    let cache = pasta_steam()?.join("appcache").join("librarycache");
    let dir = cache.join(appid);
    let mut pastas = vec![dir.clone()];
    if let Ok(ler) = fs::read_dir(&dir) { pastas.extend(ler.flatten().map(|e| e.path()).filter(|p| p.is_dir())); }
    for nome in NOMES {
        for p in &pastas {
            let f = p.join(nome);
            if f.exists() { return Some(f.to_string_lossy().to_string()); }
        }
    }
    let antiga = cache.join(format!("{appid}_library_600x900.jpg"));
    antiga.exists().then(|| antiga.to_string_lossy().to_string())
}

pub fn steam_jogos() -> Vec<Jogo> {
    let Some(steam) = pasta_steam() else { return vec![] };
    let vdf = fs::read_to_string(steam.join("steamapps").join("libraryfolders.vdf")).unwrap_or_default();
    let mut bibliotecas: Vec<PathBuf> = vdf.lines().filter_map(|l| valor_vdf(l, "path")).map(PathBuf::from).collect();
    if bibliotecas.is_empty() { bibliotecas.push(steam.clone()); }
    let mut jogos = Vec::new();
    for b in bibliotecas {
        let Ok(ler) = fs::read_dir(b.join("steamapps")) else { continue };
        for e in ler.flatten() {
            let n = e.file_name().to_string_lossy().to_string();
            if !(n.starts_with("appmanifest_") && n.ends_with(".acf")) { continue; }
            let t = fs::read_to_string(e.path()).unwrap_or_default();
            let appid = t.lines().find_map(|l| valor_vdf(l, "appid"));
            let nome = t.lines().find_map(|l| valor_vdf(l, "name"));
            let (Some(appid), Some(nome)) = (appid, nome) else { continue };
            let l = nome.to_lowercase();
            if appid == "228980" || l.contains("redistributable") || l.starts_with("proton") || l.contains("steam linux runtime") { continue; }
            let capa = steam_capa(&appid);
            jogos.push(Jogo { appid, nome, capa });
        }
    }
    jogos.sort_by(|a, b| a.nome.to_lowercase().cmp(&b.nome.to_lowercase()));
    jogos
}

// ---------- ícones ----------
/// devolve o PNG (256 px) do ícone do arquivo, guardado em cache
pub fn icone(caminho: &str, cache: &Path) -> Option<String> {
    let mut h = DefaultHasher::new();
    caminho.to_lowercase().hash(&mut h);
    if let Ok(m) = fs::metadata(caminho) { m.len().hash(&mut h); }
    let destino = cache.join(format!("{:016x}.png", h.finish()));
    if destino.exists() { return Some(destino.to_string_lossy().to_string()); }
    let alvo = caminho.to_string();
    let png = std::thread::spawn(move || extrair_png(&alvo)).join().ok().flatten()?;
    fs::create_dir_all(cache).ok()?;
    fs::write(&destino, png).ok()?;
    Some(destino.to_string_lossy().to_string())
}

#[cfg(windows)]
fn extrair_png(caminho: &str) -> Option<Vec<u8>> {
    use windows::core::HSTRING;
    use windows::Win32::Foundation::SIZE;
    use windows::Win32::Graphics::Gdi::*;
    use windows::Win32::System::Com::*;
    use windows::Win32::UI::Shell::*;
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let r = (|| -> Option<Vec<u8>> {
            let fab: IShellItemImageFactory = SHCreateItemFromParsingName(&HSTRING::from(caminho), None).ok()?;
            let hbmp = fab.GetImage(SIZE { cx: 256, cy: 256 }, SIIGBF_ICONONLY | SIIGBF_BIGGERSIZEOK).ok()?;
            let mut bm = BITMAP::default();
            GetObjectW(hbmp.into(), std::mem::size_of::<BITMAP>() as i32, Some(&mut bm as *mut _ as *mut _));
            let (w, h) = (bm.bmWidth, bm.bmHeight);
            let mut info = BITMAPINFO::default();
            info.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
            info.bmiHeader.biWidth = w;
            info.bmiHeader.biHeight = -h; // de cima para baixo
            info.bmiHeader.biPlanes = 1;
            info.bmiHeader.biBitCount = 32;
            info.bmiHeader.biCompression = BI_RGB.0;
            let mut px = vec![0u8; (w * h * 4) as usize];
            let hdc = GetDC(None);
            let linhas = GetDIBits(hdc, hbmp, 0, h as u32, Some(px.as_mut_ptr() as *mut _), &mut info, DIB_RGB_COLORS);
            ReleaseDC(None, hdc);
            let _ = DeleteObject(hbmp.into());
            if linhas == 0 || w <= 0 || h <= 0 { return None; }
            Some(codificar(px, w as u32, h as u32))
        })();
        CoUninitialize();
        r
    }
}

#[cfg(not(windows))]
fn extrair_png(_: &str) -> Option<Vec<u8>> { None }

/// BGRA pré-multiplicado -> RGBA; corta a sobra transparente (ícone pequeno no canto de uma tela de 256) e vira PNG
fn codificar(mut px: Vec<u8>, w: u32, h: u32) -> Vec<u8> {
    let sem_alfa = px.chunks(4).all(|c| c[3] == 0);
    for c in px.chunks_mut(4) {
        let (b, g, r) = (c[0], c[1], c[2]);
        let a = if sem_alfa { 255 } else { c[3] };
        let tira = |v: u8| if a == 0 || a == 255 { v } else { ((v as u32 * 255 + a as u32 / 2) / a as u32).min(255) as u8 };
        c[0] = tira(r);
        c[1] = tira(g);
        c[2] = tira(b);
        c[3] = a;
    }
    // caixa do conteúdo
    let (mut x0, mut y0, mut x1, mut y1) = (w, h, 0u32, 0u32);
    for y in 0..h {
        for x in 0..w {
            if px[((y * w + x) * 4 + 3) as usize] > 8 {
                x0 = x0.min(x); y0 = y0.min(y); x1 = x1.max(x); y1 = y1.max(y);
            }
        }
    }
    let (px, w, h) = if x1 >= x0 && y1 >= y0 {
        let lado = (x1 - x0 + 1).max(y1 - y0 + 1);
        let lado = (lado + lado / 16).min(w.max(h)); // respiro de ~6%
        let cx = (x0 + x1) / 2;
        let cy = (y0 + y1) / 2;
        let ox = cx as i64 - lado as i64 / 2;
        let oy = cy as i64 - lado as i64 / 2;
        let mut novo = vec![0u8; (lado * lado * 4) as usize];
        for y in 0..lado as i64 {
            for x in 0..lado as i64 {
                let (sx, sy) = (ox + x, oy + y);
                if sx < 0 || sy < 0 || sx >= w as i64 || sy >= h as i64 { continue; }
                let s = ((sy as u32 * w + sx as u32) * 4) as usize;
                let d = ((y as u32 * lado + x as u32) * 4) as usize;
                novo[d..d + 4].copy_from_slice(&px[s..s + 4]);
            }
        }
        (novo, lado, lado)
    } else {
        (px, w, h)
    };
    let mut out = Vec::new();
    {
        let mut enc = png::Encoder::new(&mut out, w, h);
        enc.set_color(png::ColorType::Rgba);
        enc.set_depth(png::BitDepth::Eight);
        if let Ok(mut wr) = enc.write_header() { let _ = wr.write_image_data(&px); }
    }
    out
}
