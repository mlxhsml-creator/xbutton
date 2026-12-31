# XButton fork of mileson/xguru. Modified 2026-12-31.
# See NOTICE.md for modification details.
# SPDX-License-Identifier: AGPL-3.0-only
"""Generate XButton's own 128x128 badge icons (mood + template).

Pure-Python PNG writer (zlib + struct), no third-party dependencies.
Run: python icons/gen_badge_icons.py
"""

import math
import struct
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
SIZE = 128
WHITE = (255, 255, 255)

PALETTE = {
    'violet': (167, 139, 250),
    'teal': (20, 184, 166),
    'blue': (59, 157, 255),
    'coral': (251, 146, 60),
    'gold': (245, 179, 1),
    'pink': (244, 114, 182),
}

# icon name -> (background color, list of white drawing primitives)
# primitives: ('line', x1, y1, x2, y2, width), ('circle', cx, cy, r),
#             ('ring', cx, cy, r, width)
ICONS = {
    'mood-shock': ('coral', [
        ('line', 64, 30, 64, 74, 10),
        ('circle', 64, 96, 6, 0),
    ]),
    'mood-flex': ('violet', [
        ('line', 34, 92, 92, 34, 10),
        ('line', 58, 34, 92, 34, 10),
        ('line', 92, 34, 92, 68, 10),
    ]),
    'mood-humble': ('pink', [
        ('circle', 48, 50, 15, 0),
        ('circle', 80, 50, 15, 0),
        ('line', 34, 52, 64, 94, 18),
        ('line', 94, 52, 64, 94, 18),
    ]),
    'mood-milestone': ('teal', [
        ('line', 40, 28, 40, 102, 9),
        ('line', 40, 32, 92, 42, 9),
        ('line', 92, 42, 40, 58, 9),
    ]),
    'mood-omg': ('blue', [
        ('line', 42, 44, 64, 28, 9),
        ('line', 64, 28, 86, 44, 9),
        ('line', 86, 44, 68, 66, 9),
        ('line', 68, 66, 64, 76, 9),
        ('circle', 64, 96, 6, 0),
    ]),
    'mood-mindblown': ('gold', [
        ('line', 64, 24, 64, 46, 8),
        ('line', 64, 82, 64, 104, 8),
        ('line', 24, 64, 46, 64, 8),
        ('line', 82, 64, 104, 64, 8),
        ('line', 36, 36, 50, 50, 8),
        ('line', 78, 78, 92, 92, 8),
        ('line', 92, 36, 78, 50, 8),
        ('line', 50, 78, 36, 92, 8),
        ('circle', 64, 64, 10, 0),
    ]),
    'mood-speechless': ('violet', [
        ('ring', 64, 56, 30, 8),
        ('line', 56, 84, 44, 102, 8),
        ('circle', 48, 56, 5, 0),
        ('circle', 64, 56, 5, 0),
        ('circle', 80, 56, 5, 0),
    ]),
    'mood-hype': ('gold', [
        ('line', 72, 24, 42, 68, 10),
        ('line', 42, 68, 64, 68, 10),
        ('line', 64, 68, 54, 104, 10),
        ('line', 54, 104, 90, 56, 10),
        ('line', 90, 56, 68, 56, 10),
    ]),
    'tpl-quote': ('violet', [
        ('circle', 44, 48, 9, 0),
        ('circle', 60, 48, 9, 0),
        ('line', 36, 56, 36, 80, 12),
        ('line', 52, 56, 52, 80, 12),
        ('circle', 76, 48, 9, 0),
        ('circle', 92, 48, 9, 0),
        ('line', 68, 56, 68, 80, 12),
        ('line', 84, 56, 84, 80, 12),
    ]),
    'tpl-checklist': ('teal', [
        ('line', 30, 42, 44, 56, 8),
        ('line', 44, 56, 66, 34, 8),
        ('line', 76, 46, 100, 46, 8),
        ('line', 30, 74, 44, 88, 8),
        ('line', 44, 88, 66, 66, 8),
        ('line', 76, 78, 100, 78, 8),
        ('line', 30, 100, 44, 112, 8),
        ('line', 76, 106, 100, 106, 8),
    ]),
    'tpl-contrarian': ('coral', [
        ('line', 30, 44, 96, 44, 9),
        ('line', 76, 28, 96, 44, 9),
        ('line', 96, 44, 76, 60, 9),
        ('line', 98, 84, 32, 84, 9),
        ('line', 52, 68, 32, 84, 9),
        ('line', 32, 84, 52, 100, 9),
    ]),
    'tpl-story': ('blue', [
        ('ring', 42, 64, 18, 8),
        ('line', 62, 64, 82, 64, 9),
        ('line', 72, 54, 82, 64, 9),
        ('line', 82, 64, 72, 74, 9),
        ('ring', 94, 64, 18, 8),
    ]),
}


def _crc(data):
    crc = 0xFFFFFFFF
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = (crc >> 1) ^ (0xEDB88320 if crc & 1 else 0)
    return crc ^ 0xFFFFFFFF


def _chunk(tag, data):
    return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', _crc(tag + data))


def _write_png(path, w, h, buf):
    raw = b''.join(b'\x00' + buf[y * w * 4:(y + 1) * w * 4] for y in range(h))
    out = b'\x89PNG\r\n\x1a\n'
    out += _chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
    out += _chunk(b'IDAT', zlib.compress(raw, 9))
    out += _chunk(b'IEND', b'')
    path.write_bytes(out)


def _clamp(v):
    return max(0.0, min(1.0, v))


def _rounded_rect_cover(px, py, half, radius):
    qx = abs(px) - (half - radius)
    qy = abs(py) - (half - radius)
    outer = (max(qx, 0) ** 2 + max(qy, 0) ** 2) ** 0.5 - radius
    inner = min(max(qx, qy), 0)
    return _clamp(0.5 - (outer + inner))


def _seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = _clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))
    qx, qy = ax + t * dx, ay + t * dy
    return ((px - qx) ** 2 + (py - qy) ** 2) ** 0.5


def _prim_cover(prim, x, y):
    kind = prim[0]
    if kind == 'line':
        _, ax, ay, bx, by, width = prim
        return _clamp(width / 2 - _seg_dist(x, y, ax, ay, bx, by) + 0.5)
    if kind == 'circle':
        _, cx, cy, r = prim[:4]
        return _clamp(r - math.hypot(x - cx, y - cy) + 0.5)
    if kind == 'ring':
        _, cx, cy, r, width = prim
        return _clamp(width / 2 - abs(math.hypot(x - cx, y - cy) - r) + 0.5)
    raise ValueError(kind)


def render(prims):
    half = SIZE / 2
    buf = bytearray()
    for y in range(SIZE):
        for x in range(SIZE):
            bg = _rounded_rect_cover(x + 0.5 - half, y + 0.5 - half, half, SIZE * 0.24)
            glyph = 0.0
            for p in prims:
                c = _prim_cover(p, x + 0.5, y + 0.5)
                if c > glyph:
                    glyph = c
            fg = glyph * bg
            r = int(BG[0] + (WHITE[0] - BG[0]) * fg)
            g = int(BG[1] + (WHITE[1] - BG[1]) * fg)
            b = int(BG[2] + (WHITE[2] - BG[2]) * fg)
            buf.extend((r, g, b, int(round(bg * 255))))
    return buf


def main():
    global BG
    for name, (color, prims) in ICONS.items():
        BG = PALETTE[color]
        _write_png(HERE / f'{name}.png', SIZE, SIZE, render(prims))
        print('generated', name)


if __name__ == '__main__':
    main()
