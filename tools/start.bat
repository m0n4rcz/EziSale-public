@echo off
cd /d "%~dp0\.."

where node >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Node.js khong duoc tim thay tren he thong!
    echo Vui long cai dat Node.js hoac them Node vao bien moi truong PATH.
    pause
    exit /b 1
)

echo Kiem tra va cap nhat ban build neu co thay doi...
node -e "import('./tools/launcher.js').then(m => m.ensureBuildIfNeeded()).catch(err => { console.error(err); process.exit(1); })"
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Build that bai voi ma loi %ERRORLEVEL%.
    pause
    exit /b %ERRORLEVEL%
)

echo Starting POS Server...
call npm.cmd run server:start
pause
