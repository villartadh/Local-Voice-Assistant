# Install a private x64 CPython 3.11 runtime using the official Windows install manager.
param([Parameter(Mandatory=$true)][string]$Root)
$ErrorActionPreference='Stop'
$target=Join-Path $Root 'python-3.11'
$python=Join-Path $target 'python.exe'
$marker=Join-Path $target 'jarvis-python.version'
function Test-Interpreter {
    if (!(Test-Path -LiteralPath $python -PathType Leaf)) { return $false }
    & $python -I -c "import sys, venv, ssl, ensurepip; assert sys.version_info[:2] == (3,11) and sys.maxsize > 2**32"
    return ($LASTEXITCODE -eq 0)
}
if ((Test-Path -LiteralPath $marker -PathType Leaf) -and ((Get-Content -LiteralPath $marker -Raw).Trim() -eq 'python-3.11-x64-v1')) {
    if (!(Test-Interpreter)) { throw 'Existing managed Python failed verification; existing files retained.' }
    return
}
$aliases=Join-Path $env:LOCALAPPDATA 'Microsoft/WindowsApps'
function Find-Manager {
    foreach ($family in @('PythonSoftwareFoundation.PythonManager_3847v3x7pw1km','PythonSoftwareFoundation.PythonManager_qbz5n2kfra8p0')) {
        $candidate=Join-Path (Join-Path $aliases $family) 'pymanager.exe'
        if (Test-Path -LiteralPath $candidate) { return $candidate }
    }
}
$manager=Find-Manager
if (!$manager) {
    # Windows validates the signed package from the official Python distribution.
    Add-AppxPackage -AppInstallerFile 'https://www.python.org/ftp/python/pymanager/pymanager.appinstaller'
    $manager=Find-Manager
}
if (!$manager) { throw 'Official Python Install Manager alias unavailable.' }
New-Item -ItemType Directory -Path $Root -Force | Out-Null
if (Test-Path -LiteralPath $target) {
    $item=Get-Item -LiteralPath $target -Force
    if (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unsafe existing Python directory; will not move.' }
    Rename-Item -LiteralPath $target -NewName ('python-incomplete-'+[guid]::NewGuid().ToString('N'))
}
& $manager install --yes --source=https://www.python.org/ftp/python/index-windows.json "--target=$target" 'PythonCore/3.11-64'
if ($LASTEXITCODE -ne 0) { throw 'Python runtime download failed' }
if (!(Test-Interpreter)) { throw 'Private Python runtime verification failed' }
Set-Content -LiteralPath $marker -Value 'python-3.11-x64-v1' -Encoding ascii
