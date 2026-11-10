@echo off
echo Stopping container pm-mvp...
docker rm -f pm-mvp >nul 2>&1
echo Container pm-mvp stopped.
