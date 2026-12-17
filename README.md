# MopsX Browser (v1.4.0)

![Downloads](https://img.shields.io/github/downloads/mrmops020114-commits/MopsX-Browser/total?label=Downloads&color=60a5fa&style=for-the-badge)
![Latest Release](https://img.shields.io/badge/Version-v1.4.0-c084fc?style=for-the-badge)

Быстрый, легкий браузер для Windows 10/11 (x64) на базе C++20 Win32 + Microsoft Edge WebView2.

## Скачать установщик (v1.4.0)

> **[Скачать MopsX_Setup.exe v1.4.0 (Windows 10/11 x64)](https://github.com/mrmops020114-commits/MopsX-Browser/releases/download/v1.4.0/MopsX_Setup.exe)**

Все релизы доступны на странице [GitHub Releases](https://github.com/mrmops020114-commits/MopsX-Browser/releases). Установка проходит в `AppData` без прав администратора, при отсутствии WebView2 Runtime установщик подтянет его автоматически.

## Сообщество

- **Discord-сервер**: https://discord.gg/Hw68mF63k — новости, баги и общение с автором

## Разработчики

- **Hentai Studios** (`mrmops020114-commits`) — автор идеи, дизайн-директор, тестирование
- **Antigravity AI** — соразработчик (C++20 Win32, WebView2, UI, оптимизация ОЗУ, установщик)

## Возможности

- **Стеклянный интерфейс без рамок**: темы Obsidian, Snow и пользовательские палитры, опциональный режим Liquid Glass.
- **Модульная новая вкладка**: свободное перетаскивание блоков, погода, быстрые заметки, фокус-таймер и живой музыкальный виджет (вкладки браузера + Windows Media Session).
- **Экономия ОЗУ и GPU**: отложенное восстановление неактивных вкладок, жёсткая выгрузка незаснувших фоновых вкладок, снижение памяти фона (`COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW`), сон вкладок и общие процессы на сайт (`--process-per-site`).
- **20 языков интерфейса и живая аналитика**: переключение языков (включая RTL) прямо в боковом меню или настройках, встроенная статистика активных пользователей, стран и прямое обновление до актуальной версии.
- **Встроенные инструменты и защита**: фильтр MopsX Shield, защита UI-оболочки от DevTools/навигации извне, блокировка опасных протоколов (`ms-msdt:`, `search-ms:`, `shell:`), контроль всплывающих окон и разрешений сайтов (камера, микрофон, буфер обмена), подтверждение исполняемых загрузок, а также `DEP`, `ASLR` и защита от подмены DLL (`SetDefaultDllDirectories`).

## Сборка из исходников (Windows x64, MinGW-w64 + CMake + Ninja)

1. Поместите NuGet-пакет WebView2 в `third_party/webview2/` (заголовки и `x64/WebView2Loader.dll`).
2. Запустите `build.bat` для сборки `build/MopsX.exe`.
3. Соберите установщик:
   ```powershell
   python installer\pack_payload.py
   windres installer\setup.rc -O coff -o installer\setup.res
   g++ -std=c++20 -O2 -municode -mwindows -static -static-libgcc -static-libstdc++ installer\setup.cpp installer\setup.res -o build\MopsX_Setup.exe -lcomctl32 -ldwmapi -lole32 -lshell32 -lshlwapi -luuid -lgdi32 -luser32
   ```
