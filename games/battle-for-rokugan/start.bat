@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  powershell -Command "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('Node.js (v20+) が見つかりません。https://nodejs.org/ からインストールして再実行してください。','バトル・フォー・ロクガン 起動エラー')"
  exit /b 1
)

powershell -NoProfile -Command "foreach ($p in 3000..3010) { try { $r = Invoke-RestMethod -Uri ('http://127.0.0.1:' + $p + '/api/health') -TimeoutSec 1; if ($r.ok) { Start-Process ('http://localhost:' + $p + '/tv'); exit 0 } } catch {} }; exit 1"
if not errorlevel 1 exit /b 0

set NODE_ENV=production
set AUTO_OPEN_BROWSER=1
node dist\server.cjs
