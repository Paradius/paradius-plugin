#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

echo "Starting Paradius daemon..."

# Check if MuninnDB is running
if ! curl -s localhost:8475/api/health | grep -q "ok"; then
    echo "Starting MuninnDB..."
    docker run -d --rm --name muninndb --network host \
        -e MUNINN_LISTEN_ADDR=0.0.0.0:8475 \
        -v muninn-data:/data \
        ghcr.io/lexlapax/muninndb:latest 2>/dev/null || true
    sleep 3
fi

# Stop existing daemon if running
docker stop paradius-daemon 2>/dev/null || true
docker rm paradius-daemon 2>/dev/null || true

# Start daemon
docker run -d --rm \
    -v "$PROJECT_DIR":/app \
    -v "$HOME/.paradius:/root/.paradius" \
    -w /app \
    --network host \
    --name paradius-daemon \
    gradle:8.10-jdk17 \
    gradle run --args="daemon" --no-daemon

echo "Daemon starting (may take ~45s for first compile)..."
echo "Check status: curl localhost:8480/health"
