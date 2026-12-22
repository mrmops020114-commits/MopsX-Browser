# MopsX Browser (v2.1.0)

![Downloads](https://img.shields.io/github/downloads/mrmops020114-commits/MopsX-Browser/total?label=Downloads&color=5b8af0&style=for-the-badge)
![Latest Release](https://img.shields.io/badge/Version-v2.1.0-7c9cff?style=for-the-badge)
![Platforms](https://img.shields.io/badge/Platform-Windows%20%7C%20Linux-2dd4bf?style=for-the-badge)

Быстрый, лёгкий нативный браузер на базе **C++20**:
- **Windows 10/11 (x64):** Win32 + Microsoft Edge WebView2
- **Linux (x86_64):** GTK3 + WebKitGTK 4.1 + libsoup-3.0 (единый `ui/` и общий `AdBlocker` из `src/adblock.hpp`)

## Скачать (v2.1.0)

### Windows 10/11 (x64)
> **[Скачать MopsX_Setup.exe v2.1.0](https://github.com/mrmops020114-commits/MopsX-Browser/releases/download/v2.1.0/MopsX_Setup.exe)**

Установка выполняется в `AppData` без прав администратора; при отсутствии WebView2 Runtime установщик подгрузит его автоматически.

### Linux (x86_64 — все форматы)
Нативный порт лежит в `linux/`, сборочные скрипты и манифесты — в `linux/packaging/`, CI-сборка — в `.github/workflows/build-linux.yml`.

| Формат | Дистрибутивы | Установка |
| --- | --- | --- |
| `MopsX-2.1.0-x86_64.AppImage` | Универсальный (любой Linux, SteamOS) | `chmod +x MopsX-*.AppImage && ./MopsX-*.AppImage` |
| `mopsx-browser_2.1.0_amd64.deb` | Ubuntu / Debian / Mint / Pop!_OS / Kali | `sudo apt install ./mopsx-browser_2.1.0_amd64.deb` |
| `mopsx-browser-2.1.0-1.x86_64.rpm` | Fedora / RHEL / Nobara / openSUSE | `sudo dnf install ./mopsx-browser-2.1.0-1.x86_64.rpm` |
| `mopsx-browser-2.1.0-1-x86_64.pkg.tar.zst` | Arch / Manjaro / EndeavourOS / CachyOS | `sudo pacman -U ./mopsx-browser-*.pkg.tar.zst` (или `makepkg -si` в `linux/packaging/arch`) |
| `MopsX-2.1.0-x86_64.flatpak` | Любой Linux с Flatpak | `flatpak install --user ./MopsX-2.1.0-x86_64.flatpak` |
| `MopsX-2.1.0-linux-x86_64.tar.gz` | Портативный архив | `tar -xzf MopsX-*-linux-x86_64.tar.gz && cd MopsX-*-linux-x86_64 && ./install.sh` |

> Все релизы и пакеты доступны на странице [GitHub Releases](https://github.com/mrmops020114-commits/MopsX-Browser/releases).

## Что нового в v2.1.0

- **Нативный Linux-порт (`linux/`) и упаковщики под все форматы**:
  - `C++20 + GTK3 + WebKitGTK 4.1 + libsoup-3.0`, кастомная схема `mopsx://aether.local/` с постоянным `localStorage` без открытия локального TCP-порта.
  - Нативное вырезание скруглённого окна (`cairo_region_t`) под всплывающие меню и `popSlide`, встроенный `MopsX Shield` через `WebKitUserContentFilterStore`, режим Инкогнито (`webkit_web_context_new_ephemeral`), загрузки, скриншоты, печать, DevTools, поиск, масштаб по доменам, кастомное контекстное меню сайта, проверка обновлений и подсказки поиска.
  - Скрипты упаковки в `linux/packaging/` (`.AppImage`, `.deb`, `.rpm`, `.tar.gz`, Arch `PKGBUILD`, Flatpak YAML) и готовый workflow `.github/workflows/build-linux.yml`.
- **Единый движок анимаций `popSlide` (rAF + синхронный `popover_rect`)**:
  - Плавный выезд `#side-panel` справа налево и синхронный спуск всех поповеров (`#bm-popover`, `#hist-popover`, `#ff-dl-panel`, `#trans-popover`, `#plug-popover`, `#calc-popover`, `#curr-popover`, `#vol-popover`, `#ai-popover`, `#chess-popover`, `#plug-more-popover`, `#find-bar`, `#omnibox-suggest`), контекстных меню (`#tab-ctx`, `#grp-ctx`, `#page-ctx`), `#grp-modal` и `#confirm-modal` без вспышки фона и без скачков на `1px`.
  - Плавное закрытие при клике вне меню на веб-странице и при повторном нажатии на лету; поддержка `prefers-reduced-motion`.
- **Панель загрузок в стиле Firefox (`#ff-dl-panel`)**:
  - Компактная панель с иконками форматов, полосой прогресса, скоростью/ETA, паузой/отменой/открытием папки и подтягиванием недавних загрузок.
- **Усилитель громкости до 600% (`cat-audio-boost`)**:
  - Web Audio API (`GainNode` + лимитер `DynamicsCompressorNode`), пресеты `50–600%`, шаги `−25%/+25%`, быстрое отключение звука и горячие клавиши `Alt+↑ / ↓`.

## Сообщество

- **Discord-сервер**: https://discord.gg/Hw68mF63k — новости, баги и общение с автором

## Разработчики

- **Hentai Studios** (`mrmops020114-commits`) — автор идеи, дизайн-директор, тестирование
- **Antigravity AI** — соразработчик (C++20 Win32/WebView2, GTK3/WebKitGTK, UI/UX, упаковка)

## Сборка из исходников

### Windows (MinGW-w64 + CMake + Ninja)
1. Поместите NuGet-пакет WebView2 в `third_party/webview2/`.
2. Соберите `build/MopsX.exe`: `cmake --build build --config Release`.
3. Соберите установщик:
   ```powershell
   python installer\pack_payload.py
   windres installer\setup.rc -O coff -o installer\setup.res
   g++ -std=c++20 -O2 -municode -mwindows -static -specs=nodm.specs installer\setup.cpp installer\setup.res -o build\MopsX_Setup.exe -lcomctl32 -ldwmapi -lole32 -lshell32 -lshlwapi -luuid -lgdi32 -luser32 -lcabinet
   ```

### Linux (Ubuntu/Debian, Fedora, Arch)
Зависимости:
- **Ubuntu/Debian:** `sudo apt install build-essential cmake pkg-config libgtk-3-dev libwebkit2gtk-4.1-dev libsoup-3.0-dev dpkg-dev rpm curl`
- **Fedora:** `sudo dnf install gcc-c++ cmake pkgconfig gtk3-devel webkit2gtk4.1-devel libsoup3-devel rpm-build curl`
- **Arch:** `sudo pacman -S base-devel cmake pkgconf gtk3 webkit2gtk-4.1 libsoup3 cairo xdg-utils`

Сборка всех пакетов одной командой:
```bash
bash linux/packaging/build_all.sh 2.1.0
```
Готовые файлы появятся в `dist-linux/`.
