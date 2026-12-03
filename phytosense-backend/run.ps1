$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$python = Join-Path $PSScriptRoot '.venv/Scripts/python.exe'
if (-not (Test-Path $python)) {
    py -3.11 -m venv --system-site-packages .venv
    if ($LASTEXITCODE -ne 0) {
        throw 'Python 3.11 is required. Install Python 3.11 and enable the Windows py launcher, then run this script again.'
    }
}

$version = & $python -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')"
if ($version.Trim() -ne '3.11') {
    throw "The .venv environment uses Python $version. Remove .venv and rerun this script to recreate it with Python 3.11."
}

& $python -c "import fastapi, uvicorn, keras, tensorflow, httpx, PIL" 2>$null
if ($LASTEXITCODE -ne 0) {
    & $python -m pip install -r requirements.txt
    if ($LASTEXITCODE -ne 0) { throw 'Could not install backend requirements.' }
}

& $python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
