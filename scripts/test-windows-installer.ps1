# Automated engineering acceptance on a disposable Windows GitHub runner.
# Not intended to install/uninstall on an operator's live computer.
param(
    [string]$InstallerDirectory = 'src-tauri/target/release/bundle/nsis',
    [string]$ReportPath = 'evidence/windows-installer-smoke.json'
)
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT' -or $env:GITHUB_ACTIONS -ne 'true' -or -not $env:RUNNER_TEMP) {
    throw 'Run the installer smoke test only on a disposable Windows Actions runner.'
}

$expectedVersion = (Get-Content -Raw 'src-tauri/tauri.conf.json' | ConvertFrom-Json).version
$installRoot = Join-Path $env:RUNNER_TEMP ('voice-assistant-smoke-' + [guid]::NewGuid().ToString('N'))
$report = [ordered]@{
    schema = 1
    version = $expectedVersion
    platform = 'windows-x64'
    runner_os = [Environment]::OSVersion.VersionString
    run_id = $env:GITHUB_RUN_ID
    tested_at_utc = [DateTime]::UtcNow.ToString('o')
    engineering = [ordered]@{}
    manual_uat = 'PENDING'
    note = 'Disposable Windows runner; actual Windows 11 client hardware, AI models, microphone and playback are not tested.'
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
