@echo off
setlocal
cd /d "%~dp0"
cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
if errorlevel 1 exit /b 1
cmake --build build
if errorlevel 1 exit /b 1
echo Build complete: build\MopsX.exe
