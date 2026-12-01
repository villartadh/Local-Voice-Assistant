# Isolated CPU speech environment. Requires an existing Python 3.11 installation.
param([Parameter(Mandatory=$true)][string]$Root,
      [Parameter(Mandatory=$true)][string]$Python)
$ErrorActionPreference='Stop'
$target=Join-Path $Root 'chatterbox-0.1.7'
$marker=Join-Path $target 'jarvis-runtime.version'
$exe=Join-Path $target 'Scripts/python.exe'
if (Test-Path -LiteralPath $target) {
    if ((Test-Path -LiteralPath $marker -PathType Leaf) -and (Test-Path -LiteralPath $exe -PathType Leaf) -and ((Get-Content -LiteralPath $marker -Raw).Trim() -eq '0.1.7-cpu-v1')) { return }
    throw 'Existing speech environment is incomplete; will not overwrite.'
}
& $Python -I -c "import sys; assert sys.version_info[:2] == (3, 11) and sys.maxsize > 2**32"
if ($LASTEXITCODE -ne 0) { throw 'Python 3.11 required' }
New-Item -ItemType Directory -Force -Path $Root | Out-Null
New-Item -ItemType Directory -Path $target | Out-Null
try {
    # Venvs are not portable: create at the final destination, mark only on success.
    & $Python -I -m venv $target
    if ($LASTEXITCODE -ne 0) { throw 'Speech environment creation failed' }
    & $exe -I -m pip --isolated install --disable-pip-version-check torch==2.6.0 torchaudio==2.6.0 --index-url https://download.pytorch.org/whl/cpu
    if ($LASTEXITCODE -ne 0) { throw 'CPU torch installation failed' }
    & $exe -I -m pip --isolated install --disable-pip-version-check --index-url https://pypi.org/simple chatterbox-tts==0.1.7 fastapi==0.116.1 uvicorn==0.35.0
    if ($LASTEXITCODE -ne 0) { throw 'Speech dependencies installation failed' }
    & $exe -I -c "import chatterbox.tts, fastapi, uvicorn, torchaudio"
    if ($LASTEXITCODE -ne 0) { throw 'Speech dependency import failed' }
    Set-Content -LiteralPath $marker -Value '0.1.7-cpu-v1' -Encoding ascii
} catch {
    # Preserve partial environment for diagnosis rather than deleting user data.
    throw
}
