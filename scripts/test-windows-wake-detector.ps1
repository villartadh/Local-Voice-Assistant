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
    threshold = 0.80; cases = @(); recognizer = 'UNAVAILABLE'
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
        $speech.SetOutputToWaveFile($path)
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
        $report.cases += [ordered]@{
            id = $case.id; expected = $case.expected; detected = $detected
            confidence = [Math]::Round($best, 4); elapsed_ms = $timer.ElapsedMilliseconds
            error = $caseError; pass = (-not $caseError -and $detected -eq $case.expected)
        }
    }
    if (@($report.cases | Where-Object { -not $_.pass }).Count -ne 0) {
        throw 'Synthetic wake accuracy gate failed; do not enable this detector.'
    }
    $report.result = 'PASS'
} finally {
    if ($engine) { $engine.Dispose() }
    if ($speech) { $speech.Dispose() }
    if (Test-Path $dir) { Remove-Item -LiteralPath $dir -Recurse -Force }
    New-Item -ItemType Directory -Force evidence | Out-Null
    $report | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 evidence/windows-wake-detector.json
    Get-Content evidence/windows-wake-detector.json
}
