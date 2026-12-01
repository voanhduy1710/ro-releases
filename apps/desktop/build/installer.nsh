; v0.2.0's NSIS uninstaller renames every file into a temporary tree. Metro's pnpm
; asset paths exceed MAX_PATH there, so upgrades fail even with no locked files.
; Replace that uninstaller before invoking it, then move the entire application
; directory atomically using extended paths. Save data lives outside $INSTDIR.
!macro customInit
  ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${AndIf} ${FileExists} "$INSTDIR\${UNINSTALL_FILENAME}"
    SetOutPath "$INSTDIR"
    File "/oname=${UNINSTALL_FILENAME}" "${UNINSTALLER_OUT_FILE}"
  ${EndIf}
  ; The parent installer must not hold $INSTDIR open while its uninstaller moves it.
  SetOutPath "$TEMP"
!macroend

!macro customRemoveFiles
  ; Release the working-directory handle before moving the installation folder.
  SetOutPath "$TEMP"
  ${If} ${isUpdated}
    InitPluginsDir
    ClearErrors
    Rename "\\?\$INSTDIR" "\\?\$PLUGINSDIR\old-install"
    ${If} ${Errors}
      Abort "The existing application directory could not be moved."
    ${EndIf}
    RMDir /r "\\?\$PLUGINSDIR\old-install"
  ${Else}
    RMDir /r "\\?\$INSTDIR"
  ${EndIf}
!macroend
