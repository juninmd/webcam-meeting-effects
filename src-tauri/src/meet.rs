//! Janela do Google Meet dentro do app. O script da página pede a imagem e o som com
//! `meet_connect`; a janela principal responde com `meet_answer`. Só a negociação passa por aqui:
//! imagem e som vão direto de uma janela para a outra.

use std::collections::HashMap;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use tauri::async_runtime::{channel, Sender};
use tauri::webview::{NewWindowResponse, PermissionResponse};
use tauri::{AppHandle, Emitter, Manager, State, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent};

pub const LABEL: &str = "meet";

#[derive(Default)]
pub struct Meet {
    next: AtomicU32,
    waiting: Mutex<HashMap<u32, Sender<String>>>,
}

#[derive(Clone, serde::Serialize)]
struct Offer {
    id: u32,
    offer: String,
}

fn is_meet(url: &Url) -> bool {
    url.scheme() == "https" && url.host_str() == Some("meet.google.com") && url.port().is_none()
}

#[tauri::command(async)]
pub fn open_meeting(app: AppHandle, url: Url, script: String) -> Result<(), String> {
    if !is_meet(&url) {
        return Err("esse link não é do Google Meet".into());
    }
    if let Some(w) = app.get_webview_window(LABEL) {
        w.navigate(url).map_err(|e| e.to_string())?;
        let _ = w.unminimize();
        return w.set_focus().map_err(|e| e.to_string());
    }
    let builder = WebviewWindowBuilder::new(&app, LABEL, WebviewUrl::External(url))
        .title("Google Meet - Meeting Effects")
        .inner_size(1200.0, 800.0)
        .initialization_script(script)
        // A câmera e o microfone de verdade ficam com a janela principal.
        .on_permission_request(|_, _| PermissionResponse::Default)
        .on_new_window(|url, _| {
            if matches!(url.scheme(), "http" | "https") {
                let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
            }
            NewWindowResponse::Deny
        });
    // No Windows, as duas janelas dividem o mesmo WebView2, que exige opções iguais.
    #[cfg(windows)]
    let builder = match app.config().app.windows.first().and_then(|w| w.additional_browser_args.clone()) {
        Some(args) => builder.additional_browser_args(&args),
        None => builder,
    };
    // O WKWebView não informa a versão do Safari, e o Meet precisa dela para liberar as chamadas.
    #[cfg(target_os = "macos")]
    let builder = builder.user_agent(concat!(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) ",
        "Version/18.6 Safari/605.1.15 MeetingEffects/", env!("CARGO_PKG_VERSION")
    ));
    #[cfg(target_os = "macos")]
    let builder = builder.background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled);
    let window = builder.build().map_err(|e| e.to_string())?;
    let handle = app.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::Destroyed = event {
            let _ = handle.emit_to("main", "meet-closed", ());
        }
    });
    Ok(())
}

/// Chamado pela página do Meet: entrega o pedido à janela principal e espera a resposta.
#[tauri::command]
pub async fn meet_connect(app: AppHandle, meet: State<'_, Meet>, offer: String) -> Result<String, String> {
    let id = meet.next.fetch_add(1, Ordering::Relaxed);
    let (tx, mut rx) = channel(1);
    {
        // Um pedido novo substitui o anterior, que pode ter sido abandonado pela página.
        let mut waiting = meet.waiting.lock().unwrap();
        waiting.clear();
        waiting.insert(id, tx);
    }
    app.emit_to("main", "meet-offer", Offer { id, offer }).map_err(|e| e.to_string())?;
    match rx.recv().await {
        Some(answer) if !answer.is_empty() => Ok(answer),
        _ => Err("o app não conseguiu preparar a imagem".into()),
    }
}

#[tauri::command]
pub fn meet_answer(meet: State<'_, Meet>, id: u32, answer: String) {
    if let Some(tx) = meet.waiting.lock().unwrap().remove(&id) {
        let _ = tx.try_send(answer);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_meet_opens_inside_the_app() {
        let ok = |s: &str| is_meet(&Url::parse(s).unwrap());
        assert!(ok("https://meet.google.com/abc-defg-hij"));
        for bad in ["http://meet.google.com/", "https://meet.google.com.evil.com/", "https://meet.google.com@evil.com/", "https://meet.google.com:8443/"] {
            assert!(!ok(bad), "{bad}");
        }
    }
}
