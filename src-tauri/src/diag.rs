//! Tiny append-only diagnostic log. Deliberately not a logging framework: the
//! app writes only lifecycle and failure lines, keeping the binary small.

use std::fs::OpenOptions;
use std::io::Write;
use std::sync::OnceLock;

use tauri::AppHandle;

static LOG_FILE: OnceLock<std::path::PathBuf> = OnceLock::new();

pub fn init(app: &AppHandle) {
    let path = crate::config::log_path(app);
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let _ = LOG_FILE.set(path);
}

pub fn log(_app: &AppHandle, message: &str) {
    let stamp = chrono::Local::now().format("%Y-%m-%d %H:%M:%S");
    let line = format!("[{stamp}] {message}\n");
    eprintln!("lucent: {message}");
    let Some(path) = LOG_FILE.get() else {
        return;
    };
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = file.write_all(line.as_bytes());
    }
}
