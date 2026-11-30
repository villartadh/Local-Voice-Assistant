param([scriptblock]$AfterReady, [switch]$Knowledge)
# Disposable hosted Windows runner; external downloads only during provisioning.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:OS -ne 'Windows_NT') { throw 'Hosted Windows required' }
$report = [ordered]@{ schema=1; source_revision=(git rev-parse HEAD).Trim(); run_id=$env:GITHUB_RUN_ID; server_version='0.40.18'; server_sha256='ca97292ac1e9acc77fcf473bb2741fa6acd12e3798f261b419680068b7cc4c16'; model='qwen3:1.7b'; model_manifest_sha256='8f68893c685c3ddff2aa3fffce2aa60a30bb2da65ca488b61fff134a4d1730e7'; result='FAIL'; physical_gpu='NOT_TESTED' }
$dir = Join-Path $env:RUNNER_TEMP ('voice-ollama-' + [guid]::NewGuid().ToString('N'))
$server = $null
try {
    New-Item -ItemType Directory -Path $dir | Out-Null
    $zip = Join-Path $dir 'ollama.zip'
    curl.exe --fail --location --silent --show-error --retry 2 --max-time 600 'https://github.com/ollama/ollama/releases/download/v0.40.18/ollama-windows-amd64.zip' -o $zip
    if ($LASTEXITCODE -ne 0 -or (Get-FileHash $zip).Hash.ToLowerInvariant() -ne $report.server_sha256) { throw 'Ollama download or checksum failed' }
    $bin = Join-Path $dir 'bin'
    Expand-Archive -LiteralPath $zip -DestinationPath $bin
    Remove-Item -LiteralPath $zip
    $exe = Join-Path $bin 'ollama.exe'
    if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Missing Ollama executable' }
    $env:OLLAMA_HOST = '127.0.0.1:11435'
    $env:OLLAMA_MODELS = Join-Path $dir 'models'
    $env:OLLAMA_NO_CLOUD = '1'
    $env:VOICE_UAT_OLLAMA_URL = 'http://127.0.0.1:11435'
    $server = Start-Process -FilePath $exe -ArgumentList 'serve' -PassThru -RedirectStandardOutput (Join-Path $dir 'server.out') -RedirectStandardError (Join-Path $dir 'server.err')
    $ready = $false
    for ($i=0; $i -lt 60; $i++) {
        if ($server.HasExited) { throw 'Local server exited before readiness' }
        try {
            $version = Invoke-RestMethod -Uri "$env:VOICE_UAT_OLLAMA_URL/api/version" -TimeoutSec 2
            if ($version.version -eq $report.server_version) { $ready=$true; break }
        } catch {}
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { throw 'Local Ollama version/readiness mismatch' }
    & $exe pull $report.model
    if ($LASTEXITCODE -ne 0) { throw 'Model pull failed' }
    $models = Invoke-RestMethod -Uri "$env:VOICE_UAT_OLLAMA_URL/api/tags" -TimeoutSec 10
    $matching = @($models.models | Where-Object { $_.name -eq $report.model -and $_.digest -eq $report.model_manifest_sha256 })
    if ($matching.Count -ne 1) { throw 'Pinned local model manifest mismatch' }
    if ($AfterReady) {
        $report.mode = "pipeline_service"
        & $AfterReady
    } else {
        $report.mode = "standalone"
        cargo test --locked --manifest-path core/Cargo.toml --test live_ollama -- --ignored --nocapture
        if ($LASTEXITCODE -ne 0) { throw 'Live model inference failed' }
    }
    if ($Knowledge) {
        $report.knowledge = [ordered]@{ model='nomic-embed-text:latest'; manifest_sha256='0a109f422b47e3a30ba2b10eca18548e944e8a23073ee3f3e947efcf3c45e59f'; result='FAIL' }
        & $exe pull $report.knowledge.model
        if ($LASTEXITCODE -ne 0) { throw 'Embedding model pull failed' }
        $models = Invoke-RestMethod -Uri "$env:VOICE_UAT_OLLAMA_URL/api/tags" -TimeoutSec 10
        $matching = @($models.models | Where-Object { $_.name -eq $report.knowledge.model -and $_.digest -eq $report.knowledge.manifest_sha256 })
        if ($matching.Count -ne 1) { throw 'Pinned embedding model manifest mismatch' }
        $env:VOICE_UAT_RAG_DB = Join-Path $dir 'knowledge.sqlite'
        cargo test --locked --manifest-path core/Cargo.toml --test live_rag -- --ignored --nocapture
        if ($LASTEXITCODE -ne 0) { throw 'Live knowledge acceptance failed' }
        $report.knowledge.result = 'PASS'
    }
    $report.result='PASS'
} finally {
    if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue; $server.WaitForExit(10000) | Out-Null }
    if (Test-Path $dir) { Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue }
    New-Item -ItemType Directory -Force evidence | Out-Null
    $report | ConvertTo-Json | Set-Content -Encoding utf8 evidence/windows-live-ollama.json
    Get-Content evidence/windows-live-ollama.json
}
