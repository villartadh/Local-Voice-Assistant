# Explicit, user-driven Windows model provisioning. No elevation or machine settings changes.
[CmdletBinding()]
param(
    [ValidateSet('qwen3:1.7b','qwen3:4b')][string]$ChatModel = 'qwen3:1.7b',
    [switch]$Embeddings,
    [switch]$Vision,
    [switch]$CheckOnly,
    [switch]$DownloadWhisperOnly
)
$ErrorActionPreference = 'Stop'
if (-not $env:LOCALAPPDATA) { throw 'Windows LOCALAPPDATA is unavailable.' }
$dir = Join-Path $env:LOCALAPPDATA 'LocalVoiceAssistant\models'
$path = Join-Path $dir 'ggml-base.bin'
# Upstream pinned multilingual model and SHA-256:
# https://huggingface.co/ggerganov/whisper.cpp/blob/fb5ed9369c26eaf08392504d8446da431e0fffb9/ggml-base.bin
$uri = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/fb5ed9369c26eaf08392504d8446da431e0fffb9/ggml-base.bin'
$sha = '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe'
$ollama = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
if (-not (Test-Path -LiteralPath $ollama -PathType Leaf)) {
    $command = Get-Command ollama.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    $ollama = if ($command) { $command.Source } else { $null }
}
function Test-WhisperModel([string]$File) {
    if (-not (Test-Path -LiteralPath $File -PathType Leaf)) { return $false }
    $size = (Get-Item -LiteralPath $File).Length
    if ($size -lt 100MB -or $size -gt 160MB) { return $false }
    return (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash.ToLowerInvariant() -eq $sha
}
$valid = Test-WhisperModel $path
if ($CheckOnly) {
    [pscustomobject]@{
        whisper_path = $path
        whisper_checksum_valid = $valid
        ollama_executable_found = [bool]$ollama
        downloads_performed = $false
    } | ConvertTo-Json -Compress
    return
}
Write-Host 'Local Voice Assistant - Windows model setup'
Write-Host 'This console may download models from Hugging Face/Ollama only with your approval.'
Write-Host 'No microphone, chat, clipboard or document data is sent. No installation, elevation, or machine policy changes.'
Write-Host "Managed Whisper location: $path"
if ($valid) {
    Write-Host 'Whisper Base multilingual is present and SHA-256 verified.'
} elseif (Test-Path -LiteralPath $path) {
    if ($DownloadWhisperOnly) { throw 'Existing Whisper file failed verification; it will not be overwritten.' }
    Write-Warning 'An existing file does not match the pinned model. It will not be overwritten. Choose your own valid file in Settings, or manually move this file before retrying.'
} elseif ($DownloadWhisperOnly -or ((Read-Host 'Download Whisper Base multilingual (~148 MB)? [y/N]') -eq 'y')) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $temp = Join-Path $dir ('.download-' + [guid]::NewGuid().ToString('N'))
    try {
        # Bound the response size, including if Content-Length is absent.
        Add-Type -AssemblyName System.Net.Http
        $handler = [System.Net.Http.HttpClientHandler]::new()
        $client = [System.Net.Http.HttpClient]::new($handler)
        $client.Timeout = [TimeSpan]::FromMinutes(15)
        $response = $null; $inputStream = $null; $outputStream = $null
        try {
            $response = $client.GetAsync($uri, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult()
            $response.EnsureSuccessStatusCode() | Out-Null
            if ($response.Content.Headers.ContentLength -gt 160MB) { throw 'Unexpected download size.' }
            $inputStream = $response.Content.ReadAsStreamAsync().GetAwaiter().GetResult()
            $outputStream = [System.IO.File]::Open($temp, [System.IO.FileMode]::CreateNew)
            $buffer = New-Object byte[] 65536
            $total = 0
            $deadline = [DateTime]::UtcNow.AddMinutes(15)
            do {
                $remaining = $deadline - [DateTime]::UtcNow
                if ($remaining.TotalMilliseconds -le 0) { throw 'Whisper download timed out.' }
                $read = $inputStream.ReadAsync($buffer, 0, $buffer.Length)
                if (-not $read.Wait($remaining)) { throw 'Whisper download timed out.' }
                $count = $read.GetAwaiter().GetResult()
                $total += $count
                if ($total -gt 160MB) { throw 'Unexpected download size.' }
                if ($count -gt 0) { $outputStream.Write($buffer,0,$count) }
            } while ($count -gt 0)
        } finally {
            if ($outputStream) { $outputStream.Dispose() }
            if ($inputStream) { $inputStream.Dispose() }
            if ($response) { $response.Dispose() }
            $client.Dispose()
        }
        if (-not (Test-WhisperModel $temp)) { throw 'Whisper SHA-256 or size verification failed.' }
        # File.Move refuses to overwrite even if another process created the destination.
        [System.IO.File]::Move($temp,$path)
        Write-Host 'Whisper downloaded and SHA-256 verified.'
    } finally {
        if (Test-Path -LiteralPath $temp -PathType Leaf) { Remove-Item -LiteralPath $temp -Force }
    }
} else { Write-Host 'Whisper download skipped.' }
if ($DownloadWhisperOnly) { return }
if (-not $ollama) {
    Write-Host 'Ollama is not installed in its standard location or on PATH.'
    Write-Host 'Install it from https://ollama.com/download/windows; disable cloud features and restart.'
} else {
    Write-Host 'Ollama model pulls use the standard local API at 127.0.0.1:11434.'
    Write-Host 'Disable Ollama cloud features yourself and restart Ollama before continuing.'
    if ((Read-Host 'Is the local, cloud-disabled Ollama service running? [y/N]') -eq 'y') {
        # Restrict the CLI to the standard local service for this subprocess only.
        $previousHost = $env:OLLAMA_HOST
        $env:OLLAMA_HOST = 'http://127.0.0.1:11434'
        try {
            $installed = @(& $ollama list)
            if ($LASTEXITCODE -ne 0) { throw 'Cannot reach the local Ollama service; start it and retry.' }
            $names = @($installed | Select-Object -Skip 1 | ForEach-Object { ($_ -split '\s+')[0] })
            $models = @($ChatModel)
            if ($Embeddings -or (Read-Host 'Include nomic-embed-text for local knowledge search? [y/N]') -eq 'y') { $models += 'nomic-embed-text' }
            if ($Vision -or (Read-Host 'Include llava for optional screen analysis (several GB)? [y/N]') -eq 'y') { $models += 'llava' }
            foreach ($model in $models) {
                if ($names -contains $model -or $names -contains "${model}:latest") {
                    Write-Host "$model already installed; skipping."
                } elseif ((Read-Host "Download $model from the Ollama model registry? [y/N]") -eq 'y') {
                    & $ollama pull $model
                    if ($LASTEXITCODE -ne 0) { throw "Ollama model download failed: $model" }
                } else { Write-Host "$model skipped." }
            }
        } finally { $env:OLLAMA_HOST = $previousHost }
    }
}
Write-Host 'Return to Settings > Setup > Scan local models, choose the detected files/models, then Save and check services.'
Write-Host 'Chatterbox is optional and must be installed and started separately. Text-only mode is available.'
