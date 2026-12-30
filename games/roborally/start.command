#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

# Resolve common macOS Node.js installation paths (Homebrew, Volta, mise, asdf, nodenv, nvm, fnm)
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$HOME/.local/share/mise/shims:$HOME/.asdf/shims:$HOME/.nodenv/shims:$PATH"

if ! command -v node >/dev/null 2>&1; then
  if [ -s "$HOME/.nvm/nvm.sh" ]; then
    # shellcheck disable=SC1091
    . "$HOME/.nvm/nvm.sh"
  elif [ -d "$HOME/.local/share/fnm" ]; then
    export PATH="$HOME/.local/share/fnm:$PATH"
  fi
fi

if ! command -v node >/dev/null 2>&1; then
  if command -v osascript >/dev/null 2>&1; then
    osascript -e 'display dialog "ロボラリーを起動するには Node.js (v20以上) が必要です。https://nodejs.org/ からインストールしてから、もう一度このファイルをダブルクリックしてください。" buttons {"OK"} default button "OK" with title "ロボラリー 起動エラー"'
  else
    echo "Node.js (v20+) is required to launch RoboRally."
  fi
  exit 1
fi

# Idempotently reopen browser if RoboRally is already running on ports 3000..3010
for p in 3000 3001 3002 3003 3004 3005 3006 3007 3008 3009 3010; do
  if curl -fsS --max-time 0.4 "http://127.0.0.1:${p}/api/health" 2>/dev/null | grep -q '"app":"roborally-tv-lan"'; then
    if command -v open >/dev/null 2>&1; then
      open "http://localhost:${p}/tv"
    fi
    exit 0
  fi
done

# Fresh git checkout fallback: build once if pre-bundled dist/ is missing
if [ ! -f "dist/server.cjs" ] || [ ! -f "dist/client/index.html" ]; then
  if [ -f "package.json" ] && [ -d "src" ]; then
    if [ ! -d "node_modules" ]; then
      if [ -f "package-lock.json" ]; then
        npm ci || npm install
      else
        npm install
      fi
    fi
    npm run build
  else
    if command -v osascript >/dev/null 2>&1; then
      osascript -e 'display dialog "配布ファイル (dist/) が見つかりません。ZIPを展開し直してから起動してください。" buttons {"OK"} default button "OK" with title "ロボラリー 起動エラー"'
    else
      echo "Missing dist/ bundle."
    fi
    exit 1
  fi
fi

export NODE_ENV=production
export AUTO_OPEN_BROWSER=1
exec node dist/server.cjs
