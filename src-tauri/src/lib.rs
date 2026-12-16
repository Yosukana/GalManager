mod covers;
mod library;
mod paths;
mod secrets;
mod vndb;

use paths::{ensure_data_directories, resolve_paths_from, AppPaths};
use tauri::Manager;

#[tauri::command]
fn resolve_paths(app: tauri::AppHandle) -> Result<AppPaths, String> {
    let executable =
        std::env::current_exe().map_err(|error| format!("无法获取程序路径：{error}"))?;
    let exe_dir = executable
        .parent()
        .ok_or_else(|| "无法获取程序所在目录".to_string())?;
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("无法获取应用数据目录：{error}"))?;

    let resolved = resolve_paths_from(exe_dir, &app_data_dir);
    ensure_data_directories(&resolved).map_err(|error| format!("无法创建数据目录：{error}"))?;
    Ok(resolved)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .manage(library::LibraryWatcherState::default())
        .invoke_handler(tauri::generate_handler![
            resolve_paths,
            secrets::secret_get,
            secrets::secret_set,
            secrets::secret_delete,
            vndb::vndb_patch_ulist,
            covers::read_image_file,
            library::scan_library_roots,
            library::scan_library_root,
            library::list_game_executables,
            library::launch_game,
            library::open_directory,
            library::open_external_url,
            library::set_library_watches
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
