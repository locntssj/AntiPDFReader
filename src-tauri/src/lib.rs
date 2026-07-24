mod commands;

use commands::app_commands;
use commands::file_commands;
use tauri::{Emitter, Manager};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(path) = app_commands::find_pdf_argument(args.iter().map(String::as_str)) {
                let _ = app.emit("open-pdf", path);
            }

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }));
    }

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            file_commands::open_file_dialog,
            file_commands::read_file_bytes,
            file_commands::write_file_bytes,
            file_commands::get_file_metadata,
            app_commands::get_recent_files,
            app_commands::add_recent_file,
            app_commands::update_recent_file_page,
            app_commands::remove_recent_file,
            app_commands::clear_recent_files,
            app_commands::get_document_state,
            app_commands::save_document_state,
            app_commands::get_startup_pdf,
            app_commands::get_settings,
            app_commands::save_settings,
            app_commands::register_pdf_file_association,
            app_commands::open_pdf_default_apps_settings,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
