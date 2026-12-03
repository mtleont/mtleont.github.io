@echo off
setlocal
REM Run this from a 32-bit MinGW-w64 environment with g++ on PATH.
REM For Windows 7 compatibility, use a Win32/i686 toolchain and a runtime
REM that still supports Windows 7. Static linking avoids separate GCC DLLs.
g++ -std=c++11 -O2 -s -static -static-libgcc -static-libstdc++ -Wl,--major-subsystem-version,6 -Wl,--minor-subsystem-version,1 mathlang.cpp -o MathLang.exe
if errorlevel 1 (
  echo Build failed.
  exit /b 1
)
echo Built MathLang.exe
