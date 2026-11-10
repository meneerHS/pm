$ErrorActionPreference = "SilentlyContinue"

Write-Host "Stopping container pm-mvp..."
docker rm -f pm-mvp | Out-Null
Write-Host "Container pm-mvp stopped."
