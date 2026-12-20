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
- [Paleta de comandos](#paleta-de-comandos)
- [Chat](#chat)
- [Atalhos](#atalhos)
- [Abas de sites](#abas-de-sites)
- [Notificações](#notificações)
- [Modo jogo](#modo-jogo)
- [Gravação de tela](#gravação-de-tela)
- [Copiados](#copiados)
- [Foco](#foco)
- [Organizador de downloads](#organizador-de-downloads)
- [Histórico](#histórico)
- [Integrações](#integrações)
- [Configurações](#configurações)
- [Aparência](#aparência)
- [Atualização automática](#atualização-automática)
- [Teclado e mouse](#teclado-e-mouse)
- [Privacidade](#privacidade)
- [Onde ficam os dados](#onde-ficam-os-dados)
- [Perguntas frequentes](#perguntas-frequentes)
- [Compilar a partir do código](#compilar-a-partir-do-código)
- [Notas de versão](CHANGELOG.md)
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
5. **Personalize:** o botão de paleta, no topo, abre a **Aparência** (rosto da bolinha, temas, modo claro/escuro). A
   engrenagem abre as **Configurações** (teclas, modo jogo, downloads, temperatura, assistente) e o relógio, o
   **Histórico**.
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
- **Este PC:** uso de CPU, GPU, memória e disco com um gráfico dos últimos minutos, temperatura da CPU e da GPU, e a
  bateria em notebooks. Cada quadro só aparece se o PC tiver aquilo para mostrar. Detalhes em [Este PC](#este-pc).
- **Ações rápidas:** webhooks marcados como botão (por exemplo, "Luz da sala" acionando uma automação do Home
  Assistant). Veja [Integrações](#integrações).
- **Mais usados:** um carrossel igual ao dos Atalhos, com todos os programas medidos (gire com a roda, arrastando ou
  com ← →; Enter abre). O app mede quanto tempo cada programa fica em primeiro plano. O tempo com o PC parado (mais
  de 3 minutos sem mexer) não conta, e os números antigos vão perdendo peso, então a lista acompanha o que você usa
  agora. Apps da Microsoft Store aparecem com o nome e o ícone certos (WhatsApp, Terminal...). Antes de ter medição,
  mostra o que você abriu pelo Hub.
- **Lembretes:** com data e hora, avisam no balão de notificações do Hub. Sem data, viram uma lista de tarefas.
  **Rotinas** se repetem (todo dia, em dias da semana ou a cada N minutos entre 8h e 22h); a caixa pausa a rotina sem
  apagar. Criadas pelo [chat](#chat).
- **Agenda:** a semana à vista, com aviso 15 minutos antes de cada compromisso. As rotinas de horário fixo aparecem
  no dia. Compromissos com mais de 7 dias são apagados sozinhos.
- **Notas:** blocos de texto que salvam enquanto você digita. A primeira linha é o título. Com uma integração
  ligada, cada nota ganha o botão de enviar.

### Este PC

As leituras usam o que o próprio Windows oferece, então funcionam em qualquer PC, de qualquer marca:

| Leitura | De onde vem |
| --- | --- |
| CPU, memória, disco do sistema, bateria | APIs do Windows |
| Uso da GPU | Contador de desempenho do Windows (o mesmo do Gerenciador de Tarefas), para NVIDIA, AMD e Intel |
| Temperatura, memória e consumo da GPU NVIDIA | Biblioteca do próprio driver da NVIDIA (`nvml.dll`) |
| Temperatura da CPU | Driver [PawnIO](https://pawnio.eu) (AMD Ryzen, Threadripper e EPYC; Intel Core), ou zona térmica ACPI quando a placa-mãe informa um valor real |
| Qualquer sensor, de qualquer marca | [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor), se estiver aberto |

**Temperatura da CPU:** o processador só informa a temperatura por um driver. Na instalação, o Hub pergunta uma vez se
deve liberar a leitura: instala o PawnIO (gratuito, assinado pela Microsoft e o mesmo usado pelo LibreHardwareMonitor)
e cria uma tarefa agendada que roda o leitor com privilégio de administrador, sem pedir permissão de novo. O leitor
fica em `C:\Program Files\Hub Home Sensores`, onde só administrador escreve, para nenhum programa comum conseguir
trocá-lo; só fica ativo enquanto o Hub está aberto e só lê os registradores de temperatura. Ao desinstalar, o Hub
oferece tirar a tarefa e essa pasta. Recusou na instalação? O botão
**Liberar temperatura** fica no quadro do PC e em **Configurações → Temperatura da CPU**, onde também dá para parar.
Zonas ACPI com valor fixo, que algumas placas expõem sem medir nada, são descartadas.

- Atualiza a cada 2 segundos só com o Início aberto e para durante o [modo jogo](#modo-jogo).
- **Aviso de calor:** se a CPU passar de 90 °C ou a GPU de 85 °C, chega um aviso no balão (no máximo um a cada 10
  minutos).
- Os dois podem ser desligados em **Configurações → Recursos**.

## Paleta de comandos

Uma busca única para tudo o que está no Hub, aberta de qualquer lugar do Windows com **Alt + Espaço** (ou **Ctrl + K**
com o painel aberto).

- Acha atalhos, jogos, programas instalados (mesmo os que não estão no Hub), abas de sites, notas e ações como
  "Nova nota", "Aparência" ou "Modo claro".
- A busca tolera letras puladas: `vsc` acha Visual Studio Code, `chr` acha Google Chrome.
- **↑ ↓** escolhem, **Enter** abre, **Esc** fecha. Sem resultado, **Enter** pesquisa o texto na web.
- A tecla pode ser trocada por qualquer combinação, ou desligada, em **Configurações → Teclas de atalho**. Se outro
  programa já usa a combinação escolhida, o Hub avisa.

## Chat

Uma aba que organiza o dia por conversa. Diga o que quer lembrar e o Hub monta os avisos:

- "me lembra de beber água a cada 2 horas" → rotina a cada 2 h, das 8h às 22h
- "todo dia às 21h tomar o remédio", "toda segunda e quarta às 7h academia" → rotinas
- "amanhã às 14h consulta no dentista" → compromisso na Agenda
- **PDF de dieta:** anexe pelo clipe ou arraste o arquivo para a aba. O Hub acha as refeições (café da manhã, lanches,
  almoço, jantar, ceia, pré e pós-treino), o horário de cada uma (ou o horário usual, quando o plano não diz) e o que
  comer, e propõe um aviso diário por refeição.

Nada é criado sem confirmar: cada proposta vem com caixas de seleção e hora editável, e só vale depois de **Criar**.
Os avisos ficam em Lembretes, no Início.

**Sem chave**, o chat entende esses pedidos localmente, sem nada sair do PC, e lê PDFs que tenham texto. **Com a chave
da API do Claude** (Configurações → Assistente do chat), ele conversa sobre qualquer coisa, entende pedidos escritos
de qualquer jeito e lê qualquer PDF, inclusive escaneado. A chave fica no Gerenciador de Credenciais do Windows e o uso
é cobrado pela Anthropic na conta de quem criou a chave. Uma tecla de atalho pode abrir o chat direto.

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
  em **Configurações → Abas de sites** dá para trocar **No Hub** por **App do PC**: o ícone passa a abrir o app instalado. As janelas de "Entrar com Google/Apple/Microsoft" abrem dentro do app, para
  o login voltar para o site certo. Outros links que abririam uma janela nova vão para o seu navegador padrão.
- **Outros sites:** em **Configurações → Abas de sites** dá para ligar e desligar cada aba e adicionar qualquer site
  (`https://`).
- **Segurança:** as páginas dos sites não têm acesso a nenhum comando do app. Só a interface do Hub conversa com o
  Windows.
- O botão de recarregar, no topo, recarrega a aba aberta.

## Notificações

Os sites com o sino ligado ficam abertos em segundo plano (o WhatsApp e o Discord já vêm assim) e avisam mesmo
com o painel fechado. Escondidos, eles não desenham nada e ficam com pouca memória, como uma aba em segundo plano
do navegador. O aviso aparece num balão ao lado da bolinha:

- **Balão:** mostra o site, a hora, quem mandou e o começo da mensagem. Até 4 avisos ficam empilhados; mensagens
  repetidas da mesma conversa não se acumulam.
- **Fechar:** o **X** fecha um aviso; **Limpar** fecha todos. Clicar no aviso abre o painel direto na aba do site.
- **Acompanha a bolinha:** arraste a bolinha e o balão vai junto, sempre do lado que tiver espaço na tela.
- **Sem roubar o foco:** o balão aparece sem tirar o cursor de onde você está digitando.
- **Por site:** em **Configurações → Abas de sites**, o sino de cada site liga ou desliga os avisos dele.
- **Silenciar tudo:** o botão **Silenciar** do balão, ou **Configurações → Notificações**, cala todos os avisos (sites,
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
- **Pela tecla:** **Ctrl + Alt + J** liga e desliga o modo jogo na hora. Com **Perceber o jogo sozinho** desligado, o
  modo só entra por ela.

**Preparar o PC para jogar** (opcional, em **Configurações → Modo jogo**; tudo vem desligado, menos sair do caminho):

- **Desempenho máximo:** troca para o plano de energia "Alto desempenho". Em notebooks e PCs sem esse plano, usa o modo
  de energia "Melhor desempenho" do Windows 11. Ao sair do jogo, volta exatamente ao que estava. Três escolhas: não
  mexer, **perguntar ao começar** (um aviso discreto por cima do jogo, com o botão **Ligar** e a tecla) ou ligar
  sempre. **Ctrl + Alt + P** liga e desliga a qualquer momento.
- **Fechar ao jogar:** escolha programas entre os que estão abertos (OneDrive, Discord, navegador...). Eles fecham
  como se você clicasse no X, então nada que estava salvo se perde, e o OneDrive pausa pelo comando dele mesmo.
- **Reabrir depois:** os programas fechados voltam quando o jogo sai da frente.
- Dá para desligar o modo jogo inteiro; aí o Hub não muda nada durante as partidas.

**Ping no jogo** (ligado por padrão): o Hub acha o servidor da partida pelas conexões do próprio jogo e mede a
latência a cada 5 segundos (ICMP, com o tempo de conexão TCP como reserva). Se a média do último minuto passar do
limite (90 ms por padrão) ou houver perda de pacotes, chega um aviso por cima do jogo, no máximo um a cada 10 minutos.
Com o [ExitLag](https://www.exitlag.com) instalado, o aviso traz o botão **Abrir o ExitLag**, que traz o programa para a
frente para você trocar a rota (o ExitLag não oferece API para trocar sozinho). Jogos que só usam UDP podem ter um
servidor de referência fixo em **Configurações → Ping no jogo**.

## Gravação de tela

**Gravar tela** (Início, paleta ou chat: "gravar a tela") mostra as telas e as janelas abertas, com o ícone de cada
programa. Clique numa: o Hub recolhe e a gravação começa. A tecla **Ctrl + Alt + R** grava direto a janela da frente,
sem tirar o foco dela (bom para jogo); apertar de novo para.

- Gravando, a bolinha ganha um ponto vermelho e o topo do painel mostra o tempo; clique nele para parar. O Windows
  desenha uma borda amarela em volta do que está sendo gravado.
- O vídeo vai para `Vídeos\Hub Home`, em MP4 (H.264 com áudio AAC), e abre em qualquer player, no WhatsApp e em
  editores. Ao terminar, um aviso traz **Abrir** e **Mostrar na pasta**; o vídeo também fica no [Histórico](#histórico).
- Junto vai o som do PC: o que toca nas caixas ou no fone. Em **Configurações → Gravação de tela** dá para
  desligar o som e escolher 60 ou 30 quadros por segundo.
- A codificação roda na placa de vídeo, então o jogo perde pouco desempenho.

## Copiados

Histórico do que você copia: textos e prints (Win + Shift + S). Abre pelo Início, pela paleta ou por uma tecla
escolhida em Configurações. Digite para filtrar; **Enter** cola o primeiro.

- Clicar num item cola no programa em que você estava. Com **Colar direto** desligado, ele só volta para a área de
  transferência.
- Guarda até 60 itens e 12 prints, só no seu PC. O **alfinete** fixa um item, que nunca sai da lista.
- O que gerenciadores de senha marcam como privado não entra, com as mesmas regras do histórico do próprio Windows.
  Dá para desligar tudo em **Configurações → Copiados**.

## Foco

Um pomodoro: **Foco 25 min** no Início, na paleta ou no chat ("foco 50 min"). Enquanto dura:

- os avisos dos sites esperam o fim (até 3 saem como vieram; mais que isso viram um aviso só, com todos no
  Histórico). Lembretes e agenda continuam chegando;
- a bolinha ganha um anel que se completa até o fim.

No fim, um aviso oferece a pausa ou mais um foco. O Início mostra quantos focos você fez no dia. Os tempos de foco e
de pausa ficam em **Configurações → Foco**.

## Organizador de downloads

Separa os arquivos soltos da pasta Downloads em subpastas por tipo: Imagens, Vídeos, Músicas, Documentos,
Compactados e Instaladores. As regras (nome da pasta e extensões) são editáveis em **Configurações → Downloads**.

- **Organizar agora** pelo botão ou pela paleta; **Organizar sozinho** confere a pasta a cada 30 segundos (parado
  durante o jogo).
- Downloads pela metade (`.crdownload`, `.part`...), arquivos ocultos e arquivos mexidos no último minuto ficam onde
  estão. Nada é sobrescrito: um nome repetido vira `foto (2).png`.
- Cada leva aparece num aviso com **Desfazer** e fica no [Histórico](#histórico), de onde também dá para desfazer.

## Histórico

O relógio no topo abre a lista do que aconteceu, agrupada por dia: avisos dos sites e do Hub, lembretes e rotinas
disparados, avisos do modo jogo, downloads organizados (com **Desfazer** e **Mostrar**), gravações de tela (com
**Abrir**), focos concluídos e o que o chat criou. Filtros
por tipo; guarda as últimas 300 entradas, só no seu PC.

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

## Configurações

A engrenagem no topo junta os ajustes de funcionamento:

| Seção | O que tem |
| --- | --- |
| Teclas de atalho | Paleta, abrir/recolher o Hub, abrir o chat, modo jogo e desempenho máximo. Clique e aperte a combinação nova; Esc cancela, Backspace deixa sem tecla |
| Modo jogo | Perceber o jogo sozinho, desempenho máximo, programas que fecham e reabrem |
| Ping no jogo | Aviso, limite em ms e servidor de referência |
| Downloads | Organizar sozinho e as regras por tipo |
| Temperatura da CPU | Liberar ou parar a leitura pelo driver |
| Assistente do chat | Chave da API do Claude |
| Notificações, Recursos, Abas de sites | Silenciar, rosto vivo, monitor do PC, aviso de calor, atualização e a lista de sites |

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

**Rosto vivo:** a bolinha acompanha o mouse com os olhos, fica atenta quando o cursor chega perto, sorri com ele em
cima, aperta no clique, se surpreende ao ser arrastada, cochila depois de 3 minutos sem movimento e dá um pulinho
quando chega aviso. Quem pede menos movimento no Windows fica só com as expressões. Desliga em **Configurações →
Recursos**, junto com o monitor do PC, o aviso de calor e o aviso de versão nova.

## Atualização automática

O Hub procura versão nova no GitHub 45 segundos depois de abrir e depois a cada 6 horas. Quando há, aparece um aviso no
balão; clicar nele mostra a versão em **Configurações → Recursos**, com o botão **Atualizar agora**. O download é
verificado por assinatura antes de instalar (um arquivo alterado no caminho é recusado) e o Hub reabre sozinho na
versão nova. Os dados continuam onde estão.

Para não receber o aviso, desligue **Avisar quando houver versão nova**. **Procurar atualização** faz a busca na hora.

## Teclado e mouse

| Ação | Como |
| --- | --- |
| Abrir o painel | Clique na bolinha |
| Paleta de comandos | **Alt + Espaço** de qualquer lugar, **Ctrl + K** no painel |
| Modo jogo na hora | **Ctrl + Alt + J** |
| Desempenho máximo | **Ctrl + Alt + P** |
| Gravar a janela da frente (de novo, para) | **Ctrl + Alt + R** |
| Abrir/recolher o Hub, abrir o chat, Copiados | Sem tecla de fábrica; escolha em Configurações → Teclas de atalho |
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
- **Atualização:** o Hub baixa o arquivo `latest.json` da página de releases do GitHub para comparar a versão
  (desligável).
- **Integrações:** só o que você manda (nota, aviso, ação) e só para o serviço que você conectou.
- **Chat com a chave do Claude:** as mensagens, o PDF anexado e a lista de lembretes do dia vão para a API da
  Anthropic. Sem chave, o chat roda só no PC.
- **Temperatura:** o instalador do PawnIO é baixado do GitHub do projeto, uma vez, quando você libera a leitura.
- **Ping:** pacotes de ping vão só para o servidor do jogo que já está conectado (ou para o servidor de referência).
- **Sites das abas:** funcionam como num navegador comum, com as regras de cada site.

A medição de **mais usados** (nome do programa e minutos de uso), os **Copiados** e as **gravações de tela** ficam só no
seu PC.

## Onde ficam os dados

Tudo fica em `%APPDATA%\dev.hubcasa.app\`:

| Arquivo ou pasta | Conteúdo |
| --- | --- |
| `atalhos.json` | Categorias, atalhos, lembretes, rotinas, agenda, notas, conversa do chat, histórico, aparência e integrações (sem as credenciais) |
| `uso.json` | Minutos de uso por programa, para os mais usados |
| `capas\`, `icones\` | Cache de capas e ícones (256 px) |
| `copiados\` | Prints da página Copiados (PNG) |
| `guardados\` | Atalhos que você tirou da área de trabalho pelo Hub |

O login dos sites fica em `%LOCALAPPDATA%\dev.hubcasa.app\`. As credenciais das integrações e a chave do Claude ficam
no Gerenciador de Credenciais do Windows. A leitura de temperatura usa a tarefa agendada `Hub Home\Sensores` e a pasta `C:\Program Files\Hub Home Sensores`.

**Desinstalar:** em Configurações → Aplicativos → Hub Home. As pastas acima continuam no PC caso você reinstale;
apague-as para remover tudo. Antes de desinstalar, devolva os atalhos guardados (clique direito → Tirar do Hub).

## Perguntas frequentes

**O "Entrar com Google" não funciona em algum site.**
A janela de login abre dentro do app. Se o site usar outro provedor de login que abre no navegador, entre por e-mail
e senha ou pelo QR code (WhatsApp, Discord).

**Um programa não aparece em Instalados.**
A lista é a mesma do Menu Iniciar. Se ele não tem atalho lá, arraste o `.exe` ou o atalho para cima da bolinha.

**O lembrete ou o WhatsApp não avisou.**
Confira se **Silenciar todas** está desligado em **Configurações → Notificações** e se o sino do site está ligado. O Hub
precisa estar rodando (ele fica na bandeja). Durante um jogo, os avisos esperam o jogo sair da frente.

**A bolinha sumiu.**
Ela fica sempre por cima das janelas, menos no [modo jogo](#modo-jogo), quando some de propósito e volta sozinha
depois do jogo. Para trazer na hora, use o ícone da bandeja → **Abrir**.

**A temperatura da CPU não aparece.**
O processador só informa a temperatura por um driver. Clique em **Liberar temperatura** no quadro do PC (ou em
**Configurações → Temperatura da CPU**) e aceite a permissão de administrador. Processadores sem leitura conhecida
(AMD anteriores ao Ryzen, por exemplo) ainda podem mostrar a temperatura pelo
[LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor) aberto.

**Alt + Espaço não abre a paleta.**
Outro programa (como o PowerToys Run) pode estar usando a combinação. Troque a tecla em **Configurações → Teclas de
atalho**.

**O chat custa alguma coisa?**
Sem chave, não: tudo roda no PC. Com a chave da API do Claude, cada mensagem é cobrada pela Anthropic na conta dona
da chave (uma conversa curta custa centavos). Remover a chave volta ao modo local.

**Posso usar em outro PC?**
Sim. Instale e configure de novo; os dados ficam em cada PC.

## Compilar a partir do código

Pré-requisitos: [Rust](https://rustup.rs) (stable), Visual Studio Build Tools com C++ e [Node.js](https://nodejs.org).

```powershell
npm install
npm run dev      # abre em modo de desenvolvimento
npm run build    # gera o instalador em src-tauri/target/release/bundle/nsis
```

**Gerar uma versão com atualização automática:** a chave de assinatura fica fora do repositório. Com ela:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = "caminho\para\a\chave.key"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""
npm run build
node scripts/latest-json.mjs "Notas da versão"
```

Suba na release `vX.Y.Z` o instalador, o `.sig` dele e o `latest.json` gerado em `bundle/nsis`.

**Prévia sem compilar:** abra `ui/index.html#painel` no navegador. A interface roda com dados de exemplo (foi assim
que os prints deste README foram feitos).

**Estrutura:**

| Caminho | O que tem |
| --- | --- |
| `ui/` | Interface em HTML, CSS e JavaScript puros, sem etapa de build |
| `ui/app.js` | Painel, atalhos, carrossel, abas de sites e aparência |
| `ui/inicio.js` | Aba Início e integrações |
| `ui/recursos.js` | Paleta de comandos e monitor do PC |
| `ui/config.js` | Página Configurações: teclas, modo jogo, ping, downloads, temperatura, assistente e atualização |
| `ui/chat.js` | Aba Chat: interpretador local de pedidos e de planos de dieta, e a ponte para o Claude |
| `ui/historico.js` | Página Histórico |
| `ui/rosto-vivo.js` | Olhar e expressões da bolinha |
| `ui/balao.js` | Balão de notificações, com botões de ação |
| `src-tauri/src/main.rs` | Janela, bandeja, abas de sites e comandos chamados pela interface |
| `src-tauri/src/sistema.rs` | Programas instalados, Steam, Epic, ícones e área de trabalho |
| `src-tauri/src/extras.rs` | Controles de mídia, medição de uso e integrações |
| `src-tauri/src/pc.rs` | Leituras do monitor do PC (Windows, NVML e LibreHardwareMonitor) |
| `src-tauri/src/jogo.rs` | Detecção do modo jogo e preparo do PC (energia, fechar e reabrir programas) |
| `src-tauri/src/notificacoes.rs` | Notificações dos sites das abas |
| `src-tauri/src/teclas.rs` | Teclas de atalho globais configuráveis |
| `src-tauri/src/sensores.rs` | Temperatura da CPU pelo driver PawnIO (instalação, tarefa agendada e leitor) |
| `src-tauri/src/rede.rs` | Ping do servidor do jogo e integração com o ExitLag |
| `src-tauri/src/downloads.rs` | Organizador da pasta Downloads, com desfazer |
| `src-tauri/src/assistente.rs` | Chat com o Claude (API da Anthropic) e leitura de PDF |
| `src-tauri/hooks.nsh` | Gancho do instalador que oferece a leitura de temperatura |

Feito com [Tauri 2](https://tauri.app) e Rust. A interface (`ui`) é a única página com permissão para chamar
comandos do app; as abas de sites não recebem nenhuma.

## Licença

Código sob a licença [MIT](LICENSE). A fonte Pixelify Sans, usada no tema Pixel, segue a licença OFL
(`ui/fontes/LICENCA.txt`). Os módulos `AMDFamily17.bin` e `IntelMSR.bin` do
[PawnIO.Modules](https://github.com/namazso/PawnIO.Modules) vão sem alteração e seguem a licença LGPL 2.1
(`src-tauri/recursos/pawnio/COPYING`); o driver PawnIO é instalado pelo instalador oficial do projeto.
Nomes e marcas dos sites e jogos citados pertencem aos seus donos.
