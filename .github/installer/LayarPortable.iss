#define AppVersion "1.0.0"

#ifndef StageDir
  #define StageDir "."
#endif

#ifndef OutputDir
  #define OutputDir "."
#endif

[Setup]
AppId={{1AEBC35B-0D61-4438-ABDD-A95CD7D36A0C}
AppName=Layar
AppVersion={#AppVersion}
DefaultDirName={tmp}\Layar-v{#AppVersion}
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableWelcomePage=yes
DisableReadyPage=yes
DisableFinishedPage=yes
DisableStartupPrompt=yes
Uninstallable=no
CreateUninstallRegKey=no
PrivilegesRequired=lowest
OutputDir={#OutputDir}
OutputBaseFilename=Layar-Windows-x64-v{#AppVersion}-portable
Compression=lzma2/ultra64
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
WizardStyle=modern

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Code]
procedure CurStepChanged(CurStep: TSetupStep);
var
  ExitCode: Integer;
begin
  if CurStep = ssPostInstall then
  begin
    if not Exec(ExpandConstant('{app}\Layar.exe'), '', ExpandConstant('{app}'), SW_SHOWNORMAL, ewWaitUntilTerminated, ExitCode) then
      MsgBox('Tidak dapat menjalankan Layar. Pastikan Microsoft Edge WebView2 Runtime sudah terpasang.', mbError, MB_OK);

    DelTree(ExpandConstant('{app}'), True, True, True);
  end;
end;
