use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::path::Path;
use std::process::Command;
use tauri_plugin_store::StoreExt;

const APP_DISPLAY_NAME: &str = "Anti PDF Reader";
const APP_PROG_ID: &str = "AntiPDFReader.PDF";
#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn percent_decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut output = Vec::with_capacity(bytes.len());
    let mut index = 0;

    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            if let Ok(hex) = u8::from_str_radix(&value[index + 1..index + 3], 16) {
                output.push(hex);
                index += 3;
                continue;
            }
        }
        output.push(bytes[index]);
        index += 1;
    }

    String::from_utf8_lossy(&output).to_string()
}

fn normalize_arg_path(argument: &str) -> String {
    let trimmed = argument.trim().trim_matches('"');
    let without_file_scheme = trimmed
        .strip_prefix("file:///")
        .or_else(|| trimmed.strip_prefix("file://"))
        .unwrap_or(trimmed);
    percent_decode(without_file_scheme).replace('/', "\\")
}

pub fn find_pdf_argument<I, S>(arguments: I) -> Option<String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    arguments
        .into_iter()
        .map(|argument| normalize_arg_path(argument.as_ref()))
        .find(|path| {
            Path::new(path)
                .extension()
                .and_then(|extension| extension.to_str())
                .is_some_and(|extension| extension.eq_ignore_ascii_case("pdf"))
        })
}

fn run_reg_add(args: &[&str]) -> Result<(), String> {
    let mut command = Command::new("reg.exe");
    command.arg("add").args(args);

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    let status = command.status().map_err(|e| e.to_string())?;

    if status.success() {
        Ok(())
    } else {
        Err(format!("reg.exe failed with status {}", status))
    }
}

#[cfg(target_os = "windows")]
fn register_pdf_association() -> Result<(), String> {
    let exe = std::env::current_exe()
        .map_err(|e| e.to_string())?
        .to_string_lossy()
        .to_string();
    let command = format!("\"{}\" \"%1\"", exe);
    let icon = format!("\"{}\",0", exe);

    run_reg_add(&[
        "HKCU\\Software\\Classes\\AntiPDFReader.PDF",
        "/ve",
        "/d",
        "PDF Document",
        "/f",
    ])?;
    run_reg_add(&[
        "HKCU\\Software\\Classes\\AntiPDFReader.PDF\\DefaultIcon",
        "/ve",
        "/d",
        &icon,
        "/f",
    ])?;
    run_reg_add(&[
        "HKCU\\Software\\Classes\\AntiPDFReader.PDF\\shell\\open\\command",
        "/ve",
        "/d",
        &command,
        "/f",
    ])?;
    let _ = run_reg_add(&[
        "HKCU\\Software\\Classes\\.pdf\\OpenWithProgids",
        "/v",
        APP_PROG_ID,
        "/t",
        "REG_NONE",
        "/f",
    ]);
    run_reg_add(&[
        "HKCU\\Software\\Anti PDF Reader\\Capabilities",
        "/v",
        "ApplicationName",
        "/t",
        "REG_SZ",
        "/d",
        APP_DISPLAY_NAME,
        "/f",
    ])?;
    run_reg_add(&[
        "HKCU\\Software\\Anti PDF Reader\\Capabilities",
        "/v",
        "ApplicationDescription",
        "/t",
        "REG_SZ",
        "/d",
        "Read and edit PDF files",
        "/f",
    ])?;
    run_reg_add(&[
        "HKCU\\Software\\Anti PDF Reader\\Capabilities\\FileAssociations",
        "/v",
        ".pdf",
        "/t",
        "REG_SZ",
        "/d",
        APP_PROG_ID,
        "/f",
    ])?;
    run_reg_add(&[
        "HKCU\\Software\\RegisteredApplications",
        "/v",
        APP_DISPLAY_NAME,
        "/t",
        "REG_SZ",
        "/d",
        "Software\\Anti PDF Reader\\Capabilities",
        "/f",
    ])?;

    Ok(())
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct RecentFile {
    pub file_name: String,
    pub file_path: String,
    pub file_size: u64,
    pub last_page: u32,
    pub timestamp: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct AppSettings {
    pub theme: String,     // "dark", "light", "sepia"
    pub default_zoom: f64, // e.g. 1.0
    pub sidebar_open: bool,
    pub view_mode: String, // "continuous", "single"
    pub language: String,  // "vi", "en"
}

fn load_document_states(store: &tauri_plugin_store::Store<tauri::Wry>) -> Map<String, Value> {
    store
        .get("document_states")
        .and_then(|value| value.as_object().cloned())
        .unwrap_or_default()
}

impl Default for AppSettings {
    fn default() -> Self {
        AppSettings {
            theme: "dark".to_string(),
            default_zoom: 1.0,
            sidebar_open: true,
            view_mode: "continuous".to_string(),
            language: "vi".to_string(),
        }
    }
}

#[tauri::command]
pub async fn get_recent_files(app: tauri::AppHandle) -> Result<Vec<RecentFile>, String> {
    let store = app.store("app_data.json").map_err(|e| e.to_string())?;
    let recent: Vec<RecentFile> = store
        .get("recent_files")
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();
    Ok(recent)
}

#[tauri::command]
pub async fn add_recent_file(app: tauri::AppHandle, file: RecentFile) -> Result<(), String> {
    let store = app.store("app_data.json").map_err(|e| e.to_string())?;
    let mut recent: Vec<RecentFile> = store
        .get("recent_files")
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();

    // Remove existing entry for same path
    recent.retain(|r| r.file_path != file.file_path);
    // Add to front
    recent.insert(0, file);
    // Keep max 20
    recent.truncate(20);

    store.set(
        "recent_files",
        serde_json::to_value(&recent).map_err(|e| e.to_string())?,
    );
    store.save().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn update_recent_file_page(
    app: tauri::AppHandle,
    file_path: String,
    page: u32,
) -> Result<(), String> {
    let store = app.store("app_data.json").map_err(|e| e.to_string())?;
    let mut recent: Vec<RecentFile> = store
        .get("recent_files")
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();

    if let Some(entry) = recent.iter_mut().find(|r| r.file_path == file_path) {
        entry.last_page = page;
    }

    store.set(
        "recent_files",
        serde_json::to_value(&recent).map_err(|e| e.to_string())?,
    );
    store.save().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn remove_recent_file(app: tauri::AppHandle, file_path: String) -> Result<(), String> {
    let store = app.store("app_data.json").map_err(|e| e.to_string())?;
    let mut recent: Vec<RecentFile> = store
        .get("recent_files")
        .and_then(|value| serde_json::from_value(value).ok())
        .unwrap_or_default();

    recent.retain(|entry| entry.file_path != file_path);
    store.set(
        "recent_files",
        serde_json::to_value(&recent).map_err(|e| e.to_string())?,
    );
    store.save().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn clear_recent_files(app: tauri::AppHandle) -> Result<(), String> {
    let store = app.store("app_data.json").map_err(|e| e.to_string())?;
    store.set("recent_files", serde_json::json!([]));
    store.save().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn get_document_state(
    app: tauri::AppHandle,
    file_path: String,
) -> Result<Option<Value>, String> {
    let store = app.store("app_data.json").map_err(|e| e.to_string())?;
    Ok(load_document_states(&store).get(&file_path).cloned())
}

#[tauri::command]
pub async fn save_document_state(
    app: tauri::AppHandle,
    file_path: String,
    state: Value,
) -> Result<(), String> {
    let store = app.store("app_data.json").map_err(|e| e.to_string())?;
    let mut states = load_document_states(&store);
    states.insert(file_path, state);
    store.set("document_states", Value::Object(states));
    store.save().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn get_startup_pdf() -> Option<String> {
    find_pdf_argument(std::env::args())
}

#[tauri::command]
pub async fn get_settings(app: tauri::AppHandle) -> Result<AppSettings, String> {
    let store = app.store("app_data.json").map_err(|e| e.to_string())?;
    let settings: AppSettings = store
        .get("settings")
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();
    Ok(settings)
}

#[tauri::command]
pub async fn save_settings(app: tauri::AppHandle, settings: AppSettings) -> Result<(), String> {
    let store = app.store("app_data.json").map_err(|e| e.to_string())?;
    store.set(
        "settings",
        serde_json::to_value(&settings).map_err(|e| e.to_string())?,
    );
    store.save().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn register_pdf_file_association() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        return register_pdf_association();
    }

    #[cfg(not(target_os = "windows"))]
    {
        return Err("Chức năng này chỉ hỗ trợ Windows.".to_string());
    }
}

#[tauri::command]
pub async fn open_pdf_default_apps_settings() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer.exe")
            .arg("ms-settings:defaultapps")
            .spawn()
            .map_err(|e| e.to_string())?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        return Err("Chức năng này chỉ hỗ trợ Windows.".to_string());
    }

    Ok(())
}
