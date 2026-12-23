#!/usr/bin/env bash
set -euo pipefail

VER="${1:-2.3.1}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PACK="$ROOT/linux/packaging"
BUILD_DIR="${BUILD_DIR:-$ROOT/linux/build}"
OUT_DIR="${OUT_DIR:-$ROOT/dist-linux}"

for cmd in cmake g++ pkg-config; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing build tool: $cmd"
    echo "Ubuntu/Debian: sudo apt install build-essential cmake pkg-config libgtk-3-dev libwebkit2gtk-4.1-dev libsoup-3.0-dev"
    echo "Fedora:        sudo dnf install gcc-c++ cmake pkgconf-pkg-config gtk3-devel webkit2gtk4.1-devel libsoup3-devel"
    echo "Arch:          sudo pacman -S base-devel cmake pkgconf gtk3 webkit2gtk-4.1 libsoup3"
    exit 1
  fi
done
for pkg in gtk+-3.0 webkit2gtk-4.1 libsoup-3.0; do
  if ! pkg-config --exists "$pkg"; then
    echo "Missing development library: $pkg"
    echo "Ubuntu/Debian: sudo apt install libgtk-3-dev libwebkit2gtk-4.1-dev libsoup-3.0-dev"
    echo "Fedora:        sudo dnf install gtk3-devel webkit2gtk4.1-devel libsoup3-devel"
    echo "Arch:          sudo pacman -S gtk3 webkit2gtk-4.1 libsoup3"
    exit 1
  fi
done

mkdir -p "$OUT_DIR"
cmake -S "$ROOT/linux" -B "$BUILD_DIR" -DCMAKE_BUILD_TYPE=Release
cmake --build "$BUILD_DIR" -j"$(nproc)"

bash "$PACK/build_tarball.sh" "$VER"
command -v dpkg-deb >/dev/null 2>&1 && bash "$PACK/build_deb.sh" "$VER" || echo "Skipping .deb (dpkg-deb missing)"
command -v rpmbuild >/dev/null 2>&1 && bash "$PACK/build_rpm.sh" "$VER" || echo "Skipping .rpm (rpmbuild missing)"
if [ "${SKIP_APPIMAGE:-0}" != "1" ]; then
  bash "$PACK/build_appimage.sh" "$VER" || echo "Warning: .AppImage build failed (offline or missing libfuse2); .tar.gz/.deb/.rpm still built."
fi
ls -lh "$OUT_DIR"
