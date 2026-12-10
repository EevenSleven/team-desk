#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod activity;

use tauri::{menu::MenuBuilder, tray::TrayIconBuilder, Manager, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

struct ShortcutReady(bool);

#[tauri::command]
fn shortcut_ready(state: tauri::State<ShortcutReady>) -> bool {
    state.0
}

fn reveal(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| reveal(app)))
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().with_handler(|app, _, event| {
            if event.state() == ShortcutState::Pressed { reveal(app); }
        }).build())
        .invoke_handler(tauri::generate_handler![shortcut_ready, activity::signal_activity])
        .setup(|app| {
            activity::setup(app.handle());
            let menu = MenuBuilder::new(app)
                .text("show", "打开 TeamDesk")
                .separator()
                .text("quit", "退出 TeamDesk")
                .build()?;
            TrayIconBuilder::with_id("teamdesk")
                .icon(app.default_window_icon().expect("bundled TeamDesk icon").clone())
                .tooltip("TeamDesk")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => reveal(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;
            let shortcut = if cfg!(target_os = "macos") { "Super+Shift+Space" } else { "Control+Shift+Space" };
            app.manage(ShortcutReady(app.global_shortcut().register(shortcut).is_ok()));
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.hide().is_ok() { api.prevent_close(); }
            }
        })
        .run(tauri::generate_context!())
        .expect("TeamDesk could not start");
}
