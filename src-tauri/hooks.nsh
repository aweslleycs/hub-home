; Hub Home: ganchos do instalador NSIS (bundle.windows.nsis.installerHooks no tauri.conf.json).
;
; Depois de instalar, oferece uma vez a leitura da temperatura da CPU: o driver PawnIO (gratuito, assinado, o mesmo do
; LibreHardwareMonitor) e a tarefa do leitor. O próprio Hub faz o trabalho (hub-home.exe --instalar-sensores), com a
; permissão de administrador que o Windows pede nessa hora. Não pergunta:
;   - em instalação silenciosa (atualização automática);
;   - se a CPU não tem leitura conhecida ou se o leitor já está configurado (hub-home.exe --sensores-precisa);
;   - se a pessoa já disse "não" antes (fica em HKCU\Software\Hub Home\SensoresRecusado; dá para ligar depois em
;     Configurações → Temperatura da CPU).

!macro NSIS_HOOK_POSTINSTALL
  IfSilent hubsens_fim
  ReadRegStr $0 HKCU "Software\Hub Home" "SensoresRecusado"
  StrCmp $0 "1" hubsens_fim
  nsExec::Exec '"$INSTDIR\hub-home.exe" --sensores-precisa'
  Pop $0
  StrCmp $0 "0" 0 hubsens_fim
  MessageBox MB_YESNO|MB_ICONQUESTION "Mostrar a temperatura da CPU no Hub Home?$\r$\n$\r$\nO processador só informa a temperatura por um driver. O Hub instala o PawnIO (gratuito, assinado e o mesmo do LibreHardwareMonitor) e um leitor que roda só enquanto o Hub está aberto.$\r$\n$\r$\nO Windows vai pedir permissão de administrador uma vez." IDYES hubsens_instalar
  WriteRegStr HKCU "Software\Hub Home" "SensoresRecusado" "1"
  Goto hubsens_fim
  hubsens_instalar:
  ExecShellWait "runas" "$INSTDIR\hub-home.exe" "--instalar-sensores" SW_HIDE
  hubsens_fim:
!macroend

; Ao desinstalar (com tela), se o leitor de temperatura estiver configurado, oferece tirar a tarefa agendada e a pasta
; C:\Program Files\Hub Home Sensores (precisa de administrador). O driver PawnIO fica: outros programas podem usá-lo,
; e ele sai pelo "Aplicativos" do Windows.
!macro NSIS_HOOK_PREUNINSTALL
  IfSilent hubsens_des_fim
  IfFileExists "$INSTDIR\hub-home.exe" 0 hubsens_des_fim
  nsExec::Exec '"$INSTDIR\hub-home.exe" --sensores-instalado'
  Pop $0
  StrCmp $0 "0" 0 hubsens_des_fim
  MessageBox MB_YESNO|MB_ICONQUESTION "Tirar também o leitor de temperatura do Hub Home?$\r$\n$\r$\nO Windows vai pedir permissão de administrador. O driver PawnIO continua instalado e pode ser removido em Configurações → Aplicativos." IDNO hubsens_des_fim
  ExecShellWait "runas" "$INSTDIR\hub-home.exe" "--remover-sensores" SW_HIDE
  hubsens_des_fim:
!macroend
