@echo off
setlocal

pushd "%~dp0.."

if not exist "data" mkdir "data"

docker rm -f pm-mvp >nul 2>&1

echo Building Docker image pm-mvp:latest...
docker build -t pm-mvp:latest .
if errorlevel 1 (
    popd
    exit /b 1
)

set ENV_FLAG=
if exist ".env" set ENV_FLAG=--env-file .env

echo Starting container pm-mvp on http://localhost:8000 ...
docker run -d --name pm-mvp -p 8000:8000 %ENV_FLAG% -v "%CD%\data:/app/data" pm-mvp:latest
if errorlevel 1 (
    popd
    exit /b 1
)

echo Server is running at http://localhost:8000
popd
endlocal
