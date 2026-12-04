param(
    [string] $Output
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
if (!$Output) { $Output = Join-Path $repo 'build\native\app-factory-sandbox.exe' }
$source = Join-Path $PSScriptRoot 'windows\app-factory-sandbox.cs'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (!(Test-Path -LiteralPath $compiler)) { throw 'The Windows .NET Framework 4 compiler is required.' }
New-Item -ItemType Directory -Force (Split-Path -Parent $Output) | Out-Null
& $compiler /nologo /optimize+ /warnaserror+ /target:exe /platform:x64 "/out:$Output" $source
if ($LASTEXITCODE -ne 0) { throw "App Factory sandbox compilation failed ($LASTEXITCODE)." }
