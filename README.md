# Meeting Effects

Faça um gesto diante da webcam e suma da reunião; repita o gesto e volte. App para Windows, Linux e macOS, com um instalador só: não precisa de OBS, VB-CABLE nem outro programa. São oito efeitos com visual, nomes e sons originais.

| Tecla | Efeito | Gesto |
|---|---|---|
| `1` | Salto de luz | Dois dedos juntos na testa |
| `2` | Revoada | Aproxime e junte as mãos no peito |
| `3` | Cortina de fumaça | Duas palmas abertas para a câmera |
| `4` | Anel boreal | Desenhe um círculo com o indicador |
| `5` | Poeira ao vento | Abra a mão e feche o punho |
| `6` | Sinal perdido | Uma palma aberta e parada por 1 segundo |
| `7` | Modo vidro | Passe a mão aberta na frente do rosto |
| `8` | Gelo quebrado | Cruze os punhos em X, mãos para cima |

## Usar

1. Abra o app. A webcam liga sozinha.
2. Saia do quadro por uns 3 segundos. O app fotografa a sala vazia sozinho, avisa com um bipe e guarda a foto para a próxima vez.
3. Entre na reunião:
   - **Windows e macOS:** cole o link do Google Meet no app e clique em **Entrar no Meet**. A reunião abre em uma janela do app, já com a sua imagem, a sua voz e os sons.
   - **Linux:** no navegador, escolha a câmera **Meeting Effects Camera** e o microfone **Meeting Effects Mic**.
4. Faça um gesto. Pode minimizar o app ou deixá-lo atrás da reunião.

O quadro no topo do app mostra o que está pronto e o que falta. Depois de cada gesto, baixe as mãos antes do próximo. Um gesto que dispare sem querer pode ser desligado no cartão do efeito.

## Instalar

Os instaladores ficam em [Releases](https://github.com/juninmd/webcam-meeting-effects/releases/latest). O app não é assinado com certificado pago, então Windows e macOS mostram um aviso na primeira vez.

### Windows

1. Rode `Meeting-Effects-Windows.exe`. Se aparecer o aviso do SmartScreen, clique em **Mais informações** e **Executar assim mesmo**.
2. Aceite o pedido de administrador, que registra a câmera virtual.

A câmera **Meeting Effects Camera** também aparece no Zoom, no Teams e no Meet aberto no navegador. Por esse caminho vai só a imagem: para os outros ouvirem os sons, entre no Meet pelo app.

### Linux

Para Ubuntu, Debian e derivados:

1. `sudo apt install ./Meeting-Effects-Linux.deb`. Isso instala também o módulo de câmera virtual do kernel (`v4l2loopback`), que vem da própria distribuição.
2. Com Secure Boot ligado, o sistema pede para autorizar a chave do módulo e reiniciar.

O app cria o microfone **Meeting Effects Mic** sozinho quando abre.

Se outro programa já configurou o `v4l2loopback`, o app usa a câmera virtual que existir.

### macOS

1. Arraste o Meeting Effects para Aplicativos. Na primeira vez, autorize em **Ajustes do Sistema > Privacidade e Segurança > Abrir Mesmo Assim**.
2. Permita a câmera e o microfone quando o sistema pedir.

A Apple só aceita câmeras virtuais assinadas por uma conta paga de desenvolvedor. Por isso, no macOS, o app funciona só com o Google Meet, pela janela própria.

### Sobre a reunião pelo app

- Se a janela do Meet pedir login, entre com a sua conta Google; ele fica salvo no app. Se o Google recusar o login ali, entre como convidado pelo link da reunião.
- Mantenha o app aberto durante a chamada. Fechar a janela principal apenas a minimiza.
- Use fones para evitar eco. Se os outros não ouvirem os efeitos, desligue o [cancelamento de ruído](https://support.google.com/meet/answer/9919960) do Meet.
- O botão de silenciar do Meet corta a voz e os sons.

## Limitações

- A câmera deve ficar parada. Se ela ou a luz mudar, saia do quadro por alguns segundos para renovar a foto.
- Luz fraca, mãos na borda do quadro ou computador lento atrapalham os gestos.
- Tudo roda no seu computador; o app não envia vídeo a ninguém além da reunião.

## Desenvolver

```
npm install
npm run tauri dev        # precisa de Rust; no Windows, rode antes scripts/build-softcam.sh
npm test                 # lógica dos gestos
```

```
app/src/        TypeScript: gestos, efeitos, sons, tela e a ponte com a janela do Meet
src-tauri/      Rust: janela do Meet, câmera e microfone virtuais, instaladores
tests/e2e/      app instalado + webcam simulada, lido pelo Chrome e pela página do Meet
```

O GitHub Actions compila e testa os três sistemas. Ao mesclar na `main` com uma versão nova em `package.json` e `src-tauri/tauri.conf.json`, publica os instaladores.

## Créditos

A ideia de sair da reunião com um gesto veio dos reels de [@nicosmartworking](https://www.instagram.com/nicosmartworking/). Implementação original, sem código, mídia ou personagens de terceiros. Componentes usados: [THIRD_PARTY.md](THIRD_PARTY.md).
