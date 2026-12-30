!macro NSIS_HOOK_PREINSTALL
  ; Libera a DLL antiga em uma atualização
  ${If} ${FileExists} "$INSTDIR\meeting-effects-camera.dll"
    ExecWait '"$SYSDIR\regsvr32.exe" /u /s "$INSTDIR\meeting-effects-camera.dll"'
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ExecWait '"$SYSDIR\regsvr32.exe" /s "$INSTDIR\meeting-effects-camera.dll"' $0
  ${If} $0 != 0
    MessageBox MB_ICONEXCLAMATION|MB_OK "A câmera virtual não pôde ser registrada (código $0). Rode o instalador de novo." /SD IDOK
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ExecWait '"$SYSDIR\regsvr32.exe" /u /s "$INSTDIR\meeting-effects-camera.dll"'
!macroend
