#!/usr/bin/env bash
set -euo pipefail

VER="${1:-2.3.1}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BUILD_DIR="${BUILD_DIR:-$ROOT/linux/build}"
OUT_DIR="${OUT_DIR:-$ROOT/dist-linux}"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

mkdir -p "$OUT_DIR" "$STAGE"/{BUILD,RPMS,SOURCES,SPECS,SRPMS,STAGE}
DESTDIR="$STAGE/STAGE" cmake --install "$BUILD_DIR" --prefix /usr

cat > "$STAGE/SPECS/mopsx-browser.spec" << EOF
Name:           mopsx-browser
Version:        ${VER}
Release:        1%{?dist}
Summary:        Fast, lightweight browser with prism tabs, themes, and plugins
License:        MIT
URL:            https://github.com/mrmops020114-commits/MopsX-Browser
Requires:       gtk3, webkit2gtk4.1, libsoup3, xdg-utils

%description
Native C++20 GTK3 + WebKitGTK 4.1 browser with built-in ad/tracker shield,
custom themes, Winter Mode, Firefox-style downloads, tab groups, 600% audio
booster, and smooth pop-slide animations.

%install
rm -rf %{buildroot}
mkdir -p %{buildroot}
cp -a ${STAGE}/STAGE/. %{buildroot}/

%files
/usr/bin/mopsx-browser
/usr/share/mopsx/ui
/usr/share/icons/hicolor/512x512/apps/mopsx-browser.png
/usr/share/applications/mopsx-browser.desktop
/usr/share/metainfo/io.github.mrmops020114.MopsX.metainfo.xml

%post
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q /usr/share/applications || true
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q -f -t /usr/share/icons/hicolor || true
EOF

rpmbuild --define "_topdir $STAGE" --target x86_64 -bb "$STAGE/SPECS/mopsx-browser.spec"
cp -f "$STAGE"/RPMS/x86_64/mopsx-browser-*.rpm "$OUT_DIR/"
echo "Built RPM in: $OUT_DIR"
