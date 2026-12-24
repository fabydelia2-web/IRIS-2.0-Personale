; Official Windows installer for IRIS 2.0 Personale.
; Installer is intentionally unsigned: no code-signing certificate is purchased or assumed.
#ifndef AppVersion
  #define AppVersion "3.2.0"
#endif

#define AppName "IRIS 2.0 Personale"
#define AppPublisher "Progetto personale IRIS"
#define AppURL "https://github.com/fabydelia2-web/IRIS-2.0-Personale"

[Setup]
AppId={{6D0D7C3E-4B4A-4C47-9D1B-2A7D5B3E9F10}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL={#AppURL}
AppSupportURL={#AppURL}/issues
AppUpdatesURL={#AppURL}/releases
DefaultDirName={autopf}\IRIS 2.0 Personale
DefaultGroupName=IRIS 2.0 Personale
DisableProgramGroupPage=yes
DisableDirPage=no
UsePreviousAppDir=yes
UsePreviousGroup=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir=..\release
OutputBaseFilename=IRIS-Setup
SetupIconFile=..\assets\iris.ico
UninstallDisplayIcon={app}\IRIS 2.0 Personale.exe
UninstallDisplayName={#AppName}
LicenseFile=..\LICENSE-IRIS.txt
Compression=lzma2/max
SolidCompression=yes
LZMAUseSeparateProcess=yes
WizardStyle=modern
ShowLanguageDialog=auto
CloseApplications=yes
RestartApplications=no
AllowNoIcons=yes
VersionInfoVersion={#AppVersion}.0
VersionInfoProductVersion={#AppVersion}.0
VersionInfoCompany={#AppPublisher}
VersionInfoDescription=IRIS 2.0 Personale - Programma di installazione
VersionInfoProductName={#AppName}
VersionInfoOriginalFileName=IRIS-Setup.exe

[Languages]
Name: "italian"; MessagesFile: "compiler:Languages\Italian.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: checkedonce

[Files]
Source: "..\release\IRIS Personale {#AppVersion}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\IRIS 2.0 Personale"; Filename: "{app}\IRIS 2.0 Personale.exe"; WorkingDir: "{app}"; IconFilename: "{app}\IRIS 2.0 Personale.exe"; Comment: "IRIS 2.0 Personale"
Name: "{group}\Disinstalla IRIS 2.0 Personale"; Filename: "{uninstallexe}"; Comment: "Rimuove IRIS 2.0 Personale senza cancellare i dati personali"
Name: "{autodesktop}\IRIS 2.0 Personale"; Filename: "{app}\IRIS 2.0 Personale.exe"; WorkingDir: "{app}"; IconFilename: "{app}\IRIS 2.0 Personale.exe"; Tasks: desktopicon; Comment: "IRIS 2.0 Personale"

[Run]
Filename: "{app}\IRIS 2.0 Personale.exe"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent

; Personal data, memory, configuration, downloaded voice models and Piper voices live in
; %APPDATA%\IRIS 2.0 Personale and are deliberately never removed by this uninstaller.
