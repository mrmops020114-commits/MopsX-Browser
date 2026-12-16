import ctypes
import pathlib
import struct

ROOT = pathlib.Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
OUT = pathlib.Path(__file__).resolve().parent / "payload.lzms"

def collect_files():
    items = []
    for name, src in [
        ("MopsX.exe", BUILD / "MopsX.exe"),
        ("WebView2Loader.dll", ROOT / "third_party" / "webview2" / "build" / "native" / "x64" / "WebView2Loader.dll"),
        ("mopsx.ico", ROOT / "resources" / "mopsx.ico"),
    ]:
        assert src.is_file(), f"Missing {src}"
        items.append((name, src.read_bytes()))

    ui_dir = ROOT / "ui"
    for p in sorted(ui_dir.rglob("*")):
        if not p.is_file():
            continue
        if p.name.startswith("_lg_"):
            continue
        rel = p.relative_to(ROOT).as_posix()
        items.append((rel, p.read_bytes()))
    return items

def compress_lzms(raw: bytes) -> bytes:
    cab = ctypes.WinDLL("cabinet.dll")
    h = ctypes.c_void_p()
    if not cab.CreateCompressor(5, None, ctypes.byref(h)):
        raise RuntimeError("CreateCompressor failed")
    try:
        needed = ctypes.c_size_t(0)
        cab.Compress(h, raw, len(raw), None, 0, ctypes.byref(needed))
        buf = (ctypes.c_ubyte * needed.value)()
        written = ctypes.c_size_t(0)
        if not cab.Compress(h, raw, len(raw), buf, needed.value, ctypes.byref(written)):
            raise RuntimeError("Compress failed")
        return bytes(buf[:written.value])
    finally:
        cab.CloseCompressor(h)

def main():
    files = collect_files()
    chunks = [struct.pack("<I", len(files))]
    for rel, data in files:
        rb = rel.encode("utf-8")
        chunks.append(struct.pack("<IQ", len(rb), len(data)))
        chunks.append(rb)
        chunks.append(data)
    raw = b"".join(chunks)
    comp = compress_lzms(raw)
    OUT.write_bytes(struct.pack("<Q", len(raw)) + comp)
    print(f"Packed {len(files)} files: raw={len(raw)} bytes -> lzms={len(comp)} bytes ({OUT})")

if __name__ == "__main__":
    main()
