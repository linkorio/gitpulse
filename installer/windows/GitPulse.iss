; GitPulse for Windows x64. Compile with installer\windows\build.cmd.
#define Product "GitPulse"
#define Binary "gitpulse-desktop.exe"
#define Docs "https://github.com/linkorio/gitpulse/blob/main/wiki/home.md"
#ifdef TestBuild
  #define Programs "{app}\Test Start"
  #define Desktop "{app}\Test Desktop"
#else
  #define Programs "{userprograms}"
  #define Desktop "{userdesktop}"
#endif

[Setup]
#ifdef TestBuild
AppId=dev.gitpulse.installer.test
CreateUninstallRegKey=no
OutputDir={#TestBuild}
#else
AppId=dev.gitpulse.desktop
OutputDir=..\..\desktop\target
#endif
AppName={#Product}
AppVersion={#Version}
AppPublisher=Linkorio
VersionInfoCompany=Linkorio
AppPublisherURL=https://github.com/linkorio/gitpulse
AppSupportURL={#Docs}
DefaultDirName={localappdata}\Programs\GitPulse
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableWelcomePage=no
DisableDirPage=no
DisableProgramGroupPage=yes
DisableReadyPage=no
DisableFinishedPage=no
ShowLanguageDialog=yes
WizardStyle=modern dynamic
SetupIconFile=..\..\desktop\icons\icon.ico
UninstallDisplayIcon={app}\{#Binary}
LicenseFile=..\..\LICENSE
OutputBaseFilename=GitPulse-Setup-x64
Compression=lzma2
SolidCompression=yes
CloseApplications=no
RestartApplications=no

[Languages]
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[Messages]
ru.WelcomeLabel1=Установка GitPulse
en.WelcomeLabel1=Welcome to GitPulse
ru.WelcomeLabel2=GitPulse показывает активность команды и проектов GitLab.%n%nМастер установит GitPulse {#Version} для текущего пользователя. Вы сможете выбрать папку и создать ярлык на рабочем столе.%n%nЕсли GitPulse уже запущен, закройте его перед обновлением.
en.WelcomeLabel2=Explore your team's activity and projects in GitLab.%n%nSetup will install [name/ver] for your account. You can choose a folder and add a desktop shortcut.%n%nIf GitPulse is running, close it before updating.
ru.FinishedHeadingLabel=Спасибо за установку GitPulse!
en.FinishedHeadingLabel=Thank you for installing GitPulse!
ru.FinishedLabel=GitPulse готов к работе. Первый отчёт можно открыть на демоданных без подключения к GitLab.%n%nНажмите «Завершить», чтобы закрыть мастер.
en.FinishedLabel=GitPulse is ready. Try your first report with demo data before connecting to GitLab.%n%nClick Finish to close Setup.

[CustomMessages]
ru.Docs=Документация на GitHub
en.Docs=Documentation on GitHub
ru.DocsError=Не удалось открыть ссылку. Скопируйте адрес в браузер:
en.DocsError=Could not open the link. Copy this address into your browser:
ru.StartApp=Запустить GitPulse
en.StartApp=Launch GitPulse

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#Payload}"; DestDir: "{app}"; DestName: "{#Binary}"; Flags: ignoreversion
Source: "..\..\LICENSE"; DestDir: "{app}"; DestName: "GitPulse-LICENSE.txt"; Flags: ignoreversion
Source: "..\..\NOTICE"; DestDir: "{app}"; DestName: "GitPulse-NOTICE.txt"; Flags: ignoreversion

[Icons]
Name: "{#Programs}\GitPulse"; Filename: "{app}\{#Binary}"; WorkingDir: "{app}"
Name: "{#Desktop}\GitPulse"; Filename: "{app}\{#Binary}"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#Binary}"; WorkingDir: "{app}"; Description: "{cm:StartApp}"; Flags: nowait postinstall skipifsilent

[Code]
procedure OpenDocs(Sender: TObject; const Link: string; LinkType: TSysLinkType);
var
  ErrorCode: Integer;
begin
  if not ShellExecAsOriginalUser('open', '{#Docs}', '', '', SW_SHOWNORMAL, ewNoWait, ErrorCode) then
    MsgBox(CustomMessage('DocsError') + #13#10 + '{#Docs}', mbError, MB_OK);
end;

procedure InitializeWizard;
var
  DocsLabel: TNewLinkLabel;
begin
  DocsLabel := TNewLinkLabel.Create(WizardForm);
  DocsLabel.Parent := WizardForm;
  DocsLabel.Caption := '<a href="{#Docs}">' + CustomMessage('Docs') + '</a>';
  DocsLabel.UseVisualStyle := True;
  DocsLabel.OnLinkClick := @OpenDocs;
  DocsLabel.Left := ScaleX(14);
  DocsLabel.Top := WizardForm.NextButton.Top + (WizardForm.NextButton.Height - DocsLabel.Height) div 2;
  DocsLabel.Anchors := [akLeft, akBottom];
end;
