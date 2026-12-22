#!/usr/bin/env bash
set -euo pipefail

VER="${1:-2.1.0}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PACK="$ROOT/linux/packaging"
BUILD_DIR="${BUILD_DIR:-$ROOT/linux/build}"
OUT_DIR="${OUT_DIR:-$ROOT/dist-linux}"

mkdir -p "$OUT_DIR"
cmake -S "$ROOT/linux" -B "$BUILD_DIR" -DCMAKE_BUILD_TYPE=Release
cmake --build "$BUILD_DIR" -j"$(nproc)"

bash "$PACK/build_tarball.sh" "$VER"
command -v dpkg-deb >/dev/null 2>&1 && bash "$PACK/build_deb.sh" "$VER" || echo "Skipping .deb (dpkg-deb missing)"
command -v rpmbuild >/dev/null 2>&1 && bash "$PACK/build_rpm.sh" "$VER" || echo "Skipping .rpm (rpmbuild missing)"
if [ "${SKIP_APPIMAGE:-0}" != "1" ]; then
  bash "$PACK/build_appimage.sh" "$VER"
fi
ls -lh "$OUT_DIR"
