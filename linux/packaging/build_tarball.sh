#!/usr/bin/env bash
set -euo pipefail

VER="${1:-2.3.0}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BUILD_DIR="${BUILD_DIR:-$ROOT/linux/build}"
OUT_DIR="${OUT_DIR:-$ROOT/dist-linux}"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

mkdir -p "$OUT_DIR"
DESTDIR="$STAGE/pkg" cmake --install "$BUILD_DIR" --prefix /usr/local

PKG_ROOT="$STAGE/MopsX-${VER}-linux-x86_64"
mkdir -p "$PKG_ROOT"
cp -a "$STAGE/pkg/usr/local/." "$PKG_ROOT/"

cat > "$PKG_ROOT/install.sh" << 'EOF'
#!/usr/bin/env bash
set -euo pipefail
PREFIX="${PREFIX:-$HOME/.local}"
SELF="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$PREFIX/bin" "$PREFIX/share/mopsx" "$PREFIX/share/applications" "$PREFIX/share/icons/hicolor/512x512/apps" "$PREFIX/share/metainfo"
install -m 755 "$SELF/bin/mopsx-browser" "$PREFIX/bin/mopsx-browser"
rm -rf "$PREFIX/share/mopsx/ui"
cp -a "$SELF/share/mopsx/ui" "$PREFIX/share/mopsx/ui"
install -m 644 "$SELF/share/icons/hicolor/512x512/apps/mopsx-browser.png" "$PREFIX/share/icons/hicolor/512x512/apps/mopsx-browser.png"
sed "s|^Exec=mopsx-browser|Exec=$PREFIX/bin/mopsx-browser|g" "$SELF/share/applications/mopsx-browser.desktop" > "$PREFIX/share/applications/mopsx-browser.desktop"
chmod 644 "$PREFIX/share/applications/mopsx-browser.desktop"
install -m 644 "$SELF/share/metainfo/io.github.mrmops020114.MopsX.metainfo.xml" "$PREFIX/share/metainfo/io.github.mrmops020114.MopsX.metainfo.xml"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$PREFIX/share/applications" || true
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -f -t "$PREFIX/share/icons/hicolor" || true
echo "Installed MopsX Browser to $PREFIX"
EOF
chmod +x "$PKG_ROOT/install.sh"

cat > "$PKG_ROOT/uninstall.sh" << 'EOF'
#!/usr/bin/env bash
set -euo pipefail
PREFIX="${PREFIX:-$HOME/.local}"
rm -f "$PREFIX/bin/mopsx-browser" "$PREFIX/share/applications/mopsx-browser.desktop" "$PREFIX/share/icons/hicolor/512x512/apps/mopsx-browser.png" "$PREFIX/share/metainfo/io.github.mrmops020114.MopsX.metainfo.xml"
rm -rf "$PREFIX/share/mopsx"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$PREFIX/share/applications" || true
echo "Uninstalled MopsX Browser from $PREFIX"
EOF
chmod +x "$PKG_ROOT/uninstall.sh"

OUT="$OUT_DIR/MopsX-${VER}-linux-x86_64.tar.gz"
tar -C "$STAGE" -czf "$OUT" "MopsX-${VER}-linux-x86_64"
echo "Built: $OUT"
