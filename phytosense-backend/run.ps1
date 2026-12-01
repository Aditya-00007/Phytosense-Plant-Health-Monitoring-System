$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$python = Join-Path $PSScriptRoot '.venv311/Scripts/python.exe'
if (-not (Test-Path $python)) {
    py -3.11 -m venv .venv311
    if ($LASTEXITCODE -ne 0) {
        throw 'Python 3.11 is required. Install Python 3.11 and enable the Windows py launcher, then run this script again.'
    }
}

$version = & $python -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')"
if ($version.Trim() -ne '3.11') {
    throw "The .venv311 environment uses Python $version. Remove that environment and rerun this script to recreate it with Python 3.11."
}

& $python -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Could not install backend requirements.' }

& $python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
