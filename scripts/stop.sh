#!/usr/bin/env bash
set -euo pipefail

echo "Stopping container pm-mvp..."
docker rm -f pm-mvp >/dev/null 2>&1 || true
echo "Container pm-mvp stopped."
