param([switch]$Vision,[switch]$Embeddings,[string]$ChatModel="qwen3:1.7b")
$ErrorActionPreference="Stop"
if(-not (Get-Command ollama -ErrorAction SilentlyContinue)){throw "Install Ollama from https://ollama.com/download/windows and start it first."}
ollama pull $ChatModel
if($LASTEXITCODE -ne 0){throw "Ollama chat model download failed"}
if($Embeddings){ollama pull nomic-embed-text; if($LASTEXITCODE -ne 0){throw "Embedding model download failed"}}
if($Vision){ollama pull llava; if($LASTEXITCODE -ne 0){throw "Vision model download failed"}}
$dir=Join-Path $env:LOCALAPPDATA "LocalVoiceAssistant\models"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$path=Join-Path $dir "ggml-base.bin"
if(-not (Test-Path $path)){
  $temp="$path.download"
  Invoke-WebRequest -Uri "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin" -OutFile $temp
  if((Get-Item $temp).Length -lt 100MB){throw "Whisper model download appears incomplete"}
  Move-Item $temp $path
}
Write-Host "Whisper model path: $path"
Write-Host "Chat model: $ChatModel. Set these values in the assistant Settings."
