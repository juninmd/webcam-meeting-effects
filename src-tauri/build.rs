fn main() {
    // Declarados aqui, os comandos só valem para as janelas listadas em capabilities/.
    // Sem isso, a página do Meet poderia chamar todos.
    let commands = &["camera_status", "push_frame", "audio_start", "audio_play", "open_meeting", "meet_connect", "meet_answer", "selftest_report"];
    let attributes = tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(commands));
    tauri_build::try_build(attributes).expect("configuração do Tauri");
}
