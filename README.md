# 🐦‍⬛ webcam-meeting-effects

Saia de reuniões com estilo — e volte do mesmo jeito. App web (HTML/CSS/JS, sem build) que usa a sua webcam e reproduz os efeitos de dois reels virais de “sair da reunião”: dissolver-se numa nuvem de corvos ou teleportar para fora do quadro, deixando a cadeira vazia. Funciona no navegador e entra no Google Meet, Zoom ou Teams como câmera virtual via OBS.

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
- **Neste app:** tecla **`C`** (ou botão “Clone de corvos”). Sua imagem se dissolve enquanto corvos desenhados nascem dos pontos do seu corpo, batem asas e voam para fora, com penas caindo; sobra o fundo vazio. Apertar `C` de novo traz você de volta com os corvos retornando.

### 3. Reel `DfC6TSeTzta` — @nicosmartworking — “Meetingport” ⚡

- **Link:** https://www.instagram.com/reel/DfC6TSeTzta/ (enviado duas vezes, é o mesmo vídeo)
- **Legenda:** “This technique is called Meetingport #codingmemes #computerscience #programmingmemes #dragonball”
- **O que acontece na tela:** gravação de um monitor com código e uma janelinha de prévia da webcam. Texto na tela: *“POV: you are introvert so you build a better way to leave meetings”*. O homem aponta para a câmera e depois **toca a testa com dois dedos, em pose de continência** (a pose do teletransporte do Goku); a imagem dele **some instantaneamente** da prévia, deixando só a sala vazia, e **reaparece** quando ele repete o gesto.
- **Prova de que é câmera virtual:** a demonstração passa por três interfaces — prévia genérica, tela de entrada do **Google Meet** (“Stand Up Meeting”, em italiano) e janela do **Zoom Workplace Pro** com “OBS Virtual Camera” selecionada.
- **Som:** efeito sonoro de teleporte; sem fala.
- **Referência:** o *Instant Transmission* (teletransporte) de Dragon Ball.
- **Neste app:** tecla **`T`** (ou botão “Teleporte”). Flash azulado, anéis de energia e linhas de velocidade enquanto você some de uma vez e sobra a sala vazia; `T` de novo e você volta com o flash inverso.

## Como usar

### Só no navegador (testar)

1. Abra o `index.html` (ou a página do GitHub Pages, se ativada). Webcam exige contexto seguro: `https://` ou `http://localhost`. Abrir como arquivo (`file://`) pode bloquear a câmera em alguns navegadores — nesse caso sirva a pasta: `python3 -m http.server 8000` e abra `http://localhost:8000`.
2. Clique em **“Ligar webcam”** e permita o acesso. Sem câmera à mão, use **“Modo demonstração”**: uma silhueta desenhada faz o papel da pessoa e os dois efeitos funcionam igual.
3. **Capture o fundo vazio:** saia do quadro (ou abaixe-se) e clique em **“Capturar fundo vazio”** ou aperte **`B`**. É essa foto da sala vazia que aparece quando você “sai”.
4. Volte, sente-se e aperte **`C`** (corvos) ou **`T`** (teleporte) para sair; aperte a mesma tecla para voltar. Faça a pose do reel para vender o efeito: mãos juntas no peito para os corvos, dois dedos na testa para o teleporte.

### Na reunião de verdade (OBS Virtual Camera)

1. Instale o [OBS Studio](https://obsproject.com/) (grátis).
2. No OBS, adicione uma fonte **“Captura de janela”** (ou “Captura de navegador” apontando para a página) mostrando só o palco do app — aperte **`H`** no app para ocultar a interface e **`F`** para tela cheia, assim só o vídeo aparece.
3. Clique em **“Iniciar câmera virtual”** no OBS.
4. No Google Meet / Zoom / Teams, escolha **“OBS Virtual Camera”** como câmera.
5. Na hora de sair: pose + tecla `C` ou `T`. Para voltar: mesma tecla. E aí sim, desligue a câmera ou saia da chamada de verdade — o efeito é a despedida, não substitui o botão de sair. 😉

> Dica: deixe o app numa janela que você consiga focar sem compartilhar a tela errada. Se compartilhar a tela inteira, todo mundo vê você apertando a tecla.

## Teclas e controles

| Tecla | Ação |
|---|---|
| `B` | Capturar fundo vazio (saia do quadro antes) |
| `C` | Clone de corvos — sair / voltar |
| `T` | Teleporte — sair / voltar |
| `F` | Tela cheia do palco |
| `H` | Ocultar/mostrar a interface |
| `Esc` | Mostrar a interface |

- **Sensibilidade:** controla o quanto a imagem precisa mudar em relação ao fundo para contar como “você”. Se sobrar fantasma seu na cadeira vazia, aumente; se pedaços seus sumirem (roupa da cor da parede), diminua.
- **Som:** efeitos sonoros sintetizados no navegador (sem arquivos). Desligue se for usar o microfone aberto na reunião — ou deixe, que é metade da graça.

## Como funciona (sem IA pesada)

- **Subtração de fundo:** cada quadro da webcam é comparado com a foto do fundo vazio; os pixels que mudaram formam a máscara da pessoa. É a mesma ideia dos filtros dos reels, sem modelo de segmentação.
- **Corvos:** partículas desenhadas em canvas (corpo, asas batendo, bico) nascem de pontos amostrados da máscara do seu corpo e voam para fora enquanto sua imagem desvanece; penas caem durante a transição. Na volta, o caminho inverte.
- **Teleporte:** flash, anéis de energia e linhas de velocidade com a pessoa sumindo de uma vez — fiel ao reel, que é instantâneo.
- Tudo roda localmente no navegador; nenhum vídeo sai da sua máquina.

## Limitações honestas

- **Câmera fixa e luz estável são essenciais.** Se a câmera mexer, a luz mudar ou alguém passar atrás, a máscara vaza e aparece “fantasma”.
- Roupa muito parecida com a cor da parede pode furar a máscara; ajuste a sensibilidade.
- Sem fundo capturado, o app usa o quadro atual como fundo — a “cadeira vazia” pode mostrar você congelado. Capture o fundo sempre que mudar de lugar.
- O gatilho é tecla/botão, não gesto: nos reels o gesto (mãos no peito / dedos na testa) dispara o efeito; aqui você faz a pose e aperta a tecla. Detecção de gesto com MediaPipe Hands é um próximo passo natural.
- O app não é uma câmera virtual por si só: quem faz esse papel é o OBS. Sem OBS, ele serve para gravar a tela ou brincar no navegador.

## Estrutura

```
index.html   página e controles
style.css    visual
app.js       webcam, subtração de fundo, corvos, teleporte, som
README.md    este arquivo
```

Sem dependências, sem build. Qualquer servidor estático (ou GitHub Pages) serve.

## Créditos

Efeitos inspirados nos reels de [@nicosmartworking](https://www.instagram.com/nicosmartworking/) (“Itachi Karasu Bunshin no Meeting” e “Meetingport”). Implementação original em canvas, sem código nem mídia dos vídeos. Naruto e Dragon Ball pertencem aos seus respectivos detentores; isto é uma brincadeira de fã, sem afiliação.
