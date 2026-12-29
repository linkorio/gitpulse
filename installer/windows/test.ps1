# Run from the repository root with ISCC set to the Inno Setup compiler.
$ErrorActionPreference = 'Stop'
$root = Join-Path ([IO.Path]::GetTempPath()) ('GitPulse-test-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $root | Out-Null
$payload = (Resolve-Path 'desktop/target/release/gitpulse-desktop.exe').Path
$version = (Get-Content -Raw desktop/tauri.conf.json | ConvertFrom-Json).version
& $env:ISCC /Q "/DTestBuild=$root" "/DVersion=$version" "/DPayload=$payload" installer/windows/GitPulse.iss
if ($LASTEXITCODE) { throw 'Test installer build failed' }
$setup = Join-Path $root 'GitPulse-Setup-x64.exe'
foreach ($binary in $payload, $setup) {
    $info = (Get-Item -LiteralPath $binary).VersionInfo
    # Inno Setup pads version strings with spaces.
    if ($info.CompanyName.TrimEnd() -cne 'Linkorio' -or $info.ProductName.TrimEnd() -cne 'GitPulse') {
        throw "Unexpected publisher or product name in $binary"
    }
}

function Invoke-GitPulseTestPackage($path, $options) {
    $result = Start-Process -FilePath $path -WindowStyle Hidden -Wait -PassThru -ArgumentList (
        '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART ' + $options)
    if ($result.ExitCode -ne 0) { throw "Setup failed with exit code $($result.ExitCode)" }
}

foreach ($lang in 'ru','en') {
    $dir = Join-Path $root "Custom path $lang"
    $task = if ($lang -eq 'ru') { 'desktopicon' } else { '!desktopicon' }
    $options = "/LANG=$lang /DIR=""$dir"" /TASKS=""$task"""
    Invoke-GitPulseTestPackage $setup $options
    $app = Join-Path $dir 'gitpulse-desktop.exe'
    $start = Join-Path $dir 'Test Start/GitPulse.lnk'
    $shortcut = Join-Path $dir 'Test Desktop/GitPulse.lnk'
    if ((Get-FileHash $app).Hash -ne (Get-FileHash $payload).Hash) { throw 'Invalid payload' }
    foreach ($file in 'LICENSE','NOTICE') {
        if ((Get-FileHash "$dir/GitPulse-$file.txt").Hash -ne (Get-FileHash $file).Hash) { throw "$file mismatch" }
    }
    if (!(Test-Path $start) -or ((Test-Path $shortcut) -ne ($lang -eq 'ru'))) { throw 'Shortcut mismatch' }
    $marker = Join-Path $dir 'user-data.test'
    Set-Content -LiteralPath $marker -Value 'preserve'
    Invoke-GitPulseTestPackage $setup $options
    Invoke-GitPulseTestPackage (Join-Path $dir 'unins000.exe') ''
    foreach ($item in $app,$start,$shortcut,"$dir/GitPulse-LICENSE.txt","$dir/GitPulse-NOTICE.txt") {
        if (Test-Path $item) { throw "Uninstall left $item" }
    }
    if ((Get-Content -LiteralPath $marker) -ne 'preserve') { throw 'Lost user data' }
    Remove-Item -LiteralPath $marker
    Write-Output "OK $lang - install, shortcuts, update, uninstall"
}
Remove-Item -LiteralPath $setup
