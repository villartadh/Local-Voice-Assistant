# Prepare the native Windows Whisper build without changing system settings.
# Invoke in the same PowerShell session before running Cargo or the Tauri CLI.
$ErrorActionPreference = 'Stop'

if ($env:OS -ne 'Windows_NT') {
    throw 'This preflight is for Windows builds only.'
}
if (Test-Path Env:WHISPER_DONT_GENERATE_BINDINGS) {
    throw 'Remove WHISPER_DONT_GENERATE_BINDINGS before building on Windows: the bundled Whisper bindings are not compatible with the MSVC ABI.'
}

$candidates = @()
if ($env:LIBCLANG_PATH) {
    if (Test-Path -LiteralPath $env:LIBCLANG_PATH -PathType Leaf) {
        $candidates += Split-Path -Parent $env:LIBCLANG_PATH
    } else {
        $candidates += $env:LIBCLANG_PATH
    }
}
if ($env:LLVM_PATH) {
    $candidates += Join-Path $env:LLVM_PATH 'bin'
}
if ($env:ProgramFiles) {
    $candidates += Join-Path $env:ProgramFiles 'LLVM\bin'
}
$candidates += @(Get-Command clang.exe -CommandType Application -All -ErrorAction SilentlyContinue |
    ForEach-Object { Split-Path -Parent $_.Source })

$llvm = $candidates | Select-Object -Unique | Where-Object {
    (Test-Path -LiteralPath (Join-Path $_ 'libclang.dll') -PathType Leaf) -and
    (Test-Path -LiteralPath (Join-Path $_ 'clang.exe') -PathType Leaf)
} | Select-Object -First 1
if (-not $llvm) {
    throw 'LLVM Clang and libclang.dll were not found. Install 64-bit LLVM with the Windows SDK and MSVC C++ Build Tools, or set LIBCLANG_PATH to the LLVM bin directory.'
}
$llvm = (Resolve-Path -LiteralPath $llvm).Path
$clang = Join-Path $llvm 'clang.exe'

# Detect unavailable Windows SDK/MSVC headers before the costly Cargo build.
$probe = [System.IO.Path]::GetTempFileName()
try {
    @'
#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
int main(void) { return 0; }
'@ | Set-Content -LiteralPath $probe -Encoding Ascii
    & $clang '--target=x86_64-pc-windows-msvc' '-x' 'c' '-fsyntax-only' $probe
    if ($LASTEXITCODE -ne 0) {
        throw 'Clang could not parse Windows SDK/MSVC headers. Use an x64 Visual Studio Developer PowerShell with the C++ workload and Windows SDK installed.'
    }
} finally {
    Remove-Item -LiteralPath $probe -ErrorAction SilentlyContinue
}

$env:LIBCLANG_PATH = $llvm
if ($env:GITHUB_ENV) {
    # GitHub expects UTF-8, including when invoked by Windows PowerShell 5.1.
    [System.IO.File]::AppendAllText($env:GITHUB_ENV, "LIBCLANG_PATH=$llvm" + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false))
}
Write-Host "Windows Clang header preflight passed; LIBCLANG_PATH=$llvm"
