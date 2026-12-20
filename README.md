# Hub Casa

Bolinha na tela (irmã do Hub do trabalho, em âmbar) para tirar a bagunça da área de trabalho.
Clique nela e abre um painel. A primeira aba é o **Início**:

- saudação, previsão do tempo da sua cidade (Open-Meteo, sem cadastro) e dos próximos 3 dias;
- **tocando agora**: o que estiver tocando no PC (Spotify, YouTube no navegador...), com capa e controles;
- **mais usados**: o app mede quanto tempo cada programa fica em primeiro plano (só no seu PC, sem contar o tempo
  parado) e monta a lista sozinho, conforme você usa. Antes de ter medição, usa o que foi aberto pelo Hub;
- **lembretes** (com data e hora, o Windows avisa), **agenda** (semana à vista, avisa 15 min antes) e **notas**;
- **Integrações**: cada pessoa conecta os apps dela. Tipos prontos: Notion (token + página), webhook (n8n, Make,
  Zapier, Home Assistant, IFTTT, Apps Script; recebe um POST em JSON com `origem`, `evento`, `titulo`, `texto`,
  `quando`), Discord, Slack, Telegram (bot) e ntfy (notificação no celular). Em cada uma você escolhe o que ela recebe:
  **Notas** (botão de enviar em cada nota), **Avisos** (lembretes e agenda também chegam lá) e, no webhook, **Botão**
  (vira uma ação rápida no topo do Início, como "Luz da sala"). Tokens e endereços ficam no Gerenciador de Credenciais
  do Windows, nunca no arquivo de dados.

Depois vêm as outras abas:

- **Atalhos**: categorias (Jogos, Navegadores, Programas e as que você criar). Clique numa categoria e ela abre um
  carrossel: gire com a roda do mouse, arrastando ou com ← →, e Enter ou clique no item do meio abre o programa.
  Digitar uma letra pula para o item com aquela inicial. Clique direito edita (renomear, trocar capa, mover de
  categoria, reordenar, tirar).
- **Modo**: Do tema, Escuro, Claro ou igual ao Windows. Vale para o painel e para os sites das abas (YouTube,
  ChatGPT, Discord... ficam claros ou escuros junto).
- **Sites** (ícones no topo): WhatsApp, Discord, Instagram (formato de celular), Spotify (toca dentro do app), YouTube,
  Claude Code (claude.ai/code) e ChatGPT. O login de cada um fica salvo; janelas de login (Google, Apple, Microsoft)
  abrem dentro do app. Em Aparência dá para desligar qualquer um, religar o Notion e adicionar outros sites.

## Aparência (botão de paleta no topo)

- **Rosto do Hub**: monte a cara da bolinha por partes, com prévia ao vivo. Moldura (anéis, simples, HUD, orbe, art
  déco, hexágono, pixel), olhos (barras, pontos, felizes, visor, quadrados, sonolentos), boca, acessório (telhado,
  antena, fone, coroa, chifres), cores do anel, dos detalhes, dos olhos e do vidro, e as animações (piscar, girar,
  respirar).
- **Temas prontos**: trocam rosto e painel juntos. São eles: Âmbar, Pixel, Art déco sombrio (clima Deadlock), Arcano
  dourado (clima LoL), HUD holográfico (clima Jarvis), Orbe (assistente de voz), Neon, Terminal e Papel (claro).
  Os temas só se inspiram no clima dos jogos e assistentes, sem usar nenhuma arte, logo ou nome oficial.
- **Cores do painel**: destaque, segunda cor, fundo, texto, cantos e fonte, por cima do tema escolhido.

A fonte do tema Pixel (Pixelify Sans, licença OFL) vai junto no app, em `ui/fontes/`.

## De onde vêm os atalhos

- **Instalados**: a mesma lista do Menu Iniciar (programas, apps da Microsoft Store, jogos), mais os jogos da Epic.
  Jogos são reconhecidos pela pasta de instalação (Steam, Riot, Epic, Battle.net, Ubisoft, EA, Xbox...). Vem agrupada
  pela categoria sugerida, com as ferramentas do Windows no fim. Nada vem marcado: você escolhe o que entra.
- **Steam**: adiciona de uma vez todos os jogos instalados na Steam, com a capa.
- **Arrastar e soltar**: solte arquivos ou atalhos em cima da bolinha (ou no painel fixado). Se vierem da área de
  trabalho, dá para tirá-los de lá: vão para `%APPDATA%\dev.hubcasa.app\guardados`, e tirar do Hub devolve o atalho
  para a área de trabalho. Os da área de trabalho pública pedem permissão de administrador uma vez.

## Detalhes

- Os dados ficam em `%APPDATA%\dev.hubcasa.app\atalhos.json`. Ícones (256 px) e capas ficam em cache na mesma pasta.
- Capa de jogo da Steam: a 600×900 do servidor da Steam; sem internet, usa a do cache local da Steam (300×450).
- O painel recolhe ao clicar fora quando está em Atalhos. O alfinete deixa ele aberto. WhatsApp e Instagram não
  recolhem sozinhos.
- Arraste a bolinha para onde quiser: ela lembra a posição. Começa na borda direita, a 40% da altura (o Hub do
  trabalho fica em 60%).
- O app inicia com o Windows (versão instalada) e fica na bandeja. "Fechar o Hub Casa" na bandeja encerra.
- As páginas do WhatsApp e do Instagram não têm acesso a nenhum comando do app. Links que abririam outra janela vão
  para o navegador padrão.

## Compilar

Pré-requisitos: Rust (rustup), Visual Studio Build Tools (C++) e Node.

```powershell
npm install
npm run dev      # desenvolvimento
npm run build    # instalador em src-tauri/target/release/bundle/nsis
```

A interface é HTML/JS puro em `ui/`, sem build. No navegador (`ui/index.html#painel`) ela roda com dados de exemplo.
