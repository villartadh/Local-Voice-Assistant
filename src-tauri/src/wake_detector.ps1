$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$recognizer = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object { $_.Culture.Name -eq 'en-US' } | Select-Object -First 1
if (-not $recognizer) { throw 'No offline en-US recognizer' }
$stream = New-Object System.IO.MemoryStream
$engine = $null
try {
    [Console]::OpenStandardInput().CopyTo($stream)
    $stream.Position = 0
    $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($recognizer)
    $builder = New-Object System.Speech.Recognition.GrammarBuilder
    $builder.Culture = $recognizer.Culture
    $builder.Append('hey jarvis')
    $grammar = New-Object System.Speech.Recognition.Grammar($builder)
    $grammar.Name = 'wake'
    $engine.LoadGrammar($grammar)
    $dictation = New-Object System.Speech.Recognition.DictationGrammar
    $dictation.Name = 'other'
    $engine.LoadGrammar($dictation)
    $engine.SetInputToWaveStream($stream)
    $result = $engine.Recognize()
    if ($null -ne $result -and $result.Grammar.Name -eq 'wake' -and $result.Text.Trim() -ieq 'hey jarvis' -and $result.Confidence -ge 0.65) {
        [Console]::WriteLine('CANDIDATE')
    } else {
        [Console]::WriteLine('REJECT')
    }
} finally {
    if ($engine) { $engine.Dispose() }
    $stream.Dispose()
}
