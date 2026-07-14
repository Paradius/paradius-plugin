#!/bin/bash
echo "Stopping Paradius daemon..."
docker stop paradius-daemon 2>/dev/null && echo "Daemon stopped" || echo "Daemon not running"
