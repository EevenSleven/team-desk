use std::{sync::mpsc, thread, time::Duration};
use tauri::{AppHandle, Manager, State, UserAttentionType, WebviewWindow};

#[cfg(target_os = "macos")]
#[link(name = "AppKit", kind = "framework")]
extern "C" {
    fn NSBeep();
}
#[cfg(windows)]
#[link(name = "user32")]
extern "system" {
    fn MessageBeep(kind: u32) -> i32;
    fn ShowWindowAsync(hwnd: isize, command: i32) -> i32;
}

fn play_sound() {
    #[cfg(target_os = "macos")]
    unsafe { NSBeep() }
    #[cfg(windows)]
    unsafe { MessageBeep(0x40); }
}

pub struct Sounds(mpsc::Sender<u32>);

pub fn setup(app: &AppHandle) {
    let (tx, rx) = mpsc::channel();
    app.manage(Sounds(tx));
    let handle = app.clone();
    thread::spawn(move || {
        for count in rx {
            for _ in 0..count {
                if handle.run_on_main_thread(play_sound).is_err() { return; }
                thread::sleep(Duration::from_millis(450));
            }
        }
    });
}

#[tauri::command]
pub fn signal_activity(window: WebviewWindow, sounds: State<'_, Sounds>, count: u32) {
    if count == 0 { return; }
    let _ = sounds.0.send(count);
    if window.is_visible().unwrap_or(false) && window.is_focused().unwrap_or(false)
        && !window.is_minimized().unwrap_or(false) { return; }
    #[cfg(windows)]
    if !window.is_visible().unwrap_or(true) {
        if let Ok(hwnd) = window.hwnd() {
            // Show a taskbar icon without taking focus after a close-to-tray.
            unsafe { ShowWindowAsync(hwnd.0 as isize, 7); }
        }
    }
    let _ = window.request_user_attention(Some(UserAttentionType::Informational));
}
