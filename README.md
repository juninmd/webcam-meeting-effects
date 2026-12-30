# 🐦‍⬛ webcam-meeting-effects

Faça um gesto diante da webcam e suma da reunião; repita o gesto e volte. São oito efeitos com visual, nomes e sons originais, em uma página web sem build (HTML/CSS/JS), que entra no Google Meet, Zoom ou Teams como câmera virtual via OBS.

## Os vídeos de referência (o que cada um faz)

Os links foram enviados pelo Antonio em 27/12/2026. Descrições feitas a partir da leitura dos reels (legenda, texto na tela e análise de conteúdo do Instagram).

### 1. Reel `DhVCbgntaC4` — @gab.gouvea — ⚠️ não é sobre reunião

- **Link:** https://www.instagram.com/reel/DhVCbgntaC4/
- **O que acontece:** vídeo animado/explicativo em português sobre o projeto gratuito de GitHub **“Echo Dot Assist”**, que remove a Alexa de um Echo Dot e coloca o Claude ou o ChatGPT para responder no lugar, com o Home Assistant comandando a casa (luz, TV, persiana) e sem a Amazon “escutar”. Mostra o Echo Dot sobre a mesa, diagramas de conexão local, instalação guiada passo a passo pelo Claude Code via USB/Wi-Fi, e termina pedindo para comentar “ALEXA” para receber o link no direct.
- **Relação com este repo:** nenhuma direta — não há efeito de webcam nem saída de reunião nesse vídeo. Ele está anotado aqui porque foi um dos links enviados; nenhum efeito deste app foi derivado dele. Se a intenção era outro reel, é só trocar o link que a gente adiciona o efeito correspondente.

### 2. Reel `Dg752p2hWC5` — @nicosmartworking — “Itachi Karasu Bunshin no Meeting” 🐦‍⬛

- **Link:** https://www.instagram.com/reel/Dg752p2hWC5/
- **Legenda:** “Itachi Karasu Bunshin no Meeting #codingmemes #computerscience #programmingmemes #naruto”
- **O que acontece na tela:** gravação da tela do monitor. Texto na tela: *“POV: you find a better way to leave meetings”*. Um homem de fone e camiseta preta está sentado diante da webcam; ele gesticula, junta as mãos em posição de oração no peito (selo de mão estilo Naruto) e o efeito dispara: o corpo dele **se dissolve numa nuvem girando de penas/corvos pretos que voam para fora do quadro**, deixando a cadeira vazia. Depois de um instante o efeito inverte e ele **reaparece** na mesma pose. A sequência se repete algumas vezes.
- **Prova de que é câmera virtual:** o vídeo mostra o mesmo efeito funcionando dentro da tela de pré-entrada do **Zoom**, com “OBS Virtual Camera” selecionada nas configurações de vídeo. Na interface aparece ainda um HUD em italiano: *“PRONTO: mani unite al petto (x V) per sparire”* / *“INVISIBLE: mani unite al petto (x R1) per riapparire”* (mãos unidas no peito para sumir/reaparecer).
- **Som:** trilha orquestral dramática/cinematográfica, sem fala.
- **Referência:** o *Karasu Bunshin* (clone de corvos) do Itachi Uchiha, de Naruto.
- **Neste app:** serviu de inspiração para a **Revoada**, uma criação própria (sem personagens, símbolos nem áudio da série).

### 3. Reel `DfC6TSeTzta` — @nicosmartworking — “Meetingport” ⚡

- **Link:** https://www.instagram.com/reel/DfC6TSeTzta/ (enviado duas vezes, é o mesmo vídeo)
- **Legenda:** “This technique is called Meetingport #codingmemes #computerscience #programmingmemes #dragonball”
- **O que acontece na tela:** gravação de um monitor com código e uma janelinha de prévia da webcam. Texto na tela: *“POV: you are introvert so you build a better way to leave meetings”*. O homem aponta para a câmera e depois **toca a testa com dois dedos, em pose de continência** (a pose do teletransporte do Goku); a imagem dele **some instantaneamente** da prévia, deixando só a sala vazia, e **reaparece** quando ele repete o gesto.
- **Prova de que é câmera virtual:** a demonstração passa por três interfaces — prévia genérica, tela de entrada do **Google Meet** (“Stand Up Meeting”, em italiano) e janela do **Zoom Workplace Pro** com “OBS Virtual Camera” selecionada.
- **Som:** efeito sonoro de teleporte; sem fala.
- **Referência:** o *Instant Transmission* (teletransporte) de Dragon Ball.
- **Neste app:** serviu de inspiração para o **Salto de luz**, também uma criação própria.

## Efeitos e gestos

| Tecla | Efeito | Gesto | O que acontece |
|---|---|---|---|
| `1` ou `T` | Salto de luz | Dois dedos juntos na testa | O corpo afina em uma coluna de luz e some |
| `2` ou `C` | Revoada | Aproxime as mãos e junte-as no peito | Você se desfaz em um bando de pássaros escuros |
| `3` | Cortina de fumaça | Duas palmas abertas para a câmera | A fumaça fecha e, quando abre, a cadeira está vazia |
| `4` | Anel boreal | Desenhe um círculo com o indicador | Um anel de luz se abre e puxa você |
| `5` | Poeira ao vento | Abra a mão e feche o punho | Você vira grãos levados pelo vento |
| `6` | Sinal perdido | Uma palma aberta e parada por 1 segundo | A imagem quebra em blocos |
| `7` | Modo vidro | Passe a mão aberta na frente do rosto | Sobra só um contorno transparente, que se mexe com você |
| `8` | Gelo quebrado | Cruze os punhos em X, mãos para cima | O gelo cobre a tela e se parte em cacos |

O mesmo gesto liga e desliga. Fazer outro gesto enquanto está sumido também traz você de volta, com a animação dele. Depois de cada disparo, baixe as mãos antes do próximo gesto.

Um gesto que dispare sem querer nas suas reuniões pode ser desligado no cartão do efeito (a escolha fica salva). Os mais fáceis de acontecer por acaso são o 5 e o 6.

## Como usar

1. Sirva a pasta e abra no Chrome ou Edge: `python3 -m http.server 8000` e `http://localhost:8000`. A webcam exige `https://` ou `localhost`.
2. Clique em **Ligar webcam**. Os modelos de gesto (uns 20 MB) vêm da internet na primeira vez.
3. Clique em **Capturar fundo vazio** (`B`) e saia do quadro. A foto é tirada sozinha, com um bipe, quando não houver ninguém.
4. Volte e faça um gesto. A barra no cartão mostra o gesto sendo reconhecido.

Sem câmera, o **Modo demonstração** mostra os oito efeitos com uma figura desenhada.

### Imagem na reunião (OBS)

1. No [OBS Studio](https://obsproject.com/), adicione uma **Captura de janela** com a página. No app, `H` esconde a interface.
2. Clique em **Iniciar câmera virtual** e, no Meet, escolha **OBS Virtual Camera**.
3. Deixe a janela do app **visível**, ao lado do Meet. Minimizada, em outra aba ou totalmente coberta, o navegador pausa a página e os gestos param.

### Som na reunião

A câmera virtual do OBS leva só imagem. Por padrão, **só você ouve os efeitos**. Para os outros ouvirem:

1. Instale um cabo de áudio virtual: [VB-CABLE](https://vb-audio.com/Cable/) (Windows/Mac) ou [BlackHole](https://github.com/ExistentialAudio/BlackHole) (Mac).
2. No app, clique em **Enviar os sons para a reunião** e escolha o seu microfone e a entrada do cabo (`CABLE Input` ou `BlackHole`). O app mistura a sua voz com os efeitos.
3. No Meet, escolha o cabo (`CABLE Output` ou `BlackHole`) como microfone.
4. No Meet, desligue o [cancelamento de ruído](https://support.google.com/meet/answer/9919960), que pode apagar os efeitos.
5. Use fones, para não dar eco.

Fechar a página interrompe também a sua voz na reunião, porque ela passa pelo app.

## Outras teclas

`B` fundo vazio · `F` tela cheia · `H` interface · `Esc` mostrar interface

## Como funciona

- **Gestos:** o MediaPipe encontra os pontos das mãos e o rosto; `gestures.js` transforma isso em gestos, com tempo mínimo de pose para evitar disparos por acaso.
- **Recorte da pessoa:** modelo de segmentação do MediaPipe. Se os modelos não carregarem, o app compara o quadro com o fundo vazio e funciona só pelas teclas.
- **Efeitos:** desenhados em canvas; a volta é a mesma animação ao contrário.
- **Sons:** sintetizados na hora, sem arquivos de áudio.
- Os modelos rodam no navegador; nenhum vídeo sai da sua máquina.

## Limitações

- Câmera fixa. Se ela ou a luz mudar, capture o fundo de novo.
- Mãos muito na borda do quadro, luz fraca ou computador lento atrapalham os gestos.
- Os efeitos são só imagem: para sair de verdade, use o botão da reunião.

## Estrutura e testes

```
index.html, style.css   página
app.js                  câmera, modelos, estados, controles
gestures.js             reconhecimento dos gestos
effects.js              desenho dos efeitos
sounds.js               sons
tests/                  testes dos gestos: node --test
```

## Créditos

Implementação original, sem código, mídia ou personagens dos vídeos de referência. A ideia de sair da reunião com um gesto veio dos reels de [@nicosmartworking](https://www.instagram.com/nicosmartworking/). Modelos: [MediaPipe](https://ai.google.dev/edge/mediapipe) (Apache 2.0).
