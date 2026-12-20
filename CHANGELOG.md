# Notas de versão

Todas as mudanças do Hub Home, da mais nova para a mais antiga. O formato segue o
[Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o [SemVer](https://semver.org/lang/pt-BR/).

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

[0.2.0]: https://github.com/aweslleycs/hub-home/releases/tag/v0.2.0
[0.1.0]: https://github.com/aweslleycs/hub-home/releases/tag/v0.1.0
