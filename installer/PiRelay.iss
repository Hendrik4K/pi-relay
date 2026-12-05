#ifndef AppVersion
  #define AppVersion "26.12.05.3"
#endif
#ifndef ReleaseDir
  #define ReleaseDir "..\release-next"
#endif

[Setup]
#ifdef SmokeTest
AppId=PiRelay.InstallerSmoke
Uninstallable=no
CreateUninstallRegKey=no
#else
AppId={{E1463BD9-6FBD-4529-ACDB-6BA83BC7A4C2}
#endif
AppName=Pi Relay
AppVersion={#AppVersion}
AppPublisher=Pi Relay
DefaultDirName={localappdata}\Programs\Pi Relay
DefaultGroupName=Pi Relay
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputDir=..\artifacts
#ifdef SmokeTest
OutputBaseFilename=PiRelay-Setup-Smoke
#else
OutputBaseFilename=PiRelay-Setup-{#AppVersion}-x64
#endif
SetupIconFile=..\native\Assets\PiRelay.ico
UninstallDisplayIcon={app}\release\PiRelay.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
#ifndef SmokeTest
AppMutex=Local\PiRelayDesktop
#endif
CloseApplications=no
RestartApplications=no
DisableProgramGroupPage=yes
UninstallDisplayName=Pi Relay
SetupLogging=yes

[Languages]
Name: "german"; MessagesFile: "compiler:Languages\German.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
german.StartMenuEntry=Eintrag im Startmenü (damit die Windows-Suche Pi Relay findet)
english.StartMenuEntry=Start menu entry (so Windows search finds Pi Relay)
german.DesktopIcon=Symbol auf dem Desktop
english.DesktopIcon=Desktop icon
german.ViewerTask=Portablen TigerVNC Viewer automatisch einrichten (Download)
english.ViewerTask=Set up the portable TigerVNC Viewer automatically (download)
german.OpenApp=Pi Relay öffnen
english.OpenApp=Open Pi Relay
german.ProfileOnlyDir=Bitte einen Ordner in deinem Benutzerprofil wählen, zum Beispiel %1. Ordner wie C:\PiRelay könnten andere Konten dieses PCs verändern.
english.ProfileOnlyDir=Please choose a folder inside your user profile, for example %1. Folders such as C:\PiRelay could be changed by other accounts on this PC.
german.ProfileOnlyInstall=Pi Relay wird nur in deinem Benutzerprofil installiert (%1).
english.ProfileOnlyInstall=Pi Relay installs only inside your user profile (%1).
german.SshConfigFound=Deine vorhandene SSH-Konfiguration wurde gefunden.
english.SshConfigFound=Your existing SSH configuration was found.
german.SshConfigLater=SSH-Profile kannst du nach der Installation in Pi Relay einrichten.
english.SshConfigLater=You can set up SSH profiles in Pi Relay after installing.
german.SshPageTitle=Deine SSH-Zugänge
english.SshPageTitle=Your SSH access
german.SshPageSubtitle=Vorhandene Schlüssel weiterverwenden
english.SshPageSubtitle=Keep using your existing keys
german.SshKeysFound=%1 öffentliche Schlüssel gefunden in:
english.SshKeysFound=%1 public keys found in:
german.SshPageText=Pi Relay liest deine vorhandenen Profile und öffentlichen Schlüssel beim Start. Private Schlüssel und Hardware-Schlüssel bleiben an ihrem bisherigen Ort.%n%nEinstellungen bleiben bei Updates erhalten. Bei einer neuen Einrichtung kann Setup den portablen TigerVNC Viewer optional herunterladen. Eigene Viewer sind über die erweiterten Optionen verfügbar. Microsoft Edge WebView2 und Windows OpenSSH werden benötigt.
english.SshPageText=Pi Relay reads your existing profiles and public keys when it starts. Private keys and hardware keys stay where they are.%n%nSettings are kept across updates. On a new setup, Setup can download the portable TigerVNC Viewer for you. Your own viewer can be chosen under the advanced options. Microsoft Edge WebView2 and Windows OpenSSH are required.
german.ViewerProgress=Portablen Viewer herunterladen und prüfen ...
english.ViewerProgress=Downloading and checking the portable viewer ...
german.ViewerFailed=Pi Relay wurde installiert. Der Viewer konnte noch nicht eingerichtet werden. Du kannst die Einrichtung später im Pi-Bildschirm-Menü erneut starten.
english.ViewerFailed=Pi Relay is installed. The viewer could not be set up yet. You can start the setup again later from the Pi screen menu.

[Tasks]
Name: "startmenu"; Description: "{cm:StartMenuEntry}"
Name: "desktopicon"; Description: "{cm:DesktopIcon}"
#ifndef SmokeTest
Name: "viewer"; Description: "{cm:ViewerTask}"; Check: IsFreshSetup
#endif

[Files]
Source: "{#ReleaseDir}\*"; DestDir: "{app}\release"; Excludes: "*.pdb,build-info.json"; Flags: ignoreversion recursesubdirs createallsubdirs

#ifndef SmokeTest
[Icons]
Name: "{userprograms}\Pi Relay"; Filename: "{app}\release\PiRelay.exe"; WorkingDir: "{app}\release"; IconFilename: "{app}\release\PiRelay.exe"; AppUserModelID: "PiRelay.Desktop"; Tasks: startmenu
; On the user's own desktop. An icon the user deleted is not brought back by an update (DesktopIconWanted).
Name: "{userdesktop}\Pi Relay"; Filename: "{app}\release\PiRelay.exe"; WorkingDir: "{app}\release"; IconFilename: "{app}\release\PiRelay.exe"; Tasks: desktopicon; Check: DesktopIconWanted

; Switched off under "Customize" on a later run: that entry goes away.
[InstallDelete]
Type: files; Name: "{userprograms}\Pi Relay.lnk"; Tasks: not startmenu
Type: files; Name: "{userdesktop}\Pi Relay.lnk"; Tasks: not desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\App Paths\PiRelay.exe"; ValueType: string; ValueName: ""; ValueData: "{app}\release\PiRelay.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\App Paths\PiRelay.exe"; ValueType: string; ValueName: "Path"; ValueData: "{app}\release"
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "PiRelay"; ValueData: """{app}\release\PiRelay.exe"""; Check: HasAutostart; Flags: uninsdeletevalue

[Run]
Filename: "{app}\release\PiRelay.exe"; Description: "{cm:OpenApp}"; WorkingDir: "{app}\release"; Flags: nowait postinstall skipifsilent
#endif

[Code]
// Tasks chosen at the previous installation (none on a first install), read before this run overwrites them.
var PreviousTasks: String; HadSetup: Boolean;

function InitializeSetup: Boolean;
begin
  HadSetup := RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{E1463BD9-6FBD-4529-ACDB-6BA83BC7A4C2}_is1',
    'Inno Setup: Selected Tasks', PreviousTasks);
  PreviousTasks := ',' + Lowercase(PreviousTasks) + ',';
  Result := True;
end;

// First install, or the box is newly ticked: create the icon. Chosen last time already but deleted by the
// user since: leave the desktop alone.
function DesktopIconWanted: Boolean;
begin
  Result := (not HadSetup) or (Pos(',desktopicon,', PreviousTasks) = 0) or
    FileExists(ExpandConstant('{userdesktop}\Pi Relay.lnk'));
end;

function IsFreshSetup: Boolean;
begin
  Result := not FileExists(ExpandConstant('{localappdata}\PiRelay\settings.json')) and
    not FileExists(ExpandConstant('{app}\tools\vnc\viewer.json'));
end;

function HasAutostart: Boolean;
var Existing: String;
begin
  Result := RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'PiRelay', Existing) and (Existing <> '');
end;

// Only inside the user's own profile: a folder such as C:\PiRelay inherits write access for every
// account on this PC, so someone else could replace PiRelay.exe.
function InsideProfile(Dir: String): Boolean;
var Profile: String;
begin
  Profile := AddBackslash(ExpandConstant('{%USERPROFILE}'));
  Result := CompareText(Copy(AddBackslash(Dir), 1, Length(Profile)), Profile) = 0;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  if (CurPageID = wpSelectDir) and not InsideProfile(WizardDirValue) then begin
    MsgBox(FmtMessage(CustomMessage('ProfileOnlyDir'), [ExpandConstant('{localappdata}\Programs\Pi Relay')]), mbError, MB_OK);
    Result := False;
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  if InsideProfile(ExpandConstant('{app}')) then Result := ''
  else Result := FmtMessage(CustomMessage('ProfileOnlyInstall'), [ExpandConstant('{%USERPROFILE}')]);
end;

procedure InitializeWizard;
var Page: TOutputMsgWizardPage; Found: TFindRec; Count: Integer; Folder, ProfileInfo: String;
begin
  Folder := AddBackslash(GetEnv('USERPROFILE')) + '.ssh';
  Count := 0;
  if FindFirst(Folder + '\*.pub', Found) then begin
    try
      repeat
        if (Found.Attributes and FILE_ATTRIBUTE_DIRECTORY) = 0 then Count := Count + 1;
      until not FindNext(Found);
    finally
      FindClose(Found);
    end;
  end;
  if FileExists(Folder + '\config') then ProfileInfo := CustomMessage('SshConfigFound')
  else ProfileInfo := CustomMessage('SshConfigLater');
  Page := CreateOutputMsgPage(wpSelectDir, CustomMessage('SshPageTitle'), CustomMessage('SshPageSubtitle'),
    ProfileInfo + #13#10#13#10 + FmtMessage(CustomMessage('SshKeysFound'), [IntToStr(Count)]) + #13#10 + Folder + #13#10#13#10 +
    CustomMessage('SshPageText'));
end;

#ifndef SmokeTest
procedure CurStepChanged(CurStep: TSetupStep);
var ExitCode: Integer; Success: Boolean;
begin
  if (CurStep = ssPostInstall) and WizardIsTaskSelected('viewer') then begin
    WizardForm.StatusLabel.Caption := CustomMessage('ViewerProgress');
    Success := Exec(ExpandConstant('{app}\release\PiRelay.exe'), '--viewer-install',
      ExpandConstant('{app}\release'), SW_HIDE, ewWaitUntilTerminated, ExitCode);
    if (not Success) or (ExitCode <> 0) then begin
      Log('Automatische Viewer-Einrichtung fehlgeschlagen; Pi Relay bleibt installiert.');
      if not WizardSilent then MsgBox(CustomMessage('ViewerFailed'), mbInformation, MB_OK);
    end;
  end;
end;
#endif
