#!/usr/bin/env bash
set -euo pipefail

VER="${1:-2.3.0}"
ARCH="${2:-amd64}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BUILD_DIR="${BUILD_DIR:-$ROOT/linux/build}"
OUT_DIR="${OUT_DIR:-$ROOT/dist-linux}"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

mkdir -p "$OUT_DIR"
PKG="$STAGE/mopsx-browser_${VER}_${ARCH}"
mkdir -p "$PKG/DEBIAN"

DESTDIR="$PKG" cmake --install "$BUILD_DIR" --prefix /usr
INSTALLED_KB="$(du -sk "$PKG/usr" | awk '{print $1}')"

cat > "$PKG/DEBIAN/control" << EOF
Package: mopsx-browser
Version: ${VER}
Section: web
Priority: optional
Architecture: ${ARCH}
Installed-Size: ${INSTALLED_KB}
Depends: libgtk-3-0t64 | libgtk-3-0, libwebkit2gtk-4.1-0, libsoup-3.0-0, libcairo2, libstdc++6, xdg-utils
Maintainer: Hentai Studios <mrmops020114@users.noreply.github.com>
Homepage: https://github.com/mrmops020114-commits/MopsX-Browser
Description: Fast, lightweight browser with prism tabs, themes, and plugins
 Native C++20 GTK3 + WebKitGTK 4.1 browser with built-in ad/tracker shield,
 custom themes, Winter Mode, Firefox-style downloads, tab groups, 600% audio
 booster, and smooth pop-slide animations.
EOF

cat > "$PKG/DEBIAN/postinst" << 'EOF'
#!/bin/sh
set -e
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q /usr/share/applications || true
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q -f -t /usr/share/icons/hicolor || true
exit 0
EOF
chmod 755 "$PKG/DEBIAN/postinst"

cat > "$PKG/DEBIAN/postrm" << 'EOF'
#!/bin/sh
set -e
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q /usr/share/applications || true
exit 0
EOF
chmod 755 "$PKG/DEBIAN/postrm"

OUT="$OUT_DIR/mopsx-browser_${VER}_${ARCH}.deb"
dpkg-deb --root-owner-group --build "$PKG" "$OUT"
echo "Built: $OUT"
