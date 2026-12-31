# XButton fork of mileson/xguru. Modified 2026-12-31.
# See NOTICE.md for modification details.
# SPDX-License-Identifier: AGPL-3.0-only
"""Generate A-scheme logo icons: macaron purple rounded square + clean white X.
Pure-Python PNG writer (zlib + struct), no third-party deps.
Run: python gen_icons.py
"""
import struct
import zlib
from pathlib import Path

BG = (167, 139, 250)
FG = (255, 255, 255)
HERE = Path(__file__).resolve().parent


def _crc(data):
    crc = 0xFFFFFFFF
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = (crc >> 1) ^ (0xEDB88320 if crc & 1 else 0)
    return (crc ^ 0xFFFFFFFF) & 0xFFFFFFFF


def _chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", _crc(tag + data))


def _write_png(path, w, h, buf):
    raw = b"".join(b"\x00" + buf[y * w * 4:(y + 1) * w * 4] for y in range(h))
    out = b"\x89PNG\r\n\x1a\n"
    out += _chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
    out += _chunk(b"IDAT", zlib.compress(raw, 9))
    out += _chunk(b"IEND", b"")
    path.write_bytes(out)


def _clamp(v):
    return max(0.0, min(1.0, v))


def _rounded_rect_cover(px, py, half, radius):
    qx = abs(px) - (half - radius)
    qy = abs(py) - (half - radius)
    outer = (max(qx, 0) ** 2 + max(qy, 0) ** 2) ** 0.5 - radius
    inner = min(max(qx, qy), 0)
    d = outer + inner
    return _clamp(0.5 - d)


def _seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    qx, qy = ax + t * dx, ay + t * dy
    return ((px - qx) ** 2 + (py - qy) ** 2) ** 0.5


def render(size):
    half = size / 2
    radius = size * 0.23
    xw = size * 0.055          # X stroke half-width
    reach = size * 0.205       # endpoint distance from center
    buf = bytearray()
    for y in range(size):
        py = y + 0.5 - half
        for x in range(size):
            px = x + 0.5 - half
            cover = _rounded_rect_cover(px, py, half, radius)
            d1 = _seg_dist(px, py, -reach, -reach, reach, reach)
            d2 = _seg_dist(px, py, -reach, reach, reach, -reach)
            xcov = max(_clamp(xw - d1 + 0.5), _clamp(xw - d2 + 0.5)) * cover
            r = int(BG[0] + (FG[0] - BG[0]) * xcov)
            g = int(BG[1] + (FG[1] - BG[1]) * xcov)
            b = int(BG[2] + (FG[2] - BG[2]) * xcov)
            a = int(round(cover * 255))
            buf.extend((r, g, b, a))
    return buf


def main():
    for size in (16, 32, 48, 128, 512):
        _write_png(HERE / f"icon{size}.png", size, size, render(size))
        print(f"icon{size}.png")


if __name__ == "__main__":
    main()
