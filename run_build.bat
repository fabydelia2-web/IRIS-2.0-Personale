@echo off
setlocal
set "IRIS_ISOLATED_BUILD=1"
cd /d "%~dp0"
if exist "C:\Program Files\nodejs\node.exe" (
  "C:\Program Files\nodejs\node.exe" scripts\build.cjs
) else (
  node scripts\build.cjs
)
if errorlevel 1 (
  echo Build failed with error level %errorlevel%
  exit /b %errorlevel%
)
echo Build completed successfully
