#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::env;
use std::fs;
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::io::Cursor;
use std::thread;
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoop};
use tao::window::WindowBuilder;
use wry::WebViewBuilder;

const SERVER_ADDR: &str = "127.0.0.1:443";
const SERVER_URL: &str = "https://layar.nontondrama.vip/";

fn load_window_icon() -> Option<tao::window::Icon> {
    let bytes = include_bytes!("../../public/icon.png");
    let mut decoder = png::Decoder::new(Cursor::new(bytes));
    decoder.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16);
    let mut reader = decoder.read_info().ok()?;
    let mut pixels = vec![0; reader.output_buffer_size()];
    let info = reader.next_frame(&mut pixels).ok()?;
    pixels.truncate(info.buffer_size());

    let rgba = match info.color_type {
        png::ColorType::Rgba => pixels,
        png::ColorType::Rgb => pixels
            .chunks_exact(3)
            .flat_map(|pixel| [pixel[0], pixel[1], pixel[2], 255])
            .collect(),
        png::ColorType::GrayscaleAlpha => pixels
            .chunks_exact(2)
            .flat_map(|pixel| [pixel[0], pixel[0], pixel[0], pixel[1]])
            .collect(),
        png::ColorType::Grayscale => pixels
            .into_iter()
            .flat_map(|gray| [gray, gray, gray, 255])
            .collect(),
        png::ColorType::Indexed => return None,
    };

    tao::window::Icon::from_rgba(rgba, info.width, info.height).ok()
}

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn is_server_running() -> bool {
    let Ok(addr) = SERVER_ADDR.parse::<SocketAddr>() else {
        return false;
    };
    TcpStream::connect_timeout(&addr, Duration::from_millis(250)).is_ok()
}

fn find_runtime_paths() -> Option<(PathBuf, PathBuf, PathBuf)> {
    let exe_dir = env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(Path::to_path_buf))
        .unwrap_or_else(|| PathBuf::from("."));

    let candidates = [
        exe_dir.clone(),
        exe_dir.join("resources"),
        env::current_dir().unwrap_or_else(|_| PathBuf::from(".")),
        PathBuf::from(".."),
    ];

    for root in candidates {
        let entry = root.join("dist").join("index.js");
        if entry.exists() {
            let bundled_node = root.join("node.exe");
            let node_bin = if bundled_node.exists() {
                bundled_node
            } else {
                PathBuf::from("node")
            };
            return Some((root, node_bin, entry));
        }
    }
    None
}

fn start_backend_if_needed() -> Option<Child> {
    if is_server_running() {
        return None;
    }

    let (work_dir, node_bin, entry) = find_runtime_paths()?;
    let mut cmd = Command::new(&node_bin);
    cmd.arg(&entry)
        .current_dir(&work_dir)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let child = cmd.spawn().ok()?;

    let deadline = Instant::now() + Duration::from_secs(12);
    while Instant::now() < deadline {
        if is_server_running() {
            break;
        }
        thread::sleep(Duration::from_millis(150));
    }

    Some(child)
}

fn is_allowed_external_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    let allowed_hosts = [
        "youtube.com",
        "youtu.be",
        "github.com",
        "dadadidi.de",
        "layarkaca21",
        "lk21",
        "layar.nontondrama.vip",
        "127.0.0.1",
        "localhost",
    ];
    (lower.starts_with("https://") || lower.starts_with("http://"))
        && allowed_hosts.iter().any(|host| lower.contains(host))
}

#[cfg(windows)]
fn is_hosts_mapped() -> bool {
    let hosts_path = PathBuf::from(r"C:\Windows\System32\drivers\etc\hosts");
    let Ok(content) = fs::read_to_string(hosts_path) else {
        return false;
    };
    content.lines().any(|line| {
        let trimmed = line.trim();
        !trimmed.starts_with('#')
            && trimmed.contains("127.0.0.1")
            && trimmed.to_ascii_lowercase().contains("layar.nontondrama.vip")
    })
}

#[cfg(windows)]
fn is_cert_trusted() -> bool {
    for args in [
        &["-verifystore", "Root", "layar.nontondrama.vip"][..],
        &["-user", "-verifystore", "Root", "layar.nontondrama.vip"][..],
    ] {
        if let Ok(status) = Command::new("certutil")
            .args(args)
            .creation_flags(CREATE_NO_WINDOW)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
        {
            if status.success() {
                return true;
            }
        }
    }
    false
}

#[cfg(windows)]
fn ensure_local_domain_setup() {
    if is_hosts_mapped() && is_cert_trusted() {
        return;
    }

    let exe_dir = env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(Path::to_path_buf))
        .unwrap_or_else(|| PathBuf::from("."));

    let script_candidates = [
        exe_dir.join("setup-local-domain.ps1"),
        exe_dir.join("scripts").join("setup-local-domain.ps1"),
        PathBuf::from("scripts").join("setup-local-domain.ps1"),
        PathBuf::from("..").join("scripts").join("setup-local-domain.ps1"),
    ];

    let Some(script) = script_candidates.into_iter().find(|p| p.exists()) else {
        return;
    };

    let escaped = script.to_string_lossy().replace('\'', "''");
    let ps_cmd = format!(
        "Start-Process powershell -Verb RunAs -Wait -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','\"{}\"'",
        escaped
    );

    let _ = Command::new("powershell")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps_cmd])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
}

#[cfg(not(windows))]
fn ensure_local_domain_setup() {}

fn main() {
    ensure_local_domain_setup();
    let mut backend_child = start_backend_if_needed();

    let event_loop = EventLoop::new();
    let window = WindowBuilder::new()
        .with_title("Layar — Katalog Film & Serial")
        .with_window_icon(load_window_icon())
        .with_inner_size(LogicalSize::new(1280.0, 840.0))
        .with_min_inner_size(LogicalSize::new(360.0, 600.0))
        .build(&event_loop)
        .expect("Failed to create Layar window");

    let builder = WebViewBuilder::new()
        .with_background_color((16, 17, 21, 255))
        .with_url(SERVER_URL)
        .with_new_window_req_handler(|url| {
            // Block automatic pop-up / ad windows; allow only trusted external targets.
            if is_allowed_external_url(&url) {
                #[cfg(windows)]
                {
                    let _ = Command::new("cmd")
                        .args(["/C", "start", "", &url])
                        .creation_flags(CREATE_NO_WINDOW)
                        .spawn();
                }
            }
            false
        });

    #[cfg(any(
        target_os = "windows",
        target_os = "macos",
        target_os = "ios",
        target_os = "android"
    ))]
    let _webview = builder.build(&window).expect("Failed to initialize WebView");

    #[cfg(not(any(
        target_os = "windows",
        target_os = "macos",
        target_os = "ios",
        target_os = "android"
    )))]
    let _webview = {
        use tao::platform::unix::WindowExtUnix;
        use wry::WebViewBuilderExtUnix;
        let vbox = window.default_vbox().unwrap();
        builder.build_gtk(vbox).expect("Failed to initialize WebView")
    };

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        if let Event::WindowEvent {
            event: WindowEvent::CloseRequested,
            ..
        } = event
        {
            if let Some(child) = backend_child.as_mut() {
                let _ = child.kill();
                let _ = child.wait();
            }
            *control_flow = ControlFlow::Exit;
        }
    });
}
