@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  powershell -Command "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('Node.js (v20+) が見つかりません。https://nodejs.org/ からインストールして再実行してください。','キャプテン・ソナー 起動エラー')"
  exit /b 1
)

powershell -NoProfile -Command "foreach ($p in 3000..3010) { try { $r = Invoke-RestMethod -Uri ('http://127.0.0.1:' + $p + '/api/health') -TimeoutSec 1; if ($r.ok -and $r.app -eq 'captain-sonar') { Start-Process ('http://localhost:' + $p + '/tv'); exit 0 } } catch {} }; exit 1"
if not errorlevel 1 exit /b 0

if not exist "dist\server.cjs" goto :bootstrap
if not exist "dist\client\index.html" goto :bootstrap
goto :launch

:bootstrap
where npm >nul 2>nul
if errorlevel 1 (
  powershell -Command "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('初回ビルドに必要な npm が見つかりません。Node.js (v20+) をインストールして再実行してください。','キャプテン・ソナー 起動エラー')"
  exit /b 1
)
if not exist "node_modules\" (
  call npm ci --no-audit --no-fund || call npm install --no-audit --no-fund
  if errorlevel 1 exit /b 1
)
call npm run build
if errorlevel 1 exit /b 1

:launch
set NODE_ENV=production
set AUTO_OPEN_BROWSER=1
node dist\server.cjs
