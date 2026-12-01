param([switch]$Pipeline)
# Real native Whisper, synthetic nonprivate Windows SAPI speech. Hosted runner only.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:OS -ne 'Windows_NT') {
    throw 'Requires disposable hosted Windows runner.'
}
$report = [ordered]@{ schema = 1; source_revision = (git rev-parse HEAD).Trim(); run_id = $env:GITHUB_RUN_ID; test = 'native-whisper-synthetic-speech'; model_sha256 = '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe'; result = 'FAIL'; physical_microphone = 'NOT_TESTED'; physical_playback = 'NOT_TESTED' }
$dir = Join-Path $env:RUNNER_TEMP ('voice-whisper-' + [guid]::NewGuid().ToString('N'))
$stream = $null
try {
    New-Item -ItemType Directory -Path $dir | Out-Null
    $model = Join-Path $dir 'ggml-base.bin'
    Invoke-WebRequest -Uri 'https://huggingface.co/ggerganov/whisper.cpp/resolve/fb5ed9369c26eaf08392504d8446da431e0fffb9/ggml-base.bin' -OutFile $model -TimeoutSec 180
    if ((Get-Item $model).Length -lt 100MB -or (Get-Item $model).Length -gt 160MB -or (Get-FileHash $model).Hash.ToLowerInvariant() -ne $report.model_sha256) {
        throw 'Pinned model checksum or size mismatch.'
    }
    $cases = if ($Pipeline) { @('pipeline') } else { @('normal', 'wake') }
    $report.cases = @()
    foreach ($case in $cases) {
    $wav = Join-Path $dir ('speech-' + $case + '.wav')
    $voice = New-Object -ComObject SAPI.SpVoice
    $stream = New-Object -ComObject SAPI.SpFileStream
    $format = New-Object -ComObject SAPI.SpAudioFormat
    $format.Type = 18 # 16 kHz, signed 16-bit, mono
    $stream.Format = $format
    $stream.Open($wav, 3, $false)
    $voice.AudioOutputStream = $stream
    $phrase = if ($case -eq 'pipeline') { 'What is six times seven? Answer with only the number.' } elseif ($case -eq 'wake') { 'Hey Jarvis, what time is it?' } else { 'This is a voice assistant test. The voice assistant is ready.' }
    $voice.Speak($phrase) | Out-Null
    $stream.Close()
    $stream = $null
    $bytes = [IO.File]::ReadAllBytes($wav)
    if ($bytes.Length -lt 44 -or [Text.Encoding]::ASCII.GetString($bytes, 0, 4) -ne 'RIFF' -or [Text.Encoding]::ASCII.GetString($bytes, 8, 4) -ne 'WAVE') { throw 'Invalid WAV' }
    $offset = 12
    $pcm = $null
    $formatValid = $false
    while ($offset + 8 -le $bytes.Length) {
        $id = [Text.Encoding]::ASCII.GetString($bytes, $offset, 4)
        $size = [BitConverter]::ToUInt32($bytes, $offset + 4)
        $start = $offset + 8
        if ($size -gt $bytes.Length - $start) { throw 'Truncated WAV chunk' }
        if ($id -eq 'fmt ' -and $size -ge 16) {
            $formatValid = [BitConverter]::ToUInt16($bytes, $start) -eq 1 -and [BitConverter]::ToUInt16($bytes, $start+2) -eq 1 -and [BitConverter]::ToUInt32($bytes, $start+4) -eq 16000 -and [BitConverter]::ToUInt16($bytes, $start+14) -eq 16
        }
        if ($id -eq 'data') { $pcm = [byte[]]::new($size); [Array]::Copy($bytes, $start, $pcm, 0, $size) }
        $offset = $start + $size + ($size % 2)
    }
    if (-not $formatValid -or -not $pcm) { throw 'Expected 16kHz mono PCM' }
    $env:VOICE_UAT_PCM = Join-Path $dir 'speech.pcm'
    [IO.File]::WriteAllBytes($env:VOICE_UAT_PCM, $pcm)
    $env:VOICE_UAT_WHISPER_MODEL = $model
    $test = if ($case -eq 'pipeline') { 'live_voice_pipeline' } elseif ($case -eq 'wake') { 'live_whisper_wake_phrase' } else { 'live_whisper_synthetic_speech' }
    $report.test = $test
    cargo test --locked --manifest-path src-tauri/Cargo.toml $test -- --ignored --nocapture
    if ($LASTEXITCODE -ne 0) { throw 'Live native Whisper test failed' }
    $report.cases += @{ name = $case; result = 'PASS' }
    }
    $report.result = 'PASS'
} finally {
    if ($stream) { $stream.Close() }
    Remove-Item Env:VOICE_UAT_PCM,Env:VOICE_UAT_WHISPER_MODEL -ErrorAction SilentlyContinue
    if (Test-Path $dir) { Remove-Item -LiteralPath $dir -Recurse -Force }
    New-Item -ItemType Directory -Force evidence | Out-Null
    $report | ConvertTo-Json | Set-Content -Encoding utf8 evidence/windows-live-whisper.json
    Get-Content evidence/windows-live-whisper.json
}
