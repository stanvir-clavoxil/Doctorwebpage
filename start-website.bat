@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 22.13 or newer is needed. Get it from https://nodejs.org & pause & exit /b 1)
echo Website: http://localhost:4310    Chamber page: http://localhost:4310/admin
echo Keep this window open. Close it to stop the website.
start "" http://localhost:4310
node --no-warnings --env-file=local.env server.js
pause
