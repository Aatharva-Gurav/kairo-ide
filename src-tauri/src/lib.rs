pub mod ai_runtime;
pub mod commands;
pub mod menu;
pub mod security;
pub mod terminal;

use ai_runtime::commands::*;
use commands::fs::*;
use commands::workspace::*;
use menu::*;
use security::asset_protocol::handle_asset_request;
use security::WorkspaceGuard;
use std::sync::Arc;
use tauri::Manager;
use terminal::commands::*;

pub fn run() {
    let workspace_guard = Arc::new(WorkspaceGuard::new());
    let asset_guard = Arc::clone(&workspace_guard);

    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .register_asynchronous_uri_scheme_protocol("asset", move |_ctx, request, responder| {
            let guard = Arc::clone(&asset_guard);
            tauri::async_runtime::spawn_blocking(move || {
                let response = handle_asset_request(&guard, &request);
                responder.respond(response);
            });
        })
        .setup(move |app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            let menus = menu::init_menus(app.handle())?;
            app.manage(std::sync::Mutex::new(Some(menus)));

            app.manage(Arc::clone(&workspace_guard));

            let terminal_manager = Arc::new(terminal::TerminalManager::new());
            app.manage(Arc::clone(&terminal_manager));

            let ai_manager = Arc::new(ai_runtime::RooRuntimeManager::new());
            app.manage(Arc::clone(&ai_manager));

            // Default to maximized window on launch
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.maximize();
            }

            Ok(())
        })
        .on_menu_event(menu::handle_menu_event)
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                if let Some(terminal_state) = window.try_state::<Arc<terminal::TerminalManager>>() {
                    let _ = terminal_state.kill_all();
                }
                if let Some(ai_state) = window.try_state::<Arc<ai_runtime::RooRuntimeManager>>() {
                    ai_state.stop_sync();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            workspace_open,
            workspace_close,
            workspace_add_root,
            workspace_remove_root,
            workspace_pick_folder,
            workspace_pick_file,
            workspace_save_file_as,
            workspace_validate_path,
            workspace_detect_project,
            app_open_url,
            fs_read_directory,
            fs_create_file,
            fs_create_directory,
            fs_rename,
            fs_delete,
            fs_copy,
            fs_move,
            fs_duplicate,
            fs_reveal,
            fs_exists,
            fs_get_metadata,
            fs_read_file,
            fs_read_binary_chunk,
            fs_search_binary,
            fs_write_file,
            fs_search_workspace,
            fs_replace_in_files,
            fs_list_workspace_files,
            menu_popup,
            menu_sync_recent_workspaces,
            window_minimize,
            window_toggle_maximize,
            window_close,
            window_is_maximized,
            window_set_theme,
            terminal_detect_shells,
            terminal_sync_custom_profiles,
            terminal_create,
            terminal_write,
            terminal_resize,
            terminal_kill,
            terminal_kill_all,
            terminal_kill_workspace,
            terminal_list_sessions,
            terminal_get_session,
            kairo_ai_start,
            kairo_ai_stop,
            kairo_ai_send_message,
            kairo_ai_get_status,
            kairo_ai_set_workspace,
            kairo_ai_cancel_operation,
            kairo_ai_tool_result,
            kairo_ai_health_ping,
            kairo_ai_validate_provider,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
