param([scriptblock]$AfterReady)
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:OS -ne 'Windows_NT') { throw 'Disposable hosted Windows required' }
$report = [ordered]@{schema=1; source_revision=(git rev-parse HEAD).Trim(); run_id=$env:GITHUB_RUN_ID; package='chatterbox-tts==0.1.7'; model_revision='5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18'; result='FAIL'; physical_playback='NOT_TESTED'; server='production loopback adapter'}
$dir = Join-Path $env:RUNNER_TEMP ('voice-chatterbox-' + [guid]::NewGuid().ToString('N'))
$server = $null
try {
    New-Item -ItemType Directory -Path $dir | Out-Null
    # setup-python exposes the exact interpreter; PATH can contain multiple Python installations.
    $basePython = Join-Path $env:pythonLocation 'python.exe'
    if (!(Test-Path -LiteralPath $basePython -PathType Leaf)) { throw 'Hosted Python executable not found' }
    $partial=Join-Path $dir "chatterbox-0.1.7"
    New-Item -ItemType Directory -Path $partial | Out-Null
    Set-Content -LiteralPath (Join-Path $partial "preserve.txt") -Value "fixture"
    $refused=$false
    try { & "$PSScriptRoot/setup-chatterbox-runtime.ps1" -Root $dir -Python $basePython } catch { $refused=$true }
    if (!$refused -or !(Test-Path -LiteralPath (Join-Path $partial "preserve.txt"))) { throw "Incomplete environment was not preserved" }
    & "$PSScriptRoot/setup-chatterbox-runtime.ps1" -Root $dir -Python $basePython -RetryIncomplete
    $backups=@(Get-ChildItem -LiteralPath $dir -Directory -Filter "chatterbox-incomplete-*")
    if ($backups.Count -ne 1 -or !(Test-Path -LiteralPath (Join-Path $backups[0].FullName "preserve.txt"))) { throw "Retry did not preserve the partial environment" }
    $report.partial_install_recovery="PASS"
    & "$PSScriptRoot/setup-chatterbox-runtime.ps1" -Root $dir -Python $basePython
    $python = Join-Path $dir 'chatterbox-0.1.7/Scripts/python.exe'
    $model = Join-Path $dir 'model'
    & $python scripts/live-chatterbox-fixture.py download $model
    if ($LASTEXITCODE -ne 0) { throw 'Pinned model download failed' }
    $env:HF_HUB_OFFLINE = '1'
    $env:TRANSFORMERS_OFFLINE = '1'
    $env:VOICE_UAT_TTS_URL = 'http://127.0.0.1:18881'
    $env:CHATTERBOX_MODEL_DIRECTORY = $model
    $env:CHATTERBOX_VARIANT = 'original'
    $env:CHATTERBOX_DEVICE = 'cpu'
    $env:CHATTERBOX_ALLOW_BUILTIN_VOICE = '1'
    $env:CHATTERBOX_PORT = '18881'
    $env:VOICE_DIRECTORY = Join-Path $dir 'voices'
    & $python scripts/test-managed-speech-lifecycle.py
    if ($LASTEXITCODE -ne 0) { throw 'Managed speech lifecycle failed' }
    $report.managed_lifecycle='PASS'
    $server = Start-Process -FilePath $python -ArgumentList @('server/chatterbox_server.py') -PassThru -RedirectStandardOutput (Join-Path $dir 'server.out') -RedirectStandardError (Join-Path $dir 'server.err')
    $ready = $false
    for ($i=0; $i -lt 180; $i++) {
        if ($server.HasExited) { throw 'Chatterbox server exited early' }
        try {
            $r = Invoke-WebRequest -Uri "$env:VOICE_UAT_TTS_URL/health" -TimeoutSec 2
            if ($r.StatusCode -eq 200 -and ($r.Content | ConvertFrom-Json).variant -eq "original") { $ready=$true; break }
        } catch {}
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { throw 'Chatterbox readiness timeout' }
    # Reject an unconfigured voice without loading the model or accessing a path.
    $invalid = @{input='Synthetic acceptance'; voice='missing_voice'; model='chatterbox'; response_format='wav'} | ConvertTo-Json
    $rejected = Invoke-WebRequest -Uri "$env:VOICE_UAT_TTS_URL/v1/audio/speech" -Method Post -ContentType 'application/json' -Body $invalid -SkipHttpErrorCheck
    if ($rejected.StatusCode -ne 400) { throw 'Missing voice was not rejected' }

    if ($AfterReady) {
        $report.mode = "pipeline_service"
        & $AfterReady
    } else {
        $report.mode = "standalone"
        cargo test --locked --manifest-path core/Cargo.toml --test live_tts live_chatterbox_audio -- --ignored --nocapture
        if ($LASTEXITCODE -ne 0) { throw 'Live Chatterbox inference failed' }
    }
    $health = Invoke-RestMethod -Uri "$env:VOICE_UAT_TTS_URL/health" -TimeoutSec 10
    if (-not $health.model_loaded) { throw 'Production model was not loaded' }
    $report.production_adapter='PASS'
    $report.missing_voice_rejected=$true
    $report.result='PASS'
} finally {
    if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue; $server.WaitForExit(10000) | Out-Null }
    if ($report.result -ne 'PASS' -and (Test-Path (Join-Path $dir 'server.err'))) { Get-Content (Join-Path $dir 'server.err') -Tail 30 }
    if (Test-Path $dir) { Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue }
    New-Item -ItemType Directory -Force evidence | Out-Null
    $report | ConvertTo-Json | Set-Content -Encoding utf8 evidence/windows-live-chatterbox.json
    Get-Content evidence/windows-live-chatterbox.json
}
