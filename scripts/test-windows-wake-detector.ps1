# Experimental offline keyword detector feasibility gate. Never opens a microphone.
# Use Windows PowerShell 5.1 (System.Speech is part of .NET Framework).
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:OS -ne 'Windows_NT') {
    throw 'Requires disposable hosted Windows runner.'
}
$report = [ordered]@{
    schema = 1; source_revision = (git rev-parse HEAD).Trim()
    run_id = $env:GITHUB_RUN_ID; test = 'windows-offline-wake-grammar'
    result = 'FAIL'; physical_microphone = 'NOT_TESTED'
    threshold = 0.80; candidate_threshold = 0.65; cases = @(); recognizer = 'UNAVAILABLE'; strict_result = 'FAIL'
}
$engine = $null
$speech = $null
$dir = Join-Path $env:RUNNER_TEMP ('voice-wake-probe-' + [guid]::NewGuid().ToString('N'))
try {
    Add-Type -AssemblyName System.Speech
    $installed = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
    $recognizer = $installed | Where-Object { $_.Culture.Name -eq 'en-US' } | Select-Object -First 1
    if (-not $recognizer) { $report.result = 'UNAVAILABLE'; throw 'No installed offline en-US recognizer' }
    $report.recognizer = $recognizer.Name
    $speech = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $voice = $speech.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -eq 'en-US' } | Select-Object -First 1
    if (-not $voice) { $report.result = 'UNAVAILABLE'; throw 'No installed en-US synthetic voice' }
    $speech.SelectVoice($voice.VoiceInfo.Name)
    New-Item -ItemType Directory -Path $dir | Out-Null
    $model = Join-Path $dir 'ggml-base.bin'
    Invoke-WebRequest -Uri 'https://huggingface.co/ggerganov/whisper.cpp/resolve/fb5ed9369c26eaf08392504d8446da431e0fffb9/ggml-base.bin' -OutFile $model -TimeoutSec 180
    if ((Get-Item $model).Length -lt 100MB -or (Get-Item $model).Length -gt 160MB -or (Get-FileHash $model).Hash.ToLowerInvariant() -ne '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe') { throw 'Pinned model mismatch' }
    $env:VOICE_UAT_WHISPER_MODEL = $model
    $format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
    $cases = @(
        @{ id = 'positive-normal'; phrase = 'Hey Jarvis'; rate = 0; expected = $true },
        @{ id = 'positive-slow'; phrase = 'Hey Jarvis'; rate = -2; expected = $true },
        @{ id = 'positive-fast'; phrase = 'Hey Jarvis'; rate = 2; expected = $true },
        @{ id = 'negative-conversation'; phrase = 'What time is it today'; rate = 0; expected = $false },
        @{ id = 'negative-similar'; phrase = 'Hey service'; rate = 0; expected = $false },
        @{ id = 'negative-name-only'; phrase = 'Jarvis'; rate = 0; expected = $false },
        @{ id = 'negative-other-name'; phrase = 'Hey Marcus'; rate = 0; expected = $false }
    )
    foreach ($case in $cases) {
        $path = Join-Path $dir ($case.id + '.wav')
        $speech.Rate = $case.rate
        $speech.SetOutputToWaveFile($path, $format)
        $speech.Speak($case.phrase)
        $speech.SetOutputToNull()
        $detected = $false
        $best = 0.0
        $caseError = $false
        $timer = [Diagnostics.Stopwatch]::StartNew()
        try {
            # Each file gets a fresh recognizer and independent grammar state.
            $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($recognizer)
            $builder = New-Object System.Speech.Recognition.GrammarBuilder
            $builder.Culture = $recognizer.Culture
            $builder.Append('hey jarvis')
            $grammar = New-Object System.Speech.Recognition.Grammar($builder)
            $grammar.Name = 'wake'
            $engine.LoadGrammar($grammar)
            # Competing free speech grammar prevents treating every input as the target.
            $dictation = New-Object System.Speech.Recognition.DictationGrammar
            $dictation.Name = 'other'
            $engine.LoadGrammar($dictation)
            $engine.SetInputToWaveFile($path)
            # The fixtures contain one utterance. Do not call Recognize again
            # after the recognizer has consumed the file and detached its input.
            $result = $engine.Recognize()
            if ($null -ne $result -and $result.Grammar.Name -eq 'wake' -and $result.Text.Trim() -ieq 'hey jarvis') {
                $best = [double]$result.Confidence
                $detected = ($best -ge $report.threshold)
            }
        } catch {
            $caseError = $true
            Write-Warning ('Recognition failed for ' + $case.id + ': ' + $_.Exception.GetType().Name)
        } finally {
            $timer.Stop()
            if ($engine) { $engine.Dispose(); $engine = $null }
        }
        # Candidate confidence alone cannot activate anything. Run independent
        # Whisper verification on precisely the same synthetic WAV.
        $candidate = (-not $caseError -and $best -ge $report.candidate_threshold)
        $verified = $false
        $verificationError = $false
        $nativeCandidate = $false
        $env:VOICE_UAT_WAKE_WAV = $path
        $savedPolicy = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        $output = & cargo test --locked --manifest-path src-tauri/Cargo.toml live_whisper_verify_wake_only -- --ignored --nocapture 2>&1
        $exitCode = $LASTEXITCODE
        $ErrorActionPreference = $savedPolicy
        $markers = @($output | ForEach-Object { $_.ToString() } | Where-Object { $_ -match '^WAKE_VERIFY_(YES|NO)$' })
        $nativeMarkers = @($output | ForEach-Object { $_.ToString() } | Where-Object { $_ -match '^NATIVE_WAKE_(YES|NO)$' })
        if ($nativeMarkers.Count -eq 1) { $nativeCandidate = ($nativeMarkers[0] -eq 'NATIVE_WAKE_YES') }
        if ($exitCode -ne 0 -or $markers.Count -ne 1 -or $nativeMarkers.Count -ne 1 -or $nativeCandidate -ne $candidate) { $verificationError = $true }
        else { $verified = ($markers[0] -eq 'WAKE_VERIFY_YES') }
        $report.cases += [ordered]@{
            id = $case.id; expected = $case.expected; detected = $detected
            confidence = [Math]::Round($best, 4); elapsed_ms = $timer.ElapsedMilliseconds
            error = $caseError; strict_pass = (-not $caseError -and $detected -eq $case.expected)
            candidate = $candidate; native_candidate = $nativeCandidate; verified = $verified; verification_error = $verificationError
            pass = (-not $caseError -and -not $verificationError -and $verified -eq $case.expected)
        }
    }
    if (@($report.cases | Where-Object { -not $_.strict_pass }).Count -eq 0) { $report.strict_result = "PASS" }
    if (@($report.cases | Where-Object { -not $_.pass }).Count -ne 0) {
        throw 'Two-stage synthetic wake accuracy gate failed; do not enable this detector.'
    }
    $report.result = 'PASS'
} finally {
    Remove-Item Env:VOICE_UAT_WHISPER_MODEL,Env:VOICE_UAT_WAKE_WAV -ErrorAction SilentlyContinue
    if ($engine) { $engine.Dispose() }
    if ($speech) { $speech.Dispose() }
    if (Test-Path $dir) { Remove-Item -LiteralPath $dir -Recurse -Force }
    New-Item -ItemType Directory -Force evidence | Out-Null
    $report | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 evidence/windows-wake-detector.json
    Get-Content evidence/windows-wake-detector.json
}
