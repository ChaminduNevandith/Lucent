; Lucent NSIS installer hooks.
;
; Start-with-Windows is enabled by default for installed copies. The app keeps
; the same value in sync on launch, so users can still disable it from
; Settings. Removing the value on uninstall avoids a dead startup entry.

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Lucent" '"$INSTDIR\${MAINBINARYNAME}.exe" --background'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Lucent"
!macroend
