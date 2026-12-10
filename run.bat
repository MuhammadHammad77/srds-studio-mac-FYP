@echo off
setlocal
cd /d "%~dp0"
if errorlevel 1 goto failed

set "PORT=8080"
set "URL=http://127.0.0.1:%PORT%/"

rem Reuse the workspace if it is already running.
where curl.exe >nul 2>nul
if not errorlevel 1 (
  curl.exe --noproxy "*" -fsS "%URL%" -o nul >nul 2>nul
  if not errorlevel 1 goto open_app
)

where python >nul 2>nul
if errorlevel 1 goto python_missing
python -c "import sys; raise SystemExit(sys.version_info < (3, 12))"
if errorlevel 1 goto python_version_missing
where node >nul 2>nul
if errorlevel 1 goto node_missing
where npm.cmd >nul 2>nul
if errorlevel 1 goto node_missing

if not exist ".venv\Scripts\python.exe" (
  echo [SRDS Studio] Creating the Python environment...
  python -m venv .venv
  if errorlevel 1 goto failed
)

if not exist ".venv\.srds-dependencies-ready" (
  echo [SRDS Studio] Installing Python packages. This may take a few minutes...
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt
  if errorlevel 1 goto failed
  >".venv\.srds-dependencies-ready" echo ready
)

if not exist "node_modules\vite\bin\vite.js" (
  echo [SRDS Studio] Installing JavaScript packages. This may take a few minutes...
  call npm.cmd ci
  if errorlevel 1 goto failed
)

if not exist ".env" (
  copy /y ".env.example" ".env" >nul
  if errorlevel 1 goto failed
)

echo [SRDS Studio] Building the workspace...
call npm.cmd run build
if errorlevel 1 goto failed

echo [SRDS Studio] Starting the server...
start "SRDS Studio Server" /D "%~dp0" "%~dp0.venv\Scripts\python.exe" -m uvicorn server:app --host 127.0.0.1 --port %PORT%

for /l %%i in (1,1,30) do (
  curl.exe --noproxy "*" -fsS "%URL%" -o nul >nul 2>nul
  if not errorlevel 1 goto open_app
  timeout /t 1 /nobreak >nul
)

echo [SRDS Studio] The server did not respond. Check the SRDS Studio Server window for errors.
pause
exit /b 1

:open_app
echo [SRDS Studio] Opening %URL%
start "" "%URL%"
exit /b 0

:python_missing
echo [SRDS Studio] Install Python 3.12 and add it to PATH, then run this file again.
pause
exit /b 1

:node_missing
echo [SRDS Studio] Install Node.js with npm, then run this file again.
pause
exit /b 1

:python_version_missing
echo [SRDS Studio] Python 3.12 or newer is required. Install it, then run this file again.
pause
exit /b 1

:failed
echo [SRDS Studio] Startup failed. Review the error above and run this file again.
pause
exit /b 1
