$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:OS -ne 'Windows_NT') { throw 'Hosted Windows required' }
$report = [ordered]@{schema=1; source_revision=(git rev-parse HEAD).Trim(); run_id=$env:GITHUB_RUN_ID; result='FAIL'; test='synthetic STT to real LLM to real TTS'; physical_microphone='NOT_TESTED'; physical_playback='NOT_TESTED'; installed_ui='NOT_TESTED'}
try {
    # Keep both isolated local services alive across the native Rust test.
    & "$PSScriptRoot/test-windows-live-ollama.ps1" -AfterReady {
        & "$PSScriptRoot/test-windows-live-chatterbox.ps1" -AfterReady {
            & "$PSScriptRoot/test-windows-live-whisper.ps1" -Pipeline
        }
    }
    $report.result='PASS'
} finally {
    New-Item -ItemType Directory -Force evidence | Out-Null
    $report | ConvertTo-Json | Set-Content -Encoding utf8 evidence/windows-live-pipeline.json
    Get-Content evidence/windows-live-pipeline.json
}
