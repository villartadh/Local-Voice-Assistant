# Automated engineering acceptance on a disposable Windows GitHub runner.
# Not intended to install/uninstall on an operator's live computer.
param(
    [string]$InstallerDirectory = 'src-tauri/target/release/bundle/nsis',
    [string]$ReportPath = 'evidence/windows-installer-smoke.json'
)
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT' -or $env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or -not $env:RUNNER_TEMP) {
    throw 'Run the installer smoke test only on a disposable Windows Actions runner.'
}

$expectedVersion = (Get-Content -Raw 'src-tauri/tauri.conf.json' | ConvertFrom-Json).version
$installRoot = Join-Path $env:RUNNER_TEMP ('voice-assistant-smoke-' + [guid]::NewGuid().ToString('N'))
# The installer uses the normal Tauri app config directory. Accept only a
# fresh disposable runner; never operate on existing application data.
$fixtureData = Join-Path ([Environment]::GetFolderPath('ApplicationData')) 'com.localvoice.assistant'
if (Test-Path -LiteralPath $fixtureData) {
    throw 'Unexpected existing application data; refusing the disposable fixture.'
}
$report = [ordered]@{
    schema = 1
    version = $expectedVersion
    platform = 'windows-x64'
    runner_os = [Environment]::OSVersion.VersionString
    run_id = $env:GITHUB_RUN_ID
    tested_at_utc = [DateTime]::UtcNow.ToString('o')
    engineering = [ordered]@{}
    manual_uat = 'PENDING'
    note = 'Disposable Windows runner; same-version reinstall uses synthetic settings and SQLite only. Cross-version upgrades, rollback, real Windows 11 hardware, AI models, microphone and playback are not tested.'
}
$app = $null
$failure = $null

function Invoke-QuietInstaller([string]$Executable, [string]$Arguments) {
    $process = Start-Process -FilePath $Executable -ArgumentList $Arguments -PassThru
    if (-not $process.WaitForExit(180000)) {
        Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
        throw 'Installer or uninstaller exceeded its three-minute timeout.'
    }
    if ($process.ExitCode -ne 0) {
        throw "Installer or uninstaller returned exit code $($process.ExitCode)."
    }
}

function Stop-TestAssistant($Process) {
    if ($null -eq $Process) { return }
    $Process.Refresh()
    if (-not $Process.HasExited) {
        Stop-Process -Id $Process.Id -Force -ErrorAction Stop
        if (-not $Process.WaitForExit(10000)) { throw 'Test assistant did not stop.' }
    }
}
function Assert-OrdinaryFixtureFile([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Unexpected non-regular fixture file.'
    }
}
function Get-FixtureHash([string]$Path) {
    Assert-OrdinaryFixtureFile $Path
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
}

function Get-PeMachine([string]$Executable) {
    $stream = [System.IO.File]::OpenRead($Executable)
    $reader = [System.IO.BinaryReader]::new($stream)
    try {
        if ($reader.ReadUInt16() -ne 0x5A4D) { throw 'Invalid MZ executable signature.' }
        $stream.Position = 0x3C
        $peOffset = $reader.ReadUInt32()
        if ($peOffset -gt ($stream.Length - 6)) { throw 'Invalid PE header offset.' }
        $stream.Position = $peOffset
        if ($reader.ReadUInt32() -ne 0x00004550) { throw 'Invalid PE header signature.' }
        return $reader.ReadUInt16()
    } finally {
        $reader.Dispose()
        $stream.Dispose()
    }
}

try {
    $installers = @(Get-ChildItem -LiteralPath $InstallerDirectory -Filter '*_x64-setup.exe' -File)
    if ($installers.Count -ne 1) { throw 'Expected exactly one x64 NSIS setup executable.' }
    $installer = $installers[0]
    $report.installer = $installer.Name
    $report.installer_sha256 = (Get-FileHash -LiteralPath $installer.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    $report.installer_size_bytes = $installer.Length
    $report.engineering.bundle = 'PASS'

    if (Get-Process -Name 'local-voice-assistant' -ErrorAction SilentlyContinue) {
        throw 'Unexpected pre-existing assistant process on the test runner.'
    }
    # NSIS /D must be the last argument and must not be quoted, even for a path containing spaces.
    Invoke-QuietInstaller $installer.FullName "/S /D=$installRoot"
    $report.engineering.silent_install = 'PASS'
    $binary = Join-Path $installRoot 'local-voice-assistant.exe'
    if (-not (Test-Path -LiteralPath $binary -PathType Leaf)) { throw 'Installed application executable is missing.' }
    if ((Get-PeMachine $binary) -ne 0x8664) { throw 'Installed application is not an x64 PE executable.' }
    $report.engineering.installed_x64 = 'PASS'
    $report.application_sha256 = (Get-FileHash -LiteralPath $binary -Algorithm SHA256).Hash.ToLowerInvariant()
    $info = (Get-Item -LiteralPath $binary).VersionInfo
    $report.application_version = $info.ProductVersion
    $expected = [version]$expectedVersion
    if ($info.ProductMajorPart -ne $expected.Major -or $info.ProductMinorPart -ne $expected.Minor -or $info.ProductBuildPart -ne $expected.Build) {
        throw "Installed application version does not match $expectedVersion."
    }
    $report.engineering.version = 'PASS'

    # Verify the packaged provisioning script is byte-identical to reviewed source.
    $setupScript = Join-Path $installRoot 'setup-models.ps1'
    if (-not (Test-Path -LiteralPath $setupScript -PathType Leaf)) { throw 'Packaged model setup script is missing.' }
    if ((Get-FileHash -LiteralPath $setupScript).Hash -ne (Get-FileHash -LiteralPath 'scripts/setup-models.ps1').Hash) {
        throw 'Packaged model setup script is not identical to source.'
    }
    $report.engineering.provisioning_resource = 'PASS'
    # Offline check-only mode must neither create files nor download. Use an
    # isolated fixture, temporarily redirecting the environment only in this process.
    $oldLocalAppData = $env:LOCALAPPDATA
    $fixture = Join-Path $env:RUNNER_TEMP ('voice-provisioning-' + [guid]::NewGuid().ToString('N'))
    try {
        $env:LOCALAPPDATA = $fixture
        $probe = & $setupScript -CheckOnly | ConvertFrom-Json
        if ($probe.downloads_performed -or $probe.whisper_checksum_valid -or (Test-Path -LiteralPath $fixture)) {
            throw 'Check-only mode created state or reported an absent model as valid.'
        }
        $modelDirectory = Join-Path $fixture 'LocalVoiceAssistant\models'
        New-Item -ItemType Directory -Path $modelDirectory -Force | Out-Null
        $fakeModel = Join-Path $modelDirectory 'ggml-base.bin'
        Set-Content -LiteralPath $fakeModel -Value 'invalid model fixture'
        $before = (Get-FileHash -LiteralPath $fakeModel).Hash
        $probe = & $setupScript -CheckOnly | ConvertFrom-Json
        if ($probe.whisper_checksum_valid -or $probe.downloads_performed -or (Get-FileHash -LiteralPath $fakeModel).Hash -ne $before) {
            throw 'Check-only mode accepted or changed an invalid model.'
        }
        $report.engineering.provisioning_offline_probe = 'PASS'
    } finally {
        $env:LOCALAPPDATA = $oldLocalAppData
        if (Test-Path -LiteralPath $fixture) { Remove-Item -LiteralPath $fixture -Recurse -Force }
    }

    # Native startup with the actual installed executable, no AI models or microphone.
    $app = Start-Process -FilePath $binary -WorkingDirectory $installRoot -PassThru
    $deadline = [DateTime]::UtcNow.AddSeconds(60)
    $settingsVisible = $false
    while ([DateTime]::UtcNow -lt $deadline) {
        Start-Sleep -Milliseconds 500
        $app.Refresh()
        if ($app.HasExited) { throw "Installed application exited early with code $($app.ExitCode)." }
        if ($app.MainWindowTitle -eq 'Voice Assistant Settings') {
            $settingsVisible = $true
            break
        }
    }
    if (-not $settingsVisible) { throw 'First-run native Settings window was not detected within 60 seconds.' }
    $report.engineering.native_settings_window = 'PASS'
    Start-Sleep -Seconds 3
    $app.Refresh()
    if ($app.HasExited) { throw 'Application exited during the startup liveness check.' }
    $report.engineering.startup_liveness = 'PASS'

    # The Settings webview lists local sources on first load, creating a real
    # SQLite file. Check it exists before using it as a synthetic fixture.
    $db = Join-Path $fixtureData 'knowledge.sqlite3'
    $deadline = [DateTime]::UtcNow.AddSeconds(30)
    $dbReady = $false
    while ([DateTime]::UtcNow -lt $deadline) {
        if ((Test-Path -LiteralPath $db -PathType Leaf) -and
            (Get-Item -LiteralPath $db).Length -ge 100 -and
            -not (Test-Path -LiteralPath "$db-journal") -and
            -not (Test-Path -LiteralPath "$db-wal")) {
            $dbReady = $true
            break
        }
        Start-Sleep -Milliseconds 500
    }
    if (-not $dbReady) { throw 'SQLite fixture did not finish initialization.' }
    Stop-TestAssistant $app
    $app = $null
    $dataItem = Get-Item -LiteralPath $fixtureData -Force
    if (-not $dataItem.PSIsContainer -or ($dataItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Unexpected application data directory.'
    }
    Assert-OrdinaryFixtureFile $db
    $dbStream = [IO.File]::OpenRead($db)
    try {
        $header = [byte[]]::new(16)
        if ($dbStream.Read($header, 0, 16) -ne 16 -or
            [Text.Encoding]::ASCII.GetString($header) -ne ('SQLite format 3' + [char]0)) {
            throw 'SQLite fixture was not initialized.'
        }
    } finally { $dbStream.Dispose() }

    # These are explicit synthetic settings, written only to previously absent
    # files on this disposable runner. Neither model nor recording is used.
    $settings = Join-Path $fixtureData 'config.json'
    $backup = Join-Path $fixtureData 'config.bak'
    $utf8 = [Text.UTF8Encoding]::new($false)
    foreach ($entry in @(@{path=$settings; text='{"chat_model":"qwen3:1.7b","tts_enabled":false}'},
                           @{path=$backup; text='{"chat_model":"qwen3:4b","tts_enabled":false}'})) {
        $stream = [IO.File]::Open($entry.path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
        try {
            $payload = $utf8.GetBytes($entry.text)
            $stream.Write($payload, 0, $payload.Length)
            $stream.Flush()
        } finally { $stream.Dispose() }
    }
    $files = @($settings, $backup, $db)
    $hashes = @{}
    foreach ($file in $files) { $hashes[$file] = Get-FixtureHash $file }

    # Reinstall the exact same version into the same isolated install path.
    # This is NOT a cross-version upgrade or downgrade.
    Invoke-QuietInstaller $installer.FullName "/S /D=$installRoot"
    foreach ($file in $files) {
        if ((Get-FixtureHash $file) -ne $hashes[$file]) { throw 'Reinstall changed a synthetic state file.' }
    }
    if ((Get-FileHash -LiteralPath $binary -Algorithm SHA256).Hash.ToLowerInvariant() -ne $report.application_sha256) {
        throw 'Reinstalled executable differs from verified installed bytes.'
    }
    $report.engineering.reinstall_state_preserved = 'PASS'
    $app = Start-Process -FilePath $binary -WorkingDirectory $installRoot -PassThru
    Start-Sleep -Seconds 8
    $app.Refresh()
    if ($app.HasExited) { throw 'Reinstalled application exited during startup.' }
    if ((Get-FixtureHash $settings) -ne $hashes[$settings] -or
        (Get-FixtureHash $backup) -ne $hashes[$backup]) { throw 'Restart changed saved synthetic settings.' }
    $report.engineering.reinstall_startup_liveness = 'PASS'
} catch {
    $failure = $_.Exception.Message
} finally {
    if ($app) {
        $app.Refresh()
        if (-not $app.HasExited) {
            Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue
            $app.WaitForExit(10000) | Out-Null
        }
    }
    # Attempt cleanup even if startup failed, but only in this isolated install path.
    $uninstaller = Join-Path $installRoot 'uninstall.exe'
    if (Test-Path -LiteralPath $uninstaller -PathType Leaf) {
        try {
            Invoke-QuietInstaller $uninstaller '/S'
            $deadline = [DateTime]::UtcNow.AddSeconds(30)
            while ((Test-Path -LiteralPath (Join-Path $installRoot 'local-voice-assistant.exe')) -and [DateTime]::UtcNow -lt $deadline) {
                Start-Sleep -Milliseconds 500
            }
            if (Test-Path -LiteralPath (Join-Path $installRoot 'local-voice-assistant.exe')) {
                throw 'Application executable remained after silent uninstall.'
            }
            $report.engineering.silent_uninstall = 'PASS'
        } catch {
            $report.engineering.silent_uninstall = 'FAIL'
            if (-not $failure) { $failure = $_.Exception.Message }
        }
    } elseif (-not $failure) {
        $failure = 'Installed uninstaller not found.'
    }
    $report.result = if ($failure) { 'FAIL' } else { 'PASS' }
    if ($failure) { $report.failure = $failure }
    $parent = Split-Path -Parent $ReportPath
    if ($parent) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
    $report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $ReportPath -Encoding utf8
    Get-Content -LiteralPath $ReportPath
}
if ($failure) { throw $failure }
