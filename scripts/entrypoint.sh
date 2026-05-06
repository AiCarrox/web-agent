#!/usr/bin/env bash
# entrypoint.sh — container-side sanity check + runtime auto-restore
set -euo pipefail

DATA_DIR=/app/data
CONFIG_DIR=/app/config
LOG_DIR=/app/logs
RUNTIME_FILE="$DATA_DIR/runtime-installed.json"
SECRET_FILE="$DATA_DIR/secret.key"
DB_FILE="$DATA_DIR/web-agent.db"

mkdir -p "$DATA_DIR" "$CONFIG_DIR" "$LOG_DIR"

if ! command -v node >/dev/null 2>&1; then
  echo "[entrypoint] FATAL: node not found in container" >&2
  exit 1
fi
echo "[entrypoint] node: $(node -v)"

if [ -n "${WEB_AGENT_SECRET_KEY:-}" ]; then
  echo "[entrypoint] master_key: from env (WEB_AGENT_SECRET_KEY)"
elif [ -s "$SECRET_FILE" ]; then
  echo "[entrypoint] master_key: from $SECRET_FILE"
else
  echo "[entrypoint] master_key: generating $SECRET_FILE"
  node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("base64"))' > "$SECRET_FILE"
  chmod 0600 "$SECRET_FILE"
fi

if [ ! -f "$DB_FILE" ]; then
  echo "[entrypoint] sqlite: creating empty $DB_FILE (server will run migrations)"
  : > "$DB_FILE"
  chmod 0600 "$DB_FILE"
else
  echo "[entrypoint] sqlite: existing $DB_FILE"
fi

if [ -s "$RUNTIME_FILE" ]; then
  echo "[entrypoint] runtime-installed.json found, auto-restoring"
  components=$(node -e '
    const fs=require("fs");
    try {
      const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
      const list=(j.installed||[]).map(x=>x.component).filter(c=>c==="claude"||c==="codex");
      process.stdout.write(list.join(" "));
    } catch (e) {
      process.stderr.write("[entrypoint] runtime-installed.json parse failed: "+e.message+"\n");
    }
  ' "$RUNTIME_FILE" || true)
  for c in $components; do
    if command -v "$c" >/dev/null 2>&1; then
      echo "[entrypoint] $c already present, skip"
    else
      echo "[entrypoint] restoring $c"
      bash /app/scripts/install-runtime.sh install "$c" --via entrypoint-restore || \
        echo "[entrypoint] restore $c failed (continuing)"
    fi
  done
else
  echo "[entrypoint] no runtime-installed.json (skip auto-restore)"
fi

echo "[entrypoint] starting server"
exec node /app/server/dist/index.js
