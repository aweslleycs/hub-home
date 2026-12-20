# Hub Home

![Rostos dos temas do Hub Home](docs/prints/rostos.png)

Uma bolinha que fica num canto da tela do Windows e organiza o seu dia a dia: atalhos de jogos e programas num
carrossel, WhatsApp, Discord, Spotify, YouTube, Claude e ChatGPT em abas, e uma tela inicial com clima, lembretes,
agenda, notas e o que está tocando. A ideia é deixar a área de trabalho vazia sem perder nada de vista.

| Início | Atalhos em carrossel | Modo claro |
| :---: | :---: | :---: |
| ![Tela Início](docs/prints/inicio.png) | ![Carrossel de jogos](docs/prints/carrossel.png) | ![Início no modo claro](docs/prints/inicio-claro.png) |

## Sumário

- [Baixar e instalar](#baixar-e-instalar)
- [Primeiros passos](#primeiros-passos)
- [Início](#início)
- [Atalhos](#atalhos)
- [Abas de sites](#abas-de-sites)
- [Notificações](#notificações)
- [Modo jogo](#modo-jogo)
- [Integrações](#integrações)
- [Aparência](#aparência)
- [Teclado e mouse](#teclado-e-mouse)
- [Privacidade](#privacidade)
- [Onde ficam os dados](#onde-ficam-os-dados)
- [Perguntas frequentes](#perguntas-frequentes)
- [Compilar a partir do código](#compilar-a-partir-do-código)
- [Licença](#licença)

## Baixar e instalar

1. Baixe o `Hub.Home_x.y.z_x64-setup.exe` na página de [Releases](../../releases).
2. Rode o instalador. Ele instala só para o seu usuário e não pede administrador.
3. O instalador não é assinado digitalmente, então o Windows pode mostrar "O Windows protegeu o computador".
   Clique em **Mais informações → Executar assim mesmo**.

**Requisitos:** Windows 10 (versão 1809 ou mais nova) ou Windows 11, 64 bits. O app usa o WebView2 da Microsoft,
que já vem no Windows 11 e na maioria dos Windows 10. Se faltar, o instalador baixa sozinho (precisa de internet
nessa hora).

O app abre com o Windows e fica na bandeja do sistema (perto do relógio). Para fechar de vez: clique direito no
ícone da bandeja → **Fechar**.

## Primeiros passos

1. **Abra o painel:** clique na bolinha. Arraste a bolinha para onde quiser: ela lembra a posição.
2. **Defina a cidade:** em **Início**, clique no quadro do clima e digite a sua cidade.
3. **Traga os seus programas:** em **Atalhos**, clique em **Instalados**. Aparece a lista do Menu Iniciar, já
   separada por categoria sugerida (jogos, navegadores, programas). Marque o que quer e confirme. Quem usa Steam
   pode clicar em **Steam** para trazer todos os jogos de uma vez, com capa.
4. **Entre nos sites:** clique no ícone do WhatsApp, Discord etc. no topo e faça login uma vez. O login fica salvo.
5. **Personalize:** o botão de paleta, no topo, abre a **Aparência** (rosto da bolinha, temas, modo claro/escuro).
6. **Conecte seus apps (opcional):** no fim do **Início**, em **Integrações**, conecte Notion, Telegram, Discord,
   um webhook e outros.

## Início

A primeira aba junta o que você olha várias vezes por dia.

| Clima, tocando agora e mais usados | Agenda e notas |
| :---: | :---: |
| ![Início](docs/prints/inicio.png) | ![Agenda e notas](docs/prints/agenda-notas.png) |

- **Clima:** temperatura agora e previsão de 4 dias, com a chance de chuva quando ela passa de 30%. Os dados vêm do
  [Open-Meteo](https://open-meteo.com) e não pedem cadastro.
- **Tocando agora:** o que estiver tocando no PC (Spotify, YouTube no navegador, players de música), com capa e os
  botões anterior, tocar/pausar e próxima. Usa os controles de mídia do próprio Windows.
- **Ações rápidas:** webhooks marcados como botão (por exemplo, "Luz da sala" acionando uma automação do Home
  Assistant). Veja [Integrações](#integrações).
- **Mais usados:** um carrossel igual ao dos Atalhos, com todos os programas medidos (gire com a roda, arrastando ou
  com ← →; Enter abre). O app mede quanto tempo cada programa fica em primeiro plano. O tempo com o PC parado (mais
  de 3 minutos sem mexer) não conta, e os números antigos vão perdendo peso, então a lista acompanha o que você usa
  agora. Apps da Microsoft Store aparecem com o nome e o ícone certos (WhatsApp, Terminal...). Antes de ter medição,
  mostra o que você abriu pelo Hub.
- **Lembretes:** com data e hora, avisam no balão de notificações do Hub. Sem data, viram uma lista de tarefas.
- **Agenda:** a semana à vista, com aviso 15 minutos antes de cada compromisso. Compromissos com mais de 7 dias são
  apagados sozinhos.
- **Notas:** blocos de texto que salvam enquanto você digita. A primeira linha é o título. Com uma integração
  ligada, cada nota ganha o botão de enviar.

## Atalhos

| Categorias | Carrossel |
| :---: | :---: |
| ![Categorias](docs/prints/atalhos.png) | ![Carrossel](docs/prints/carrossel.png) |

- **Categorias:** Jogos, Navegadores e Programas já vêm prontas. Crie quantas quiser em **Nova categoria**.
- **Navegadores:** o Hub lê no registro do Windows quais navegadores estão instalados (Chrome, Edge, Firefox, Brave,
  Opera, Vivaldi...) e coloca cada um na categoria Navegadores uma única vez. Se você tirar um de lá, ele não volta.
- **Carrossel:** clique numa categoria. Gire com a roda do mouse, arrastando ou com ← →. Clique no item do meio ou
  aperte Enter para abrir. Digitar uma letra pula para o item com aquela inicial.
- **Busca:** o campo do topo procura em todas as categorias.
- **Clique direito** num item: renomear, trocar a capa, voltar à capa original, mudar de posição, mover para outra
  categoria ou tirar do Hub.

**De onde vêm os atalhos:**

- **Instalados:** a mesma lista do Menu Iniciar (programas, apps da Microsoft Store e jogos), mais os jogos da Epic
  Games. Os jogos são reconhecidos pela pasta de instalação (Steam, Riot, Epic, Battle.net, Ubisoft, EA, Xbox e
  outros). As ferramentas do Windows ficam no fim da lista e nada vem marcado: você escolhe o que entra.
- **Steam:** todos os jogos instalados na Steam, com a capa em alta resolução (600×900). Sem internet, usa a capa
  que a Steam guarda no PC.
- **Arrastar e soltar:** solte arquivos, pastas ou atalhos em cima da bolinha (ou no painel fixado). Se vierem da
  área de trabalho, o Hub oferece tirá-los de lá: eles vão para a pasta `guardados` do app, e tirar do Hub devolve o
  atalho para a área de trabalho. Itens da área de trabalho pública pedem permissão de administrador uma vez.

## Abas de sites

![Aba do YouTube no modo escuro](docs/prints/aba-site.png)

Os ícones no topo abrem sites dentro do próprio painel, cada um no seu tamanho:

| Ícone | Site | Observação |
| --- | --- | --- |
| WhatsApp | web.whatsapp.com | Entre com o QR code uma vez. |
| Discord | discord.com/app | |
| Instagram | instagram.com | Formato de celular, para rolar o feed. |
| Spotify | open.spotify.com | Toca dentro do app (o WebView2 tem o suporte a DRM que o Spotify exige). |
| YouTube | youtube.com | |
| Claude Code | claude.ai/code | Pelo menu do site dá para ir ao chat do Claude. |
| ChatGPT | chatgpt.com | |
| Notion | notion.so | Vem desligado. Ligue em Aparência. |

- **Login:** você entra uma vez em cada site e o login fica salvo no Hub, como num navegador novo. No WhatsApp e no
  Discord, o jeito mais rápido é ler o QR code com o celular (que já está logado). O Hub não copia o login do
  navegador nem do app de desktop: essas sessões são protegidas para que nenhum outro programa consiga pegá-las.
- **Preferir o app do PC:** se o WhatsApp, Discord, Spotify, Claude, ChatGPT ou Notion de desktop estiver instalado,
  em **Aparência → Abas de sites** dá para trocar **No Hub** por **App do PC**: o ícone passa a abrir o app instalado. As janelas de "Entrar com Google/Apple/Microsoft" abrem dentro do app, para
  o login voltar para o site certo. Outros links que abririam uma janela nova vão para o seu navegador padrão.
- **Outros sites:** em **Aparência → Abas de sites** dá para ligar e desligar cada aba e adicionar qualquer site
  (`https://`).
- **Segurança:** as páginas dos sites não têm acesso a nenhum comando do app. Só a interface do Hub conversa com o
  Windows.
- O botão de recarregar, no topo, recarrega a aba aberta.

## Notificações

Os sites com o sino ligado ficam abertos em segundo plano (o WhatsApp e o Discord já vêm assim) e avisam mesmo
com o painel fechado. O aviso aparece num balão ao lado da bolinha:

- **Balão:** mostra o site, a hora, quem mandou e o começo da mensagem. Até 4 avisos ficam empilhados; mensagens
  repetidas da mesma conversa não se acumulam.
- **Fechar:** o **X** fecha um aviso; **Limpar** fecha todos. Clicar no aviso abre o painel direto na aba do site.
- **Acompanha a bolinha:** arraste a bolinha e o balão vai junto, sempre do lado que tiver espaço na tela.
- **Sem roubar o foco:** o balão aparece sem tirar o cursor de onde você está digitando.
- **Por site:** em **Aparência → Abas de sites**, o sino de cada site liga ou desliga os avisos dele.
- **Silenciar tudo:** o botão **Silenciar** do balão, ou **Aparência → Notificações**, cala todos os avisos (sites,
  lembretes e agenda). Os sites deixam de ficar abertos em segundo plano enquanto estiver silenciado.
- Se a aba do site já está aberta na sua frente, o aviso não aparece.

Os avisos vêm do próprio WebView2: o Hub não lê suas conversas, só o título e o texto que o site manda para a
notificação.

## Modo jogo

Com um jogo na frente, o Hub sai do caminho sozinho:

- **Quando entra:** jogo ou app em tela cheia (exclusiva ou sem borda), apresentação ou "Não incomodar" do Windows,
  ou um jogo em janela que esteja na categoria Jogos ou instalado pela Steam, Epic, Riot, Xbox, GOG, Ubisoft ou EA.
- **O que muda:** a bolinha e o balão somem sem tirar o foco do jogo; as páginas param de desenhar; os sites passam
  a usar o mínimo de memória; o processo do Hub cai para prioridade abaixo do normal com EcoQoS (o Windows dá a CPU
  para o jogo primeiro); a leitura do que está tocando para.
- **Avisos:** as notificações continuam chegando e esperam. Aparecem todas quando o jogo sai da frente.
- **Quando sai:** alguns segundos depois de fechar o jogo ou trocar de janela, tudo volta como estava. Telas de
  carregamento que piscam fora da tela cheia não fazem a bolinha aparecer.
- Precisa do Hub no meio da partida? Ícone da bandeja → **Abrir**. Ele fica visível até o jogo sair da frente.

## Integrações

![Integrações](docs/prints/integracoes.png)

No fim do **Início**, em **Integrações → Adicionar**, você conecta os apps que usa. Cada tipo mostra na hora o passo a
passo para pegar o token ou o endereço.

| Tipo | O que precisa | Para que serve |
| --- | --- | --- |
| **Notion** | Token de uma integração interna e o link de uma página | As notas viram título e parágrafos na página. |
| **Webhook** | Endereço `https://` e, se quiser, um token Bearer | n8n, Make, Zapier, Home Assistant, IFTTT, Google Apps Script... |
| **Discord** | URL de um webhook do canal | Notas e avisos no canal. |
| **Slack** | URL de um Incoming Webhook | Notas e avisos no canal. |
| **Telegram** | Token de um bot (@BotFather) e o seu chat id | Notas e avisos no seu Telegram. |
| **ntfy** | Endereço do tópico (`https://ntfy.sh/seu-topico`) | Lembretes e agenda como notificação no celular. |

Em cada integração você escolhe o que ela recebe:

- **Notas:** cada nota ganha o botão de enviar. Com mais de uma integração marcada, aparece um menu "Enviar para".
- **Avisos:** quando um lembrete ou compromisso dispara, o aviso também vai para lá.
- **Botão** (só webhook): vira um botão em **Ações rápidas**, no topo do Início.

Discord, Slack, Telegram e ntfy mandam uma mensagem de teste ao conectar e não salvam se a credencial estiver
errada. Notion e webhook têm o botão **Testar**, para não escrever na sua página nem disparar uma automação sem você
pedir.

**O que o webhook recebe** (POST, `Content-Type: application/json`):

```json
{
  "origem": "Hub Home",
  "evento": "nota",
  "titulo": "Lista do mercado",
  "texto": "Café, arroz, frutas, pão",
  "quando": "2026-12-20T18:30:00.000Z"
}
```

`evento` pode ser `nota`, `aviso` (lembrete ou agenda), `acao` (botão das Ações rápidas) ou `teste`.

**Onde ficam as credenciais:** tokens e endereços de webhook vão para o Gerenciador de Credenciais do Windows, um
item por integração (`HubCasa / int-...`). Eles nunca entram no arquivo de dados, e a interface não lê de volta,
só confere se existem. Remover a integração apaga a credencial.

## Aparência

| Rosto da bolinha | Temas e modo |
| :---: | :---: |
| ![Editor do rosto](docs/prints/aparencia-rosto.png) | ![Temas e modo](docs/prints/aparencia-temas.png) |

- **Rosto do Hub:** monte a cara da bolinha por partes, com prévia ao vivo:
  - moldura: anéis, simples, HUD, orbe, art déco, hexágono ou pixel;
  - olhos: barras, pontos, felizes, visor, quadrados ou sonolentos;
  - boca e acessório: telhado, antena, fone, coroa ou chifres;
  - cores do anel, dos detalhes, dos olhos e do vidro;
  - animações: piscar, girar e respirar.
- **Modo:** Do tema, Escuro, Claro ou Windows (segue o sistema). Vale para o painel **e para os sites das abas**:
  YouTube, ChatGPT, Discord e os outros ficam claros ou escuros junto.
- **Temas prontos:** trocam o rosto e o painel juntos. São eles: Âmbar, Pixel, Art déco, Arcano, HUD, Orbe, Neon,
  Terminal e Papel. Alguns se inspiram no clima de jogos e assistentes, sem usar nenhuma arte, logo ou nome oficial.
- **Cores do painel:** destaque, segunda cor, fundo, texto, arredondamento dos cantos e fonte, por cima do tema.

| Pixel | HUD | Art déco |
| :---: | :---: | :---: |
| ![Tema Pixel](docs/prints/tema-pixel.png) | ![Tema HUD](docs/prints/tema-hud.png) | ![Tema Art déco](docs/prints/tema-deco.png) |

## Teclado e mouse

| Ação | Como |
| --- | --- |
| Abrir o painel | Clique na bolinha |
| Recolher o painel | **Esc**, o botão ✕ ou clicar fora (no Início e em Atalhos) |
| Manter aberto | Botão de alfinete no topo |
| Girar o carrossel | Roda do mouse, arrastar ou **← →** |
| Abrir o item do meio | **Enter** ou clique |
| Pular para uma letra | Digite a inicial com o carrossel aberto |
| Editar um item | Clique direito |
| Adicionar arquivos | Arraste para cima da bolinha |

## Privacidade

O Hub não tem conta, servidor próprio nem coleta de uso. O que sai do seu PC:

- **Clima:** a latitude e longitude da cidade escolhida vão para o Open-Meteo.
- **Capas da Steam:** baixadas do servidor de imagens da Steam.
- **Integrações:** só o que você manda (nota, aviso, ação) e só para o serviço que você conectou.
- **Sites das abas:** funcionam como num navegador comum, com as regras de cada site.

A medição de **mais usados** (nome do programa e minutos de uso) fica só num arquivo do seu PC.

## Onde ficam os dados

Tudo fica em `%APPDATA%\dev.hubcasa.app\`:

| Arquivo ou pasta | Conteúdo |
| --- | --- |
| `atalhos.json` | Categorias, atalhos, lembretes, agenda, notas, aparência e integrações (sem as credenciais) |
| `uso.json` | Minutos de uso por programa, para os mais usados |
| `capas\`, `icones\` | Cache de capas e ícones (256 px) |
| `guardados\` | Atalhos que você tirou da área de trabalho pelo Hub |

O login dos sites fica em `%LOCALAPPDATA%\dev.hubcasa.app\`. As credenciais das integrações ficam no Gerenciador de
Credenciais do Windows.

**Desinstalar:** em Configurações → Aplicativos → Hub Home. As pastas acima continuam no PC caso você reinstale;
apague-as para remover tudo. Antes de desinstalar, devolva os atalhos guardados (clique direito → Tirar do Hub).

## Perguntas frequentes

**O "Entrar com Google" não funciona em algum site.**
A janela de login abre dentro do app. Se o site usar outro provedor de login que abre no navegador, entre por e-mail
e senha ou pelo QR code (WhatsApp, Discord).

**Um programa não aparece em Instalados.**
A lista é a mesma do Menu Iniciar. Se ele não tem atalho lá, arraste o `.exe` ou o atalho para cima da bolinha.

**O lembrete ou o WhatsApp não avisou.**
Confira se **Silenciar todas** está desligado em **Aparência → Notificações** e se o sino do site está ligado. O Hub
precisa estar rodando (ele fica na bandeja). Durante um jogo, os avisos esperam o jogo sair da frente.

**A bolinha sumiu.**
Ela fica sempre por cima das janelas, menos no [modo jogo](#modo-jogo), quando some de propósito e volta sozinha
depois do jogo. Para trazer na hora, use o ícone da bandeja → **Abrir**.

**Posso usar em outro PC?**
Sim. Instale e configure de novo; os dados ficam em cada PC.

## Compilar a partir do código

Pré-requisitos: [Rust](https://rustup.rs) (stable), Visual Studio Build Tools com C++ e [Node.js](https://nodejs.org).

```powershell
npm install
npm run dev      # abre em modo de desenvolvimento
npm run build    # gera o instalador em src-tauri/target/release/bundle/nsis
```

**Prévia sem compilar:** abra `ui/index.html#painel` no navegador. A interface roda com dados de exemplo (foi assim
que os prints deste README foram feitos).

**Estrutura:**

| Caminho | O que tem |
| --- | --- |
| `ui/` | Interface em HTML, CSS e JavaScript puros, sem etapa de build |
| `ui/app.js` | Painel, atalhos, carrossel, abas de sites e aparência |
| `ui/inicio.js` | Aba Início e integrações |
| `src-tauri/src/main.rs` | Janela, bandeja, abas de sites e comandos chamados pela interface |
| `src-tauri/src/sistema.rs` | Programas instalados, Steam, Epic, ícones e área de trabalho |
| `src-tauri/src/extras.rs` | Controles de mídia, medição de uso e integrações |

Feito com [Tauri 2](https://tauri.app) e Rust. A interface (`ui`) é a única página com permissão para chamar
comandos do app; as abas de sites não recebem nenhuma.

## Licença

Código sob a licença [MIT](LICENSE). A fonte Pixelify Sans, usada no tema Pixel, segue a licença OFL
(`ui/fontes/LICENCA.txt`). Nomes e marcas dos sites e jogos citados pertencem aos seus donos.
