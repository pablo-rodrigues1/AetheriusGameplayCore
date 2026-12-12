# Rebuild the server simulation with Zig 0.13.0. Never replace the approved file in place.
param([string]$Zig = 'zig')
$ErrorActionPreference = 'Stop'
$version = & $Zig version
if ($LASTEXITCODE -or $version -ne '0.13.0') { throw 'Zig 0.13.0 required' }
$target = Join-Path $PSScriptRoot '../../dist/rebuilt/sim.wasm'
New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
$inc = Join-Path $PSScriptRoot 'include'
$src = Get-ChildItem (Join-Path $PSScriptRoot 'src') -Filter '*.cpp' -Recurse |
    Where-Object { $_.Directory.Name -ne 'tests' } | Select-Object -ExpandProperty FullName
& $Zig c++ -target wasm32-freestanding -O2 -std=c++17 -nostdlib -fno-exceptions -fno-rtti -DSIM_FREESTANDING "-I$inc" @src '-Wl,--no-entry' '-Wl,--strip-all' -o $target
if ($LASTEXITCODE) { throw 'WASM build failed' }
$expected = (Get-Content (Join-Path $PSScriptRoot '../wasm/sim.wasm.sha256') -Raw).Split(' ')[0]
$actual = (Get-FileHash -Algorithm SHA256 $target).Hash
if ($actual -ne $expected) { throw "Review changes before updating the manifest. SHA-256 $actual" }
Write-Output $actual
