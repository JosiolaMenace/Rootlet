//! Rootlet desktop shell: native window, local file library (Documents/Rootlet),
//! native save dialogs and file associations (.ged / .rootlet).

use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{
    ipc::{InvokeBody, Request, Response},
    AppHandle, Emitter, Manager,
};
#[cfg(any(target_os = "macos", target_os = "ios"))]
use tauri::RunEvent;
use tauri_plugin_dialog::DialogExt;

/// File passed on the command line or through the OS "open with" (file association).
#[derive(Default)]
struct PendingFile(Mutex<Option<String>>);

#[derive(Serialize)]
struct FileEntry {
    path: String,
    name: String,
    modified: u64,
    size: u64,
}

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

/// Documents/Rootlet (created on demand) with its trees sub-folder.
fn library_root(app: &AppHandle) -> Result<PathBuf, String> {
    let docs = match app.path().document_dir() {
        Ok(d) => d,
        Err(_) => app.path().home_dir().map_err(err)?.join("Documents"),
    };
    let root = docs.join("Rootlet");
    fs::create_dir_all(trees_dir(&root)).map_err(err)?;
    Ok(root)
}

/// Trees folder: "Arbres" for libraries created by Rootlet 1.0 to 1.2, "Trees" otherwise.
fn trees_dir(root: &Path) -> PathBuf {
    let old = root.join("Arbres");
    if old.is_dir() { old } else { root.join("Trees") }
}

/// Trash folder: "Corbeille" if it already exists, "Trash" otherwise.
fn trash_dir(root: &Path) -> PathBuf {
    let old = root.join("Corbeille");
    if old.is_dir() { old } else { root.join("Trash") }
}

fn header(request: &Request<'_>, name: &str) -> Option<String> {
    request
        .headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .map(|v| urlencoding::decode(v).map(|s| s.into_owned()).unwrap_or_else(|_| v.to_string()))
}

fn body_bytes<'a>(request: &'a Request<'_>) -> Result<&'a [u8], String> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(bytes),
        _ => Err("contenu binaire attendu".into()),
    }
}

/// Keep only characters that are valid in file names on every OS.
fn safe_file_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || c.is_control() { ' ' } else { c })
        .collect();
    let trimmed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let trimmed = trimmed.trim_matches('.').trim().to_string();
    if trimmed.is_empty() { "Arbre".into() } else { trimmed.chars().take(120).collect() }
}

/// Write through a temporary file then rename, so a crash never leaves a half-written tree.
fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    let tmp = path.with_extension("rootlet-tmp");
    fs::write(&tmp, bytes).map_err(err)?;
    if path.exists() {
        // keep one previous version next to the file
        let bak = path.with_extension("rootlet-prev");
        let _ = fs::remove_file(&bak);
        let _ = fs::rename(path, &bak);
    }
    fs::rename(&tmp, path).map_err(err)
}

fn modified_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[tauri::command]
fn library_dir(app: AppHandle) -> Result<String, String> {
    Ok(trees_dir(&library_root(&app)?).to_string_lossy().into_owned())
}

#[tauri::command]
fn list_library(app: AppHandle) -> Result<Vec<FileEntry>, String> {
    let dir = trees_dir(&library_root(&app)?);
    let mut out = Vec::new();
    for entry in fs::read_dir(&dir).map_err(err)? {
        let entry = entry.map_err(err)?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("rootlet") {
            continue;
        }
        let meta = entry.metadata().map_err(err)?;
        out.push(FileEntry {
            name: path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default(),
            path: path.to_string_lossy().into_owned(),
            modified: modified_ms(&meta),
            size: meta.len(),
        });
    }
    Ok(out)
}

#[tauri::command]
fn read_file(path: String) -> Result<Response, String> {
    Ok(Response::new(fs::read(&path).map_err(err)?))
}

/// Saves a tree into the library. Headers: x-file-name (wanted name), x-replace (previous path to rename from).
#[tauri::command]
fn write_library_file(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let bytes = body_bytes(&request)?;
    let dir = trees_dir(&library_root(&app)?);
    let wanted = safe_file_name(&header(&request, "x-file-name").unwrap_or_else(|| "Tree".into()));
    let previous = header(&request, "x-replace").filter(|p| !p.is_empty()).map(PathBuf::from);
    let tree_id = header(&request, "x-tree-id").unwrap_or_default();

    // Reuse the previous path if the name did not change.
    let mut target = dir.join(format!("{wanted}.rootlet"));
    if previous.as_deref() != Some(target.as_path()) {
        // Avoid clobbering another tree that has the same name.
        let mut n = 2;
        while target.exists() && !file_has_tree_id(&target, &tree_id) {
            target = dir.join(format!("{wanted} ({n}).rootlet"));
            n += 1;
        }
    }
    atomic_write(&target, bytes)?;
    if let Some(prev) = previous {
        if prev != target && prev.starts_with(&dir) && prev.exists() {
            let _ = fs::remove_file(&prev);
            let _ = fs::remove_file(prev.with_extension("rootlet-prev"));
        }
    }
    Ok(target.to_string_lossy().into_owned())
}

fn file_has_tree_id(path: &Path, id: &str) -> bool {
    if id.is_empty() {
        return false;
    }
    // The tree id is stored near the start of the file ("meta":{"id":...}).
    fs::read(path)
        .ok()
        .map(|b| {
            let head = &b[..b.len().min(4096)];
            String::from_utf8_lossy(head).contains(&format!("\"id\":\"{id}\""))
        })
        .unwrap_or(false)
}

/// Moves a library file to the Rootlet trash folder instead of deleting it.
#[tauri::command]
fn trash_library_file(app: AppHandle, path: String) -> Result<(), String> {
    let root = library_root(&app)?;
    let src = PathBuf::from(&path);
    if !src.starts_with(trees_dir(&root)) || !src.exists() {
        return Ok(());
    }
    let trash = trash_dir(&root);
    fs::create_dir_all(&trash).map_err(err)?;
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let name = src.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "Tree".into());
    fs::rename(&src, trash.join(format!("{name} {stamp}.rootlet"))).map_err(err)?;
    let _ = fs::remove_file(src.with_extension("rootlet-prev"));
    Ok(())
}

/// Native "Save as" dialog then write. Headers: x-file-name, x-filter-name, x-filter-ext (comma separated).
#[tauri::command]
async fn save_file_dialog(app: AppHandle, request: Request<'_>) -> Result<Option<String>, String> {
    let bytes = body_bytes(&request)?.to_vec();
    let name = header(&request, "x-file-name").unwrap_or_else(|| "export".into());
    let filter_name = header(&request, "x-filter-name").unwrap_or_else(|| "Fichier".into());
    let exts: Vec<String> = header(&request, "x-filter-ext")
        .unwrap_or_default()
        .split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    let mut dialog = app.dialog().file().set_file_name(&name);
    if !exts.is_empty() {
        let refs: Vec<&str> = exts.iter().map(|s| s.as_str()).collect();
        dialog = dialog.add_filter(&filter_name, &refs);
    }
    if let Ok(docs) = app.path().document_dir() {
        dialog = dialog.set_directory(docs);
    }
    let Some(chosen) = dialog.blocking_save_file() else { return Ok(None) };
    let path = chosen.into_path().map_err(err)?;
    fs::write(&path, bytes).map_err(err)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// Opens a folder (or the folder containing a file) in the system file manager.
#[tauri::command]
fn reveal(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    let dir = if p.is_file() { p.parent().map(Path::to_path_buf).unwrap_or(p) } else { p };
    #[cfg(target_os = "windows")]
    let cmd = "explorer";
    #[cfg(target_os = "macos")]
    let cmd = "open";
    #[cfg(all(unix, not(target_os = "macos")))]
    let cmd = "xdg-open";
    std::process::Command::new(cmd).arg(dir).spawn().map_err(err)?;
    Ok(())
}

#[tauri::command]
fn startup_file(state: tauri::State<'_, PendingFile>) -> Option<String> {
    state.0.lock().ok().and_then(|mut f| f.take())
}

fn file_from_args(args: &[String]) -> Option<String> {
    args.iter()
        .skip(1)
        .find(|a| {
            let l = a.to_lowercase();
            (l.ends_with(".ged") || l.ends_with(".gedcom") || l.ends_with(".rootlet")) && Path::new(a).exists()
        })
        .cloned()
}

fn focus_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Whether the built-in updater is configured (signed update builds only).
struct UpdaterOn(bool);

/// Opens a page of the Rootlet repository in the default browser.
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://github.com/rootlet-dev/Rootlet") {
        return Err("URL non autorisée".into());
    }
    #[cfg(target_os = "windows")]
    let mut cmd = {
        let mut c = std::process::Command::new("rundll32");
        c.args(["url.dll,FileProtocolHandler", &url]);
        c
    };
    #[cfg(target_os = "macos")]
    let mut cmd = {
        let mut c = std::process::Command::new("open");
        c.arg(&url);
        c
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let mut cmd = {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(&url);
        c
    };
    cmd.spawn().map_err(err)?;
    Ok(())
}

/// Downloads and installs the latest signed release, then restarts Rootlet.
/// Returns false when the built-in updater is not available, so the app opens the release page instead.
#[tauri::command]
async fn update_install(app: AppHandle) -> Result<bool, String> {
    use tauri_plugin_updater::UpdaterExt;
    if !app.state::<UpdaterOn>().0 {
        return Ok(false);
    }
    let updater = app.updater().map_err(err)?;
    let Some(update) = updater.check().await.map_err(err)? else {
        return Ok(false);
    };
    let mut done: u64 = 0;
    let h = app.clone();
    update
        .download_and_install(
            move |chunk, total| {
                done += chunk as u64;
                let _ = h.emit("update-progress", (done, total));
            },
            || {},
        )
        .await
        .map_err(err)?;
    app.restart();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let args: Vec<String> = std::env::args().collect();
    let initial = file_from_args(&args);
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            focus_main(app);
            if let Some(f) = file_from_args(&argv) {
                let _ = app.emit("open-file", f);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(PendingFile(Mutex::new(initial)))
        .setup(|app| {
            // The updater is only configured in builds signed for updates (see tauri.updater.conf.json).
            let on = app
                .config()
                .plugins
                .0
                .get("updater")
                .and_then(|u| u.get("pubkey"))
                .and_then(|k| k.as_str())
                .map(|k| !k.trim().is_empty())
                .unwrap_or(false);
            if on {
                app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            app.manage(UpdaterOn(on));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            library_dir,
            list_library,
            read_file,
            write_library_file,
            trash_library_file,
            save_file_dialog,
            reveal,
            startup_file,
            open_url,
            update_install
        ])
        .build(tauri::generate_context!())
        .expect("impossible de démarrer Rootlet");

    app.run(|handle, event| {
        // macOS delivers "open with" files through this event.
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        if let RunEvent::Opened { urls } = &event {
            for url in urls {
                if let Ok(path) = url.to_file_path() {
                    let p = path.to_string_lossy().into_owned();
                    if let Some(state) = handle.try_state::<PendingFile>() {
                        if let Ok(mut f) = state.0.lock() {
                            *f = Some(p.clone());
                        }
                    }
                    let _ = handle.emit("open-file", p);
                }
            }
        }
        let _ = (&handle, &event);
    });
}
