#!/bin/bash
set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

pass() { echo -e "${GREEN}✓${NC} $1"; }
fail() { echo -e "${RED}✗${NC} $1"; exit 1; }
skip() { echo -e "${YELLOW}⊘${NC} $1 (skipped)"; }

echo "=== Paradius v3 Smoke Test ==="
echo ""

# 1. Prerequisites
echo "Checking prerequisites..."

command -v curl >/dev/null || fail "curl not installed"
pass "curl installed"

# 2. MuninnDB
echo ""
echo "Checking MuninnDB..."

if curl -s localhost:8475/api/health | grep -q "ok"; then
    pass "MuninnDB running"
else
    skip "MuninnDB not running (some tests will fail)"
fi

# 3. Daemon
echo ""
echo "Checking Daemon..."

if curl -s localhost:8480/health | grep -q "ok"; then
    pass "Daemon running"
else
    fail "Daemon not running on port 8480"
fi

# 4. API Tests
echo ""
echo "Testing API..."

# Status
STATUS=$(curl -s localhost:8480/status)
echo "$STATUS" | grep -q "version" || fail "Status endpoint broken"
pass "GET /status"

# Create session
RESPONSE=$(curl -s -X POST localhost:8480/sessions \
    -H "Content-Type: application/json" \
    -d '{"workspace":"/tmp/smoke-test","goal":"Smoke test session"}')
SESSION_ID=$(echo "$RESPONSE" | tr -d '\n' | grep -o '"id"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | cut -d'"' -f4)

[ -n "$SESSION_ID" ] && [ "$SESSION_ID" != "null" ] || fail "Could not create session"
pass "POST /sessions (id: ${SESSION_ID:0:8}...)"

# Get session
curl -s "localhost:8480/sessions/$SESSION_ID" | grep -q "RUNNING" || fail "Session not running"
pass "GET /sessions/{id}"

# List sessions
curl -s localhost:8480/sessions | grep -q "$SESSION_ID" || fail "Session not in list"
pass "GET /sessions"

# Pause
curl -s -X POST "localhost:8480/sessions/$SESSION_ID/pause" | grep -q "ok" || fail "Could not pause"
pass "POST /sessions/{id}/pause"

# Resume
curl -s -X POST "localhost:8480/sessions/$SESSION_ID/resume" \
    -H "Content-Type: application/json" \
    -d '{"correction":null}' | grep -q "ok" || fail "Could not resume"
pass "POST /sessions/{id}/resume"

# Knowledge remember
ENGRAM_RESPONSE=$(curl -s -X POST localhost:8480/knowledge/remember \
    -H "Content-Type: application/json" \
    -d '{"concept":"Smoke test","content":"Testing knowledge system","tags":["smoke","test"],"vault":"default"}')
ENGRAM_ID=$(echo "$ENGRAM_RESPONSE" | tr -d '\n' | grep -o '"id"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | cut -d'"' -f4)
[ -n "$ENGRAM_ID" ] || fail "Could not create engram"
pass "POST /knowledge/remember"

# Knowledge activate
curl -s -X POST localhost:8480/knowledge/activate \
    -H "Content-Type: application/json" \
    -d '{"context":["smoke test"],"vault":"default","limit":5}' | grep -q "concept" || fail "Activate returned empty"
pass "POST /knowledge/activate"

# Feedback
curl -s -X POST "localhost:8480/sessions/$SESSION_ID/feedback" \
    -H "Content-Type: application/json" \
    -d '{"rating":1,"note":"Smoke test passed"}' | grep -q "ok" || fail "Could not record feedback"
pass "POST /sessions/{id}/feedback"

# Trace
curl -s "localhost:8480/trace/session/$SESSION_ID" | grep -q "\[" || fail "Trace not array"
pass "GET /trace/session/{id}"

# Abort
curl -s -X POST "localhost:8480/sessions/$SESSION_ID/abort" | grep -q "ok" || fail "Could not abort"
pass "POST /sessions/{id}/abort"

# Summary
echo ""
echo "=== Smoke Test Complete ==="
echo ""
