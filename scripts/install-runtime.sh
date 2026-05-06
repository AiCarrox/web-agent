#!/usr/bin/env bash
# install-runtime.sh — container-side runtime CLI manager
# Subcommands:
#   check                              # JSON status to stdout
#   install <runtime> [--via <via>]    # claude | codex
#   list_runtimes                      # space-separated names
set -euo pipefail

DATA_DIR=/app/data
RUNTIME_FILE="$DATA_DIR/runtime-installed.json"

cmd_check() {
  node -e '
    const fs = require("fs");
    const cp = require("child_process");
    function tryWrite(p) {
      try { const f = p + "/.wtest." + process.pid; fs.writeFileSync(f, ""); fs.unlinkSync(f); return true; }
      catch { return false; }
    }
    function ver(bin) {
      try {
        const out = cp.execSync(bin + " --version", { stdio: ["ignore","pipe","ignore"], timeout: 5000 }).toString().trim();
        return out || null;
      } catch { return null; }
    }
    const out = {
      node: process.version,
      data_writable: tryWrite("/app/data"),
      cwd_writable: tryWrite(process.cwd()),
      master_key: !!process.env.WEB_AGENT_SECRET_KEY || fs.existsSync("/app/data/secret.key"),
      runtimes: {
        claude: ver("claude"),
        codex: ver("codex"),
      },
    };
    process.stdout.write(JSON.stringify(out, null, 2) + "\n");
  '
}

record_install() {
  local component="$1"
  local version="$2"
  local via="$3"
  mkdir -p "$DATA_DIR"
  node -e '
    const fs = require("fs");
    const [path, c, v, via] = process.argv.slice(1);
    let j = { schemaVersion: 1, installed: [] };
    try {
      const raw = fs.readFileSync(path, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.installed)) j = parsed;
    } catch {}
    j.schemaVersion = 1;
    j.installed = (j.installed || []).filter(x => x.component !== c);
    j.installed.push({ component: c, version: v, installedAt: Math.floor(Date.now()/1000), via });
    fs.writeFileSync(path + ".tmp", JSON.stringify(j, null, 2));
    fs.renameSync(path + ".tmp", path);
  ' "$RUNTIME_FILE" "$component" "$version" "$via"
}

cmd_install() {
  local rt="$1"
  local via="$2"
  case "$rt" in
    claude)
      echo "phase: starting install for claude (via $via)"
      echo "phase: running npm i -g @anthropic-ai/claude-code"
      npm i -g --silent @anthropic-ai/claude-code >&2
      echo "phase: capturing version"
      local v
      v=$(claude --version 2>/dev/null | head -n1 | tr -d '\r\n' || echo "unknown")
      echo "phase: recording runtime-installed.json"
      record_install claude "$v" "$via"
      echo "claude installed: $v"
      ;;
    codex)
      echo "phase: starting install for codex (via $via)"
      echo "phase: running npm i -g @openai/codex"
      npm i -g --silent @openai/codex >&2
      echo "phase: capturing version"
      local v
      v=$(codex --version 2>/dev/null | head -n1 | tr -d '\r\n' || echo "unknown")
      echo "phase: recording runtime-installed.json"
      record_install codex "$v" "$via"
      echo "codex installed: $v"
      ;;
    *)
      echo "Unknown runtime: $rt (expected: claude | codex)" >&2
      exit 1
      ;;
  esac
}

cmd_list_runtimes() {
  echo "claude codex"
}

sub="${1:-}"; shift || true
case "$sub" in
  check)
    cmd_check
    ;;
  install)
    target="${1:-}"; shift || true
    via="ui"
    while [ $# -gt 0 ]; do
      case "$1" in
        --via) via="${2:-ui}"; shift 2 ;;
        *) shift ;;
      esac
    done
    if [ -z "$target" ]; then
      echo "usage: $0 install <claude|codex> [--via <via>]" >&2
      exit 2
    fi
    cmd_install "$target" "$via"
    ;;
  list_runtimes)
    cmd_list_runtimes
    ;;
  ""|-h|--help|help)
    echo "usage: $0 <check|install <runtime> [--via <via>]|list_runtimes>" >&2
    [ "$sub" = "" ] && exit 2 || exit 0
    ;;
  *)
    echo "unknown subcommand: $sub" >&2
    echo "usage: $0 <check|install <runtime> [--via <via>]|list_runtimes>" >&2
    exit 2
    ;;
esac
