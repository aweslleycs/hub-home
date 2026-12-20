# Notas de versão

Todas as mudanças do Hub Home, da mais nova para a mais antiga. O formato segue o
[Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o [SemVer](https://semver.org/lang/pt-BR/).

## [Não lançado]

### Novo
- **Gravação de tela:** escolha a tela ou a janela numa lista com o ícone de cada programa, ou grave a janela da
  frente pela tecla (Ctrl + Alt + R, de novo para). MP4 em H.264 + AAC, com o som do PC, codificado na placa de vídeo;
  60 ou 30 quadros por segundo. Ponto vermelho na bolinha e tempo no topo do painel enquanto grava; o vídeo vai para
  Vídeos\Hub Home e para o Histórico.
- **Copiados:** histórico da área de transferência (textos e prints), com filtro, fixar e colar direto no programa
  em que você estava. Respeita as marcas de privacidade dos gerenciadores de senha; desligável.
- **Foco:** pomodoro com anel de progresso na bolinha. Os avisos dos sites esperam até o fim; no fim, pausa ou mais um
  foco. Começa pelo Início, pela paleta ou pelo chat ("foco 50 min").
- Cartão **Ferramentas** no Início, com Gravar tela, Copiados e Foco.

## [0.3.0] - 2026-12-20

### Novo
- **Chat:** aba que organiza o dia. Entende pedidos em português ("me lembra de beber água a cada 2 horas",
  "todo dia às 21h tomar o remédio", "amanhã às 14h consulta no dentista") e lê o PDF de um plano de dieta,
  transformando cada refeição num aviso diário com o que comer. Tudo aparece para conferir (hora editável) antes de criar.
  Sem chave funciona localmente; com a chave da API do Claude (Configurações → Assistente) conversa livre e lê
  qualquer PDF, inclusive escaneado.
- **Rotinas:** lembretes que se repetem (todo dia, dias da semana ou a cada N minutos entre 8h e 22h), com caixa
  para pausar. Os de horário fixo aparecem na Agenda do dia.
- **Configurações:** página própria (engrenagem no topo) com teclas de atalho, modo jogo, ping, downloads,
  temperatura, assistente, notificações, recursos e abas de sites. A Aparência ficou só com o visual.
- **Teclas de atalho configuráveis:** paleta, abrir/recolher o Hub, abrir o chat, modo jogo na hora e desempenho
  máximo. Gravação direto no campo, com aviso se a combinação já for de outro programa.
- **Modo jogo:** detecção automática opcional (dá para usar só pela tecla). Desempenho máximo com três escolhas:
  não mexer, perguntar ao começar (aviso discreto por cima do jogo, com botão e tecla) ou ligar sempre.
- **Ping no jogo:** acha o servidor da partida pelas conexões do processo e mede a latência (ICMP, com TCP de reserva).
  Média alta ou perda de pacotes geram um aviso; com o ExitLag instalado, o aviso traz o botão para abrir o programa
  e trocar a rota.
- **Organizador de downloads:** separa os arquivos soltos da pasta Downloads por tipo (regras editáveis), sozinho a
  cada 30 s ou no botão. Ignora downloads pela metade e arquivos mexidos no último minuto, nunca sobrescreve e
  pode ser desfeito.
- **Histórico:** avisos dos sites e do Hub, lembretes disparados, downloads organizados (com desfazer) e o que o chat
  criou, agrupados por dia e com filtro.
- **Temperatura da CPU com driver:** o instalador oferece o PawnIO (assinado, o mesmo do LibreHardwareMonitor) e um
  leitor que roda só com o Hub aberto, guardado em Program Files (só administrador altera). Funciona em AMD
  Ryzen/Threadripper/EPYC e Intel Core. O desinstalador oferece tirar o leitor.
- **Rosto vivo:** a bolinha acompanha o mouse com os olhos e muda de expressão (atenta, feliz, aperta no clique,
  surpresa ao arrastar, sonolenta depois de 3 min parada, pulinho quando chega aviso).
- **Balão com botões:** avisos podem trazer ações (ligar desempenho, abrir o ExitLag, desfazer) e sumir sozinhos.

### Mudado
- **Mais leve:** a lista de programas instalados vem direto da API do Windows, sem abrir PowerShell a cada leitura;
  a tarefa da temperatura é consultada pela API do Agendador, sem abrir o `schtasks`; o rosto vivo pergunta a
  posição do mouse num ritmo que se adapta (quase nada com o mouse parado ou longe); o histórico guarda o desfazer
  só das 20 últimas levas de downloads.
- Site escondido (WhatsApp, Discord…) para de desenhar e fica com pouca memória, como uma aba em segundo plano do
  navegador: continua recebendo mensagens e notificações.
- Com o painel estreito (Instagram), as abas fixas viram ícone e os sites continuam à vista. O Chat tem ícone próprio.
- Avisos feitos para o jogo (sugestão de desempenho, ping) aparecem por cima dele sem tirar o foco e não ficam
  guardados para depois.

## [0.2.0] - 2026-12-20

### Novo
- **Paleta de comandos:** Alt + Espaço em qualquer lugar do Windows (Ctrl + K com o painel aberto). Busca atalhos,
  programas instalados, abas, notas e ações; aceita letras puladas e iniciais (`vsc` → Visual Studio Code).
- **Este PC no Início:** uso de CPU, GPU, memória e disco com gráfico, bateria em notebooks e temperaturas
  (NVML da NVIDIA, zona térmica ACPI ou LibreHardwareMonitor). Aviso no balão se a CPU passar de 90 °C ou a GPU de 85 °C.
- **Preparo para jogar:** no modo jogo, desempenho máximo opcional (plano "Alto desempenho" ou modo de energia
  "Melhor desempenho") e programas escolhidos que fecham ao jogar e reabrem depois.
- **Atualização automática:** procura versão nova no GitHub, avisa no balão e instala com assinatura verificada.
- **Aparência → Recursos:** cada recurso novo liga e desliga sozinho.

### Corrigido
- Zonas térmicas ACPI com valor fixo não aparecem mais como temperatura da CPU.

## [0.1.0] - 2026-12-20

Primeira versão pública.

- Bolinha flutuante com painel, atalhos em carrossel e programas instalados trazidos do Menu Iniciar (Steam e Epic com capa).
- Início com clima, tocando agora, ações rápidas, mais usados (tempo real de uso), lembretes, agenda e notas.
- Abas de sites (WhatsApp, Discord, Instagram, Spotify, YouTube, ChatGPT, Claude) com login salvo e notificações no
  balão ao lado da bolinha, com silenciar por site.
- Integrações com Notion, Telegram, Discord, Slack, ntfy e webhooks.
- Aparência: rosto da bolinha por partes, 9 temas, modo claro/escuro aplicado também aos sites.
- Modo jogo: o Hub some e economiza CPU e memória enquanto um jogo está na frente.

[0.3.0]: https://github.com/aweslleycs/hub-home/releases/tag/v0.3.0
[0.2.0]: https://github.com/aweslleycs/hub-home/releases/tag/v0.2.0
[0.1.0]: https://github.com/aweslleycs/hub-home/releases/tag/v0.1.0
