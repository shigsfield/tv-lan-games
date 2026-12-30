@echo off
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo ロボラリーを起動するには Node.js (v20以上) が必要です。
  echo https://nodejs.org/ からインストールしてください。
  pause
  exit /b 1
)

for %%P in (3000 3001 3002 3003 3004 3005 3006 3007 3008 3009 3010) do (
  curl -fsS --max-time 1 "http://127.0.0.1:%%P/api/health" 2>nul | findstr /C:"\"app\":\"roborally-tv-lan\"" >nul
  if not errorlevel 1 (
    start "" "http://localhost:%%P/tv"
    exit /b 0
  )
)

if not exist "dist\server.cjs" goto :bootstrap
if not exist "dist\client\index.html" goto :bootstrap
goto :launch

:bootstrap
if not exist "package.json" (
  echo 配布ファイル (dist\) が見つかりません。ZIPを展開し直してください。
  pause
  exit /b 1
)
if not exist "node_modules" (
  if exist "package-lock.json" (
    call npm ci || call npm install
  ) else (
    call npm install
  )
)
call npm run build
if errorlevel 1 (
  echo ビルドに失敗しました。
  pause
  exit /b 1
)

:launch
set NODE_ENV=production
set AUTO_OPEN_BROWSER=1
node dist\server.cjs
