#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

cd "${PROJECT_ROOT}"

mkdir -p "${PROJECT_ROOT}/data"

docker rm -f pm-mvp >/dev/null 2>&1 || true

echo "Building Docker image pm-mvp:latest..."
docker build -t pm-mvp:latest .

docker run --rm --user 0:0 --entrypoint chown -v "${PROJECT_ROOT}/data:/app/data" pm-mvp:latest -R 1000:1000 /app/data

ENV_ARGS=()
if [ -f "${PROJECT_ROOT}/.env" ]; then
  ENV_ARGS=(--env-file "${PROJECT_ROOT}/.env")
fi

echo "Starting container pm-mvp on http://127.0.0.1:8000 ..."
docker run -d \
  --name pm-mvp \
  --cap-drop=ALL \
  --security-opt=no-new-privileges:true \
  -p 127.0.0.1:8000:8000 \
  "${ENV_ARGS[@]}" \
  -v "${PROJECT_ROOT}/data:/app/data" \
  pm-mvp:latest

echo "Server is running at http://127.0.0.1:8000"
