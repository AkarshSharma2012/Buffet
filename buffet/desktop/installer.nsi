; Installs Buffet for the person who runs it, so Windows asks for no administrator.
Unicode true
!include MUI2.nsh
!include LogicLib.nsh
!include FileFunc.nsh
Name "Buffet"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Buffet"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ManifestDPIAware true
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "Buffet"
VIAddVersionKey FileDescription "Buffet setup"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey LegalCopyright "Akarsh Sharma, MIT license"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Buffet"
!define MUI_ICON "${__FILEDIR__}/icon.ico"
!define MUI_UNICON "${__FILEDIR__}/icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Buffet.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open Buffet"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
; A program that is open cannot be replaced. Renaming its file shows whether it is.
!macro CLOSED
 ${If} ${FileExists} "$INSTDIR\Buffet.exe"
 again:
  ClearErrors
  Rename "$INSTDIR\Buffet.exe" "$INSTDIR\Buffet.old.exe"
  ${If} ${Errors}
   MessageBox MB_RETRYCANCEL "Close Buffet first, then press Retry." /SD IDCANCEL IDRETRY again
   SetErrorLevel 2
   Abort
  ${EndIf}
  Rename "$INSTDIR\Buffet.old.exe" "$INSTDIR\Buffet.exe"
 ${EndIf}
!macroend
Section
 !insertmacro CLOSED
 RMDir /r "$INSTDIR\resources"
 SetOutPath "$INSTDIR"
 File /r "${FROM}/*"
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 CreateShortcut "$SMPROGRAMS\Buffet.lnk" "$INSTDIR\Buffet.exe"
 CreateShortcut "$DESKTOP\Buffet.lnk" "$INSTDIR\Buffet.exe"
 WriteRegStr HKCU "Software\Classes\Directory\shell\Buffet" "" "Open with Buffet"
 WriteRegStr HKCU "Software\Classes\Directory\shell\Buffet" "Icon" "$INSTDIR\Buffet.exe"
 WriteRegStr HKCU "Software\Classes\Directory\shell\Buffet\command" "" '"$INSTDIR\Buffet.exe" "%1"'
 WriteRegStr HKCU "${KEY}" "DisplayName" "Buffet"
 WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
 WriteRegStr HKCU "${KEY}" "Publisher" "Akarsh Sharma"
 WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\Buffet.exe"
 WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
 WriteRegDWORD HKCU "${KEY}" "NoModify" 1
 WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
 ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
 WriteRegDWORD HKCU "${KEY}" "EstimatedSize" $0
SectionEnd
; Chats and settings in the .buffet folder stay, because the terminal version uses them too.
Section Uninstall
 !insertmacro CLOSED
 RMDir /r "$INSTDIR\resources"
 RMDir /r "$INSTDIR\locales"
 Delete "$INSTDIR\*.*"
 RMDir "$INSTDIR"
 Delete "$SMPROGRAMS\Buffet.lnk"
 Delete "$DESKTOP\Buffet.lnk"
 DeleteRegKey HKCU "Software\Classes\Directory\shell\Buffet"
 DeleteRegKey HKCU "${KEY}"
SectionEnd
