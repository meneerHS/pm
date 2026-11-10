# Server Scripts

Cross-platform scripts to build, start, and stop the `pm-mvp` Docker container on port `8000`.

## Scripts
- **Windows PowerShell**: `scripts/start.ps1` and `scripts/stop.ps1`
- **Windows CMD**: `scripts/start.bat` and `scripts/stop.bat`
- **macOS / Linux**: `scripts/start.sh` and `scripts/stop.sh`

## Behavior
- `start.*`: Ensures `./data` exists on the host, removes any existing `pm-mvp` container, builds `pm-mvp:latest` from the root `Dockerfile`, and runs the container in detached mode on `http://localhost:8000` with `--env-file .env` and `-v ./data:/app/data`.
- `stop.*`: Stops and removes the `pm-mvp` container.
