# MopsX Browser

Fast, lightweight native Windows 10/11 (x64) browser built with C++20 Win32 + Microsoft Edge WebView2.

## Features
- **Frameless Glass UI**: Obsidian, Snow, and custom themes with optional Liquid Glass refraction.
- **Modular New Tab**: Drag-and-drop layout editor, weather, quick notes, focus timer, and live music player widget (supports browser tabs + Windows Media Session).
- **Low-RAM Engine**: Lazy background session restore, automatic background tab memory reduction (`COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW`), tab sleeping, and shared per-site renderers.
- **Built-in Tools**: MopsX Shield content filter, page translator, reader mode, bookmarks, history, download manager, incognito window, and user CSS/JS plugins.
- **Universal Installer**: Self-contained static `MopsX_Setup.exe` with LZMS compression and automatic WebView2 Runtime check.

## Build (Windows x64, MinGW-w64 + CMake + Ninja)
1. Place WebView2 NuGet package in `third_party/webview2/` (headers + `x64/WebView2Loader.dll`).
2. Run `build.bat` to produce `build/MopsX.exe`.
3. Pack installer:
   ```powershell
   python installer\pack_payload.py
   windres installer\setup.rc -O coff -o installer\setup.res
   g++ -std=c++20 -O2 -municode -mwindows -static -static-libgcc -static-libstdc++ installer\setup.cpp installer\setup.res -o build\MopsX_Setup.exe -lcomctl32 -ldwmapi -lole32 -lshell32 -lshlwapi -luuid -lgdi32 -luser32
   ```
