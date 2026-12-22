!ifndef BUILD_UNINSTALLER
  !ifndef ONE_CLICK
    !include "LogicLib.nsh"
    !include "nsDialogs.nsh"

    Var DshDirectoryPage
    Var DshDirectoryEdit
    Var DshDirectoryNormalizationActive

    ; MUI invokes this after the assisted installer's directory page is ready.
    ; Normalize a selected drive root immediately so the page does not reject it
    ; before electron-builder's later install-time sanitization can run.
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW DshDirectoryPageShow

    Function DshDirectoryPageShow
      FindWindow $DshDirectoryPage "#32770" "" $HWNDPARENT
      GetDlgItem $DshDirectoryEdit $DshDirectoryPage 1019
      ${NSD_OnChange} $DshDirectoryEdit DshDirectoryChanged
      Call DshNormalizeDriveRoot
    FunctionEnd

    Function DshDirectoryChanged
      Pop $0
      Call DshNormalizeDriveRoot
    FunctionEnd

    Function DshNormalizeDriveRoot
      ${If} $DshDirectoryNormalizationActive == "1"
        Return
      ${EndIf}

      ${NSD_GetText} $DshDirectoryEdit $0
      StrLen $1 $0

      ; Accept both forms produced by typing or the Windows folder picker:
      ; "D:" and "D:\". Any non-root directory is left untouched.
      ${If} $1 == 2
        StrCpy $2 $0 1 1
        ${If} $2 != ":"
          Return
        ${EndIf}
        StrCpy $3 "$0\${APP_FILENAME}"
      ${ElseIf} $1 == 3
        StrCpy $2 $0 1 1
        ${If} $2 != ":"
          Return
        ${EndIf}
        StrCpy $2 $0 1 2
        ${If} $2 != "\"
          Return
        ${EndIf}
        StrCpy $3 "$0${APP_FILENAME}"
      ${Else}
        Return
      ${EndIf}

      StrCpy $DshDirectoryNormalizationActive "1"
      StrCpy $INSTDIR $3
      ${NSD_SetText} $DshDirectoryEdit $3
      StrCpy $DshDirectoryNormalizationActive "0"
    FunctionEnd
  !endif
!endif

; The Windows Dev updater passes --updated and /D=<running app directory>.
; Never uninstall that copy before we have a verified replacement on its volume.
!ifndef BUILD_UNINSTALLER
!if "${APP_ID}" == "io.dsh.desktop.dev"
  Var DshWork
  Var DshArchive
  Var DshLive
  Var DshFailure
  Var DshBadFile
  Var DshMoveError

  ; The app, its helpers, and a file scanner can release their last handles
  ; shortly after the updater starts. Rename on the same volume only. Never
  ; overwrite a directory that appeared in the meantime or defer to reboot.
  !macro DshMoveTree STEP FROM TO
    StrCpy $R4 "${FROM}"
    StrCpy $R5 "${TO}"
    StrCpy $R6 40
    DshMove${STEP}:
      System::Call 'kernel32::MoveFileW(w R4, w R5) i.r6 ?e'
      Pop $DshMoveError
      StrCmp $6 0 0 DshMoved${STEP}
      StrCmp $DshMoveError 5 DshWait${STEP}
      StrCmp $DshMoveError 32 DshWait${STEP}
      StrCmp $DshMoveError 33 DshWait${STEP} DshFailed${STEP}
    DshWait${STEP}:
      IntCmp $R6 0 DshFailed${STEP}
      DetailPrint "Retry ${STEP} (Windows $DshMoveError, $R6)"
      IntOp $R6 $R6 - 1
      Sleep 350
      Goto DshMove${STEP}
    DshFailed${STEP}:
      StrCpy $DshFailure "$DshFailure (${STEP}, Windows $DshMoveError)"
      SetErrors
      Goto DshMoveDone${STEP}
    DshMoved${STEP}:
      ClearErrors
    DshMoveDone${STEP}:
  !macroend

  !macro DshPrepareInstall
    StrCpy $DshWork ""
    StrCpy $DshArchive "$PLUGINSDIR"
    StrCpy $DshLive "$INSTDIR"
    ReadRegStr $R0 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${If} $R0 == $INSTDIR
    ${AndIf} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ${AndIf} ${FileExists} "$INSTDIR\${UNINSTALL_FILENAME}"
      ; Never stage inside the running tree, on the system temp volume,
      ; at a drive root or through an installation-directory junction.
      StrCpy $DshFailure "无法创建临时安装目录。请检查安装盘可用空间和目录权限。"
      StrLen $R1 "$INSTDIR"
      IntCmp $R1 3 DshInstallFailed DshInstallFailed 0
      System::Call 'kernel32::GetFileAttributesW(w "$INSTDIR") i.r1'
      IntOp $1 $1 & 0x400
      StrCmp $1 0 0 DshInstallFailed
      ${StdUtils.GetParentPath} $R0 "$INSTDIR"
      StrCmp $R0 "" DshInstallFailed
      ClearErrors
      GetTempFileName $R1 "$R0"
      IfErrors DshInstallFailed
      Delete "$R1"
      IfErrors DshInstallFailed
      System::Call 'kernel32::CreateDirectoryW(w R1, p 0) i.r2'
      StrCmp $2 0 DshInstallFailed
      StrCpy $DshWork "$R1"
      StrCpy $DshArchive "$R1"
      ; Reserve room for the embedded archive, expanded tree and filesystem overhead.
      System::Call 'kernel32::GetDiskFreeSpaceExW(w "$DshWork", *l .r1, p 0, p 0) i.r2'
      StrCmp $2 0 DshInstallFailed
      ClearErrors
      FileOpen $R2 "$EXEPATH" r
      IfErrors DshInstallFailed
      FileSeek $R2 0 END $R3
      FileClose $R2
      IfErrors DshInstallFailed
      IntOp $R3 $R3 / 1024
      IntOp $R3 $R3 + ${APP_64_UNPACKED_SIZE}
      IntOp $R3 $R3 + 262144
      System::Int64Op $1 / 1024
      Pop $2
      System::Int64Op $2 < $R3
      Pop $2
      StrCmp $2 0 +3
        StrCpy $DshFailure "安装盘空间不足，请释放空间后重试。本次没有替换旧版。"
        Goto DshInstallFailed
      StrCpy $INSTDIR "$DshWork\new"
    ${ElseIf} ${isUpdated}
      StrCpy $DshFailure "无法确认原安装目录。请使用完整安装包在原目录修复安装。"
      Goto DshInstallFailed
    ${EndIf}
  !macroend

  ; The build embeds SHA-512 digests computed from the actual x64 payload.
  !macro DshCheckFile NAME DIGEST
    StrCpy $DshBadFile "${NAME}"
    ${StdUtils.HashFile} $R0 "SHA2-512" "$INSTDIR\${NAME}"
    StrCmp $R0 "${DIGEST}" 0 DshStageFailed
  !macroend

  !macro DshCheckInstalled
    StrCpy $DshBadFile "${APP_EXECUTABLE_FILENAME}"
    IfFileExists "$INSTDIR\$DshBadFile" 0 DshStageFailed
    StrCpy $DshBadFile "${UNINSTALL_FILENAME}"
    IfFileExists "$INSTDIR\$DshBadFile" 0 DshStageFailed
    !insertmacro DshCheckStartup
  !macroend

  ; This cache is optional. Avoid consuming the last space on C: after a
  ; successful upgrade on another volume. A missing base causes a full download.
  !macro DshCacheInstaller
    ${If} $installMode == "all"
      SetShellVarContext current
    ${EndIf}
    System::Call 'kernel32::GetDiskFreeSpaceExW(w "$LOCALAPPDATA", *l .r1, p 0, p 0) i.r2'
    StrCmp $2 0 DshCacheDone
    ClearErrors
    FileOpen $R2 "$EXEPATH" r
    IfErrors DshCacheDone
    FileSeek $R2 0 END $R3
    FileClose $R2
    IfErrors DshCacheDone
    System::Int64Op $1 - $R3
    Pop $2
    System::Int64Op $2 < 268435456
    Pop $2
    ${If} $2 == 0
      !insertmacro copyFile "$EXEPATH" "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
    ${EndIf}
    DshCacheDone:
      ${If} $installMode == "all"
        SetShellVarContext all
      ${EndIf}
      ClearErrors
  !macroend

  !macro DshCommitInstall
    !insertmacro DshCheckInstalled
    StrCmp $DshWork "" DshInstallReady
    SetOutPath "$PLUGINSDIR"
    StrCpy $DshFailure "无法替换程序文件。请关闭客户端、检查安装目录权限后重试。"
    !insertmacro DshMoveTree Backup "$DshLive" "$DshWork\old"
    IfErrors DshInstallFailed
    !insertmacro DshMoveTree Activate "$DshWork\new" "$DshLive"
    IfErrors DshRollback
    StrCpy $INSTDIR "$DshLive"
    ; Validate the final paths too, before registry writes and --force-run.
    !insertmacro DshCheckInstalled
    RMDir /r "$DshWork"
    Goto DshInstallReady

    DshStageFailed:
      StrCpy $DshFailure "安装文件缺失或校验失败：$DshBadFile。请检查可用空间及安全软件的隔离记录，再用完整安装包修复。"
      StrCmp $DshWork "" DshInstallFailed
      StrCmp $INSTDIR $DshLive 0 DshInstallFailed
      SetOutPath "$PLUGINSDIR"
      !insertmacro DshMoveTree Withdraw "$DshLive" "$DshWork\new"
      IfErrors DshKeepBackup
    DshRollback:
      !insertmacro DshMoveTree Restore "$DshWork\old" "$DshLive"
      IfErrors DshKeepBackup
      Goto DshInstallFailed
    DshKeepBackup:
      StrCpy $DshFailure "无法完成更新或自动还原 (Windows $DshMoveError)。旧版保留在 $DshWork\old，请勿删除。"
      StrCpy $DshWork ""
    DshInstallFailed:
      SetOutPath "$PLUGINSDIR"
      StrCpy $INSTDIR "$DshLive"
      StrCmp $DshWork "" +2
      RMDir /r "$DshWork"
      DetailPrint "$DshFailure"
      ${If} ${isForceRun}
        MessageBox MB_OK|MB_ICONSTOP "$DshFailure"
      ${Else}
        MessageBox MB_OK|MB_ICONSTOP "$DshFailure" /SD IDOK
      ${EndIf}
      SetErrorLevel 2
      Quit
    DshInstallReady:
      SetOutPath "$INSTDIR"
      !insertmacro DshCacheInstaller
  !macroend
!endif
!endif
