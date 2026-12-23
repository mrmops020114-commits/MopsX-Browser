#!/usr/bin/env bash
set -euo pipefail

VER="${1:-2.3.1}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BUILD_DIR="${BUILD_DIR:-$ROOT/linux/build}"
OUT_DIR="${OUT_DIR:-$ROOT/dist-linux}"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

mkdir -p "$OUT_DIR"
APPDIR="$STAGE/MopsX.AppDir"
DESTDIR="$APPDIR" cmake --install "$BUILD_DIR" --prefix /usr

cp -f "$APPDIR/usr/share/applications/mopsx-browser.desktop" "$APPDIR/mopsx-browser.desktop"
cp -f "$APPDIR/usr/share/icons/hicolor/512x512/apps/mopsx-browser.png" "$APPDIR/mopsx-browser.png"
ln -sf "mopsx-browser.png" "$APPDIR/.DirIcon"

cat > "$APPDIR/AppRun" << 'EOF'
#!/bin/sh
HERE="$(dirname "$(readlink -f "$0")")"
export XDG_DATA_DIRS="$HERE/usr/share:${XDG_DATA_DIRS:-/usr/local/share:/usr/share}"
exec "$HERE/usr/bin/mopsx-browser" "$@"
EOF
chmod +x "$APPDIR/AppRun"

TOOL="${APPIMAGETOOL:-$(command -v appimagetool || true)}"
if [ -z "$TOOL" ]; then
  TOOL="$STAGE/appimagetool-x86_64.AppImage"
  curl -fsSL "https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-x86_64.AppImage" -o "$TOOL"
  chmod +x "$TOOL"
fi

OUT="$OUT_DIR/MopsX-${VER}-x86_64.AppImage"
ARCH=x86_64 APPIMAGE_EXTRACT_AND_RUN=1 "$TOOL" "$APPDIR" "$OUT"
echo "Built: $OUT"
