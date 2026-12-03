# Jarvis portable runtime provisioning. Fixed upstream, pinned release and digest.
# The caller chooses the app-managed root; no elevation or user PATH changes.
param([Parameter(Mandatory=$true)][string]$Root)
$ErrorActionPreference='Stop'
$version='0.40.18'
$digest='ca97292ac1e9acc77fcf473bb2741fa6acd12e3798f261b419680068b7cc4c16'
# Exit contract: 20 storage/access; 21 download; 22 integrity; 23 unpack/publish;
# 24 existing incomplete installation. Never pass paths or raw tool output to UI.
$target=Join-Path $Root "ollama-$version"
$stage=$null
$failure=20
try {
    if (Test-Path -LiteralPath $target) {
        $failure=24
        $marker=Join-Path $target 'jarvis-runtime.sha256'
        if ((Test-Path -LiteralPath $marker -PathType Leaf) -and (Test-Path -LiteralPath (Join-Path $target 'ollama.exe') -PathType Leaf) -and ((Get-Content -LiteralPath $marker -Raw).Trim() -eq $digest)) { exit 0 }
        throw 'Existing runtime is incomplete.'
    }
    New-Item -ItemType Directory -Force -Path $Root | Out-Null
    $stage=Join-Path $Root ('.install-'+[Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $stage | Out-Null
    $archive=Join-Path $stage 'ollama.zip'
    $failure=21
    $curl=Join-Path $env:SystemRoot 'System32\curl.exe'
    & $curl --fail --location --silent --show-error --proto '=https' --proto-redir '=https' --max-redirs 5 --max-filesize 4294967296 --connect-timeout 15 --max-time 1800 'https://github.com/ollama/ollama/releases/download/v0.40.18/ollama-windows-amd64.zip' -o $archive
    if ($LASTEXITCODE -eq 23) {
        $failure=20
        throw 'Cannot write runtime archive.'
    }
    if ($LASTEXITCODE -ne 0) { throw 'Could not download pinned runtime.' }
    $failure=22
    if ((Get-FileHash -LiteralPath $archive).Hash.ToLowerInvariant() -ne $digest) { throw 'Runtime digest mismatch.' }
    $failure=23
    $bin=Join-Path $stage 'bin'
    Expand-Archive -LiteralPath $archive -DestinationPath $bin
    if (!(Test-Path -LiteralPath (Join-Path $bin 'ollama.exe') -PathType Leaf)) { throw 'Runtime archive incomplete.' }
    Set-Content -LiteralPath (Join-Path $bin 'jarvis-runtime.sha256') -Value $digest -Encoding ascii
    [System.IO.Directory]::Move($bin,$target)
} catch {
    exit $failure
} finally {
    if ($stage -and (Test-Path -LiteralPath $stage)) { Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue }
}
exit 0
