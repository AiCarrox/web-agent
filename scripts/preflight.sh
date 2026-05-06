#!/usr/bin/env bash
# preflight.sh — host-side checks before `docker compose up`
set -euo pipefail

fail=0
ok()   { printf '\033[32m[ok]\033[0m   %s\n' "$*"; }
err()  { printf '\033[31m[err]\033[0m  %s\n' "$*" >&2; fail=1; }
warn() { printf '\033[33m[warn]\033[0m %s\n' "$*"; }

if command -v docker >/dev/null 2>&1; then
  ok "docker: $(docker --version)"
else
  err "docker not installed; install via https://docs.docker.com/engine/install/"
fi

if docker info >/dev/null 2>&1; then
  ok "docker daemon reachable"
else
  err "docker daemon unreachable; start dockerd or check current user permission"
fi

if docker compose version >/dev/null 2>&1; then
  ok "docker compose: $(docker compose version --short 2>/dev/null || echo 'unknown')"
else
  err "docker compose plugin missing; install docker-compose-plugin"
fi

if [ "$(id -u)" -eq 0 ]; then
  ok "running as root"
else
  warn "not running as root; ensure your user is in the docker group"
fi

warn "outbound port 25 (SMTP) is blocked by many cloud providers; if email features are required, verify with your provider"

if [ -d /opt/web-agent ]; then
  ok "/opt/web-agent exists"
else
  warn "/opt/web-agent does not exist yet; will be created on first deploy"
fi

if [ "$fail" -eq 0 ]; then
  ok "preflight passed"
  exit 0
else
  err "preflight failed; resolve the issues above and retry"
  exit 1
fi
