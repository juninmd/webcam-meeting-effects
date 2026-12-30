# AGENTS.md - Meeting Effects

App desktop (Tauri 2, TypeScript e Rust) que faz a pessoa sumir da reunião com um gesto diante da webcam. Uso e instalação: [README.md](README.md).

## Estrutura
- `app/src/`: `gestures.ts` reconhece os gestos, `effects.ts` desenha, `sounds.ts` sintetiza os sons, `main.ts` cuida da câmera, dos estados e da tela.
- `app/src/meeting.ts` e `meet-page.ts`: levam imagem e som à reunião. No Windows e no macOS, por WebRTC local até a janela do Meet; no Linux, por câmera e microfone virtuais.
- `src-tauri/`: lado nativo e instaladores.
- `tests/`: lógica em `*.test.ts`; `e2e/` usa o app instalado e só roda no CI.

## Comandos
- `npm ci`
- `npm test`: gestos e link da reunião
- `npm run check`: tipos
- `npm run build`: baixa os modelos e gera a página em `dist/`
- `cd src-tauri && cargo test`: precisa de `dist/` e, no Linux, de `libwebkit2gtk-4.1-dev`
- `npm run tauri dev`: no Windows, rode antes `scripts/build-softcam.sh`

## Convenções
- Textos, comentários e documentação em português; commits no padrão Conventional Commits.
- Efeitos, nomes e sons são criações originais: nada de personagens, símbolos ou áudio de terceiros.
- O app não pode exigir outro programa (OBS, VB-CABLE, BlackHole).
- `meetPage` é enviada como texto para a página do Meet: não pode usar nada de fora do próprio corpo.
- Comando novo do Tauri entra em `src-tauri/build.rs` e em `capabilities/`. A página do Meet só pode chamar `meet_connect`.

## CI e publicação
- `app.yml` compila e testa Windows, Linux e macOS. Na `main`, publica os instaladores se a versão ainda não existir.
- A versão fica em `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json` e `src-tauri/Cargo.toml`.
- `validate.yml` chama a validação padrão do `juninmd/base-actions`.
