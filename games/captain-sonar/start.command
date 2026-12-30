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
  osascript -e 'display dialog "キャプテン・ソナー：深海四つ巴戦を起動するには Node.js (v20以上) が必要です。https://nodejs.org/ からインストールしてから、もう一度このファイルをダブルクリックしてください。" buttons {"OK"} default button "OK" with title "キャプテン・ソナー 起動エラー"'
  exit 1
fi

# Idempotently reopen browser if already running on ports 3000..3010
for p in 3000 3001 3002 3003 3004 3005 3006 3007 3008 3009 3010; do
  if curl -fsS --max-time 0.4 "http://127.0.0.1:${p}/api/health" 2>/dev/null | grep -q '"app":"captain-sonar"'; then
    open "http://localhost:${p}/tv"
    exit 0
  fi
done

# Bootstrap build automatically on a fresh git checkout if dist/ is not yet present
if [ ! -f "dist/server.cjs" ] || [ ! -f "dist/client/index.html" ]; then
  if ! command -v npm >/dev/null 2>&1; then
    osascript -e 'display dialog "初回ビルド用の npm が見つかりません。Node.js (v20以上) をインストールしてから再度お試しください。" buttons {"OK"} default button "OK" with title "キャプテン・ソナー 起動エラー"'
    exit 1
  fi
  if [ ! -d "node_modules" ]; then
    npm ci --no-audit --no-fund || npm install --no-audit --no-fund
  fi
  npm run build
fi

export NODE_ENV=production
export AUTO_OPEN_BROWSER=1
exec node dist/server.cjs
