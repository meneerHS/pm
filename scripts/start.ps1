$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $PSScriptRoot
Push-Location $ProjectRoot

try {
    $DataDir = Join-Path $ProjectRoot "data"
    if (-not (Test-Path $DataDir)) {
        New-Item -ItemType Directory -Path $DataDir | Out-Null
    }

    $prevErrorAction = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    docker rm -f pm-mvp *> $null
    $ErrorActionPreference = $prevErrorAction

    Write-Host "Building Docker image pm-mvp:latest..."
    docker build -t pm-mvp:latest .
    if ($LASTEXITCODE -ne 0) {
        throw "Docker build failed."
    }

    $EnvArgs = @()
    if (Test-Path (Join-Path $ProjectRoot ".env")) {
        $EnvArgs = @("--env-file", ".env")
    }

    Write-Host "Starting container pm-mvp on http://localhost:8000 ..."
    docker run -d `
        --name pm-mvp `
        -p 8000:8000 `
        @EnvArgs `
        -v "${DataDir}:/app/data" `
        pm-mvp:latest

    if ($LASTEXITCODE -ne 0) {
        throw "Docker run failed."
    }

    Write-Host "Server is running at http://localhost:8000"
}
finally {
    Pop-Location
}
