# MopsX Browser

![Downloads](https://img.shields.io/github/downloads/mrmops020114-commits/MopsX-Browser/total?label=Downloads&color=5b8af0&style=for-the-badge)
![Latest Release](https://img.shields.io/github/v/release/mrmops020114-commits/MopsX-Browser?label=Version&color=7c9cff&style=for-the-badge)
![Platforms](https://img.shields.io/badge/Platform-Windows%20%7C%20Linux-2dd4bf?style=for-the-badge)

Быстрый, лёгкий и красивый браузер на **C++20** для повседневной работы, видео и удобства без лишнего мусора.

- **Windows 10/11 (x64):** Win32 + Microsoft Edge WebView2
- **Linux (x86_64):** GTK3 + WebKitGTK 4.1 + libsoup-3.0 (`linux/`)

## Что внутри

- **Интерфейс:** матовое стекло, темы и живые обои, цвет интерфейса под открытый сайт, горизонтальные и вертикальные вкладки, группы и спящие вкладки для экономии памяти.
- **Новая вкладка:** часы с градиентом, маскот, поиск, быстрые ссылки и плеер Spotify.
- **Встроенные плагины:** усилитель звука до 600%, скорость видео `[ / ]`, перетаскиваемая «Картинка в картинке+» с мини-пультом и Авто-PiP, Cookie-Щит, YouTube без Shorts и другое.
- **Защита и приватность:** встроенный **MopsX Shield** от рекламы и трекеров, режим Инкогнито, блокировка опасных протоколов и предупреждения при скачивании и запуске потенциально опасных файлов.
- **Аналитика:** понятный экран с обзором, локальной статистикой вашего ПК и данными GitHub (подробнее о локальном и серверном режимах — в `analytics/`).

## Скачать

Актуальный установщик и **подробное описание всех обновлений** находятся на странице релизов:

- **Windows 10/11 (x64):** [Скачать MopsX_Setup.exe (последняя версия)](https://github.com/mrmops020114-commits/MopsX-Browser/releases/latest/download/MopsX_Setup.exe)
- **Все версии и список изменений:** [GitHub Releases](https://github.com/mrmops020114-commits/MopsX-Browser/releases)

Установка на Windows выполняется в `AppData` без прав администратора. Если в системе нет WebView2 Runtime, установщик скачает его автоматически.

## Сообщество

- **Discord-сервер:** https://discord.gg/Hw68mF63k — новости, баги и общение с автором

## Разработчики

- **Hentai Studios** (`mrmops020114-commits`) — автор идеи, дизайн-директор, тестирование
- **Antigravity AI** — соразработчик (C++20 Win32/WebView2, GTK3/WebKitGTK, UI/UX, защита, сборка и упаковка)
- **ChatGPT** — участие в доработке интерфейса, шейдерных эффектов и аналитики

## Сборка из исходников

### Windows (MinGW-w64 + CMake + Ninja)
1. Поместите NuGet-пакет `Microsoft.Web.WebView2` (`1.0.4402.50`) в `third_party/webview2/`.
2. Соберите браузер: `cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release && cmake --build build`.
3. Упакуйте установщик: `python installer\pack_payload.py`, `windres installer\setup.rc -O coff -o installer\setup.res` и соберите `installer\setup.cpp` в `build\MopsX_Setup.exe`.

### Linux (Ubuntu/Debian, Fedora, Arch)
Сборка всех пакетов одной командой (подробности в `linux/packaging/`):
```bash
bash linux/packaging/build_all.sh 2.5.4
```
