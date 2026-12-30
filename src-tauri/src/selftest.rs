//! Só no CI (`--features selftest`), para o macOS, onde não há como controlar o WKWebView de fora:
//! abre a janela do Meet com a figura de demonstração e imprime o que chegou à página.

use std::{thread, time::Duration};
use tauri::{AppHandle, Manager};

const PROBE: &str = include_str!("../../tests/e2e/meet-probe.js");

pub fn start(app: AppHandle) {
    app.add_capability(
        r#"{"identifier":"selftest","windows":["main","meet"],"remote":{"urls":["https://meet.google.com/*"]},"permissions":["allow-selftest-report"]}"#,
    )
    .expect("permissão do teste");
    thread::spawn(move || {
        let wait = |s| thread::sleep(Duration::from_secs(s));
        let main = app.get_webview_window("main").unwrap();
        wait(8);
        main.eval(
            "document.querySelector('#btn-demo').click();\
             document.querySelector('#meet-link').value = 'abc-defg-hij';\
             document.querySelector('#meet').requestSubmit();\
             setInterval(() => document.querySelector('.card button').click(), 6000);",
        )
        .unwrap();
        wait(25);
        let Some(meet) = app.get_webview_window("meet") else {
            println!("SELFTEST {{\"error\":\"a janela do Meet não abriu\"}}");
            std::process::exit(1);
        };
        let probe = PROBE.replace("export async", "async");
        meet.eval(format!(
            "{probe}\nmeetProbe(30).catch((e) => ({{ error: String(e), url: location.href }}))\
             .then((r) => window.__TAURI_INTERNALS__.invoke('selftest_report', {{ result: JSON.stringify(r) }}));"
        ))
        .unwrap();
        wait(90);
        println!("SELFTEST {{\"error\":\"sem resposta da página do Meet\",\"url\":\"{:?}\"}}", meet.url());
        std::process::exit(1);
    });
}

#[tauri::command]
pub fn selftest_report(result: String) {
    println!("SELFTEST {result}");
    std::process::exit(0);
}
