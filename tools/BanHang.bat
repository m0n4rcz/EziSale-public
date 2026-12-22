@echo off
cd /d "%~dp0\.."

where node >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Node.js khong duoc tim thay tren he thong!
    echo Vui long cai dat Node.js hoac them Node vao bien moi truong PATH.
    pause
    exit /b 1
)

node tools\launcher.js
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Khoi dong EziSale that bai voi ma loi %ERRORLEVEL%.
    pause
    exit /b %ERRORLEVEL%
)
