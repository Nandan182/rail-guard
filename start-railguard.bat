@echo off
echo ===================================================
echo   RailGuard - Launching Backend and Frontend
echo ===================================================
echo.

cd /d "%~dp0"

echo [1/2] Starting RailGuard Backend API on Port 3000...
start "RailGuard Backend (Port 3000)" cmd /k "cd /d "%~dp0" && node server.js"

timeout /t 2 /nobreak > nul

echo [2/2] Starting RailGuard Frontend on Port 3001...
start "RailGuard Frontend (Port 3001)" cmd /k "cd /d "%~dp0\frontend" && node node_modules\next\dist\bin\next start -p 3001"

timeout /t 3 /nobreak > nul

echo.
echo ===================================================
echo   RailGuard is running!
echo   - Web Dashboard: http://localhost:3001
echo   - Backend API:   http://localhost:3000
echo ===================================================
echo.

start http://localhost:3001
pause
