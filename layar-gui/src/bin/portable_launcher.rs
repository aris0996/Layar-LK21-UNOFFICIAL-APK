#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs::{self, File};
use std::io::{copy, Cursor};
use std::path::PathBuf;
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};
use zip::ZipArchive;

const PACKAGE: &[u8] = include_bytes!(env!("LAYAR_PORTABLE_ARCHIVE"));

#[cfg(windows)]
#[link(name = "user32")]
unsafe extern "system" {
    fn MessageBoxW(
        window: *mut std::ffi::c_void,
        text: *const u16,
        title: *const u16,
        kind: u32,
    ) -> i32;
}

fn main() {
    if let Err(error) = run() {
        show_error(&format!(
            "Layar portable tidak dapat dijalankan.\n\n{error}"
        ));
        std::process::exit(1);
    }
}

fn run() -> Result<(), String> {
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos();
    let work_dir =
        std::env::temp_dir().join(format!("layar-portable-{}-{timestamp}", std::process::id()));
    fs::create_dir_all(&work_dir).map_err(|error| error.to_string())?;

    let result = unpack_and_launch(&work_dir);
    let cleanup = fs::remove_dir_all(&work_dir).map_err(|error| error.to_string());

    match (result, cleanup) {
        (Err(error), _) => Err(error),
        (Ok(()), Err(error)) => Err(format!(
            "Aplikasi selesai, tetapi file sementara gagal dibersihkan: {error}"
        )),
        (Ok(()), Ok(())) => Ok(()),
    }
}

fn unpack_and_launch(work_dir: &PathBuf) -> Result<(), String> {
    let mut archive = ZipArchive::new(Cursor::new(PACKAGE))
        .map_err(|error| format!("Paket aplikasi rusak: {error}"))?;

    for index in 0..archive.len() {
        let mut entry = archive
            .by_index(index)
            .map_err(|error| format!("Gagal membaca paket: {error}"))?;
        let output_path = work_dir.join(entry.mangled_name());

        if entry.is_dir() {
            fs::create_dir_all(&output_path).map_err(|error| error.to_string())?;
            continue;
        }

        if let Some(parent) = output_path.parent() {
            fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        let mut output = File::create(&output_path).map_err(|error| error.to_string())?;
        copy(&mut entry, &mut output).map_err(|error| error.to_string())?;
    }

    let app_path = work_dir.join("Layar.exe");
    Command::new(&app_path)
        .current_dir(work_dir)
        .status()
        .map_err(|error| format!("Gagal membuka Layar.exe: {error}"))?;

    Ok(())
}

#[cfg(windows)]
fn show_error(message: &str) {
    let text: Vec<u16> = message.encode_utf16().chain(Some(0)).collect();
    let title: Vec<u16> = "Layar Portable".encode_utf16().chain(Some(0)).collect();
    unsafe {
        MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), 0x10);
    }
}

#[cfg(not(windows))]
fn show_error(message: &str) {
    eprintln!("{message}");
}
