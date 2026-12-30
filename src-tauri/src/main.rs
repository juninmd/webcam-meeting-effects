#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! Lado nativo: recebe os quadros já prontos da página e os entrega à câmera virtual
//! (Windows e Linux), leva os sons ao microfone virtual (Linux) e abre a janela do Meet (Windows e macOS).

#[cfg_attr(windows, path = "camera_windows.rs")]
#[cfg_attr(target_os = "linux", path = "camera_linux.rs")]
#[cfg_attr(target_os = "macos", path = "camera_none.rs")]
mod camera;

#[cfg_attr(target_os = "linux", path = "audio_linux.rs")]
#[cfg_attr(not(target_os = "linux"), path = "audio_none.rs")]
mod audio;

mod meet;
#[cfg(feature = "selftest")]
mod selftest;

use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request};
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{Manager, State, WindowEvent};

pub const WIDTH: usize = 1280;
pub const HEIGHT: usize = 720;

#[derive(Default)]
struct App {
    camera: Mutex<Option<camera::Camera>>,
    audio: Mutex<Option<audio::Audio>>,
}

#[derive(serde::Serialize)]
struct CameraStatus {
    os: &'static str,
    ready: bool,
    connected: bool,
    name: String,
    error: String,
}

#[derive(serde::Serialize)]
pub struct AudioStatus {
    pub ready: bool,
    pub mic: String,
    pub error: String,
}

/// Abre a câmera virtual se ainda não estiver aberta; a página chama a cada 2 segundos,
/// então instalar o que falta com o app aberto já resolve.
#[tauri::command(async)]
fn camera_status(app: State<'_, App>) -> CameraStatus {
    let mut slot = app.camera.lock().unwrap();
    let mut error = String::new();
    if slot.as_ref().is_some_and(|c| !c.alive()) {
        *slot = None;
    }
    if slot.is_none() {
        match camera::Camera::open() {
            Ok(c) => *slot = Some(c),
            Err(e) => error = e,
        }
    }
    CameraStatus {
        os: std::env::consts::OS,
        ready: slot.is_some(),
        connected: slot.as_ref().is_some_and(|c| c.connected()),
        name: slot.as_ref().map(|c| c.name()).unwrap_or_default(),
        error,
    }
}

/// Um quadro RGBA de 1280x720.
#[tauri::command(async)]
fn push_frame(request: Request<'_>, app: State<'_, App>) -> Result<(), String> {
    let InvokeBody::Raw(rgba) = request.body() else {
        return Err("esperava bytes".into());
    };
    if rgba.len() != WIDTH * HEIGHT * 4 {
        return Err("tamanho de quadro inválido".into());
    }
    match app.camera.lock().unwrap().as_mut() {
        Some(camera) => camera.send(rgba),
        None => Ok(()),
    }
}

#[tauri::command(async)]
fn audio_start(app: State<'_, App>) -> AudioStatus {
    let mut slot = app.audio.lock().unwrap();
    if slot.as_ref().is_some_and(|a| !a.alive()) {
        *slot = None;
    }
    if slot.is_none() {
        match audio::Audio::open() {
            Ok(a) => *slot = Some(a),
            Err(error) => return AudioStatus { ready: false, mic: String::new(), error },
        }
    }
    AudioStatus { ready: true, mic: audio::MIC_NAME.into(), error: String::new() }
}

/// Amostras f32 mono a 48 kHz.
#[tauri::command(async)]
fn audio_play(request: Request<'_>, app: State<'_, App>) -> Result<(), String> {
    let InvokeBody::Raw(pcm) = request.body() else {
        return Err("esperava bytes".into());
    };
    match app.audio.lock().unwrap().as_ref() {
        Some(audio) => audio.play(pcm),
        None => Ok(()),
    }
}

/// A webcam é espelhada na tela do app, mas os outros devem ver a imagem na orientação real.
/// Entrega cada linha com os pixels de trás para a frente.
#[allow(dead_code)]
pub fn unmirrored_rows(rgba: &[u8]) -> impl Iterator<Item = impl Iterator<Item = &[u8]>> {
    rgba.chunks_exact(WIDTH * 4).map(|row| row.chunks_exact(4).rev())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .manage(App::default())
        .manage(meet::Meet::default())
        .on_permission_request(|_, kind| match kind {
            // Vale para a janela principal, que só carrega a própria página; o sistema ainda pede a permissão dele.
            PermissionKind::Camera | PermissionKind::Microphone => PermissionResponse::Allow,
            _ => PermissionResponse::Default,
        })
        .setup(|app| {
            #[cfg(target_os = "linux")]
            if let Some(window) = app.get_webview_window("main") {
                window.with_webview(|w| {
                    use webkit2gtk::{SettingsExt, WebViewExt};
                    if let Some(s) = w.inner().settings() {
                        s.set_enable_media_stream(true);
                    }
                })?;
            }
            #[cfg(feature = "selftest")]
            selftest::start(app.handle().clone());
            let _ = app;
            Ok(())
        })
        // Sem a janela principal, a reunião ficaria sem imagem: durante a chamada, ela só é minimizada.
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" && window.get_webview_window(meet::LABEL).is_some() {
                    api.prevent_close();
                    let _ = window.minimize();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            camera_status,
            push_frame,
            audio_start,
            audio_play,
            meet::open_meeting,
            meet::meet_connect,
            meet::meet_answer,
            #[cfg(feature = "selftest")]
            selftest::selftest_report,
        ])
        .build(tauri::generate_context!())
        .expect("não consegui abrir o app")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                // Encerra a câmera e desfaz o microfone virtual.
                let state = app.state::<App>();
                state.camera.lock().unwrap().take();
                state.audio.lock().unwrap().take();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unmirrors_each_row() {
        let mut rgba = vec![0u8; WIDTH * HEIGHT * 4];
        rgba[0] = 7; // primeiro pixel da primeira linha
        let first = unmirrored_rows(&rgba).next().unwrap().last().unwrap()[0];
        assert_eq!(first, 7);
    }
}
