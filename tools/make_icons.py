"""Sinh icon PNG cho PWA (không cần thư viện ngoài).

Vẽ nền xanh lá + quẻ Thái (Địa Thiên Thái 泰, hào dưới lên: 111000 — 3 hào liền
dưới, 3 hào đứt trên) bằng các thanh ngang trắng. Xuất 192/512/180 px.
"""

import os
import struct
import zlib

GREEN = (19, 169, 35)      # #13a923
WHITE = (255, 255, 255)

# Quẻ Thái, 6 hào từ DƯỚI lên: 1=liền (dương), 0=đứt (âm)
HEXAGRAM = "111000"


def _png(width, height, rgba):
    def chunk(typ, data):
        return (struct.pack(">I", len(data)) + typ + data
                + struct.pack(">I", zlib.crc32(typ + data) & 0xffffffff))
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    raw = bytearray()
    row = width * 4
    for y in range(height):
        raw.append(0)
        raw += rgba[y * row:(y + 1) * row]
    idat = zlib.compress(bytes(raw), 9)
    return sig + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def _fill_rect(buf, W, x0, y0, x1, y1, color):
    x0 = max(0, int(x0)); y0 = max(0, int(y0))
    x1 = min(W, int(x1)); y1 = min(W, int(y1))
    r, g, b = color
    for y in range(y0, y1):
        base = (y * W + x0) * 4
        for x in range(x1 - x0):
            i = base + x * 4
            buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255


def make(size):
    W = size
    buf = bytearray(W * W * 4)
    _fill_rect(buf, W, 0, 0, W, W, GREEN)       # nền full-bleed (iOS tự bo góc)

    bar_h = size * 0.075
    gap = size * 0.058
    total = 6 * bar_h + 5 * gap
    top = (size - total) / 2
    bar_w = size * 0.58
    x_left = (size - bar_w) / 2
    break_gap = size * 0.11                       # khe hở giữa cho hào đứt

    for idx, ch in enumerate(HEXAGRAM):           # idx 0 = hào dưới cùng
        row_from_top = 5 - idx
        y0 = top + row_from_top * (bar_h + gap)
        y1 = y0 + bar_h
        if ch == "1":                             # hào liền
            _fill_rect(buf, W, x_left, y0, x_left + bar_w, y1, WHITE)
        else:                                     # hào đứt (2 đoạn)
            seg = (bar_w - break_gap) / 2
            _fill_rect(buf, W, x_left, y0, x_left + seg, y1, WHITE)
            _fill_rect(buf, W, x_left + bar_w - seg, y0, x_left + bar_w, y1, WHITE)
    return _png(W, W, buf)


def main():
    out = os.path.join(os.path.dirname(__file__), "..", "docs", "icons")
    out = os.path.abspath(out)
    os.makedirs(out, exist_ok=True)
    for size, name in [(192, "icon-192.png"), (512, "icon-512.png"),
                       (180, "apple-touch-icon.png")]:
        with open(os.path.join(out, name), "wb") as f:
            f.write(make(size))
        print("  viết", name)


if __name__ == "__main__":
    main()
