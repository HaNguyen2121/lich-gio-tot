"""Sinh dữ liệu JSON tĩnh cho app web (PWA) trong docs/data/.

Dùng lại pipeline của giotot (fetch + parse + âm lịch + Can-Chi + khớp Top) để
xuất mỗi tháng thành 1 file JSON gồm MỌI giờ (cả giờ tốt lẫn giờ thường), kèm
tier/huyen_vu/loai_ngay. Front-end tĩnh đọc các file này nên không cần server.

Chạy:  python3 tools/gen_static.py [YYYY-MM YYYY-MM]   (mặc định 2025-01..2030-12)
"""

import datetime
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from giotot.dichtuong import DICH_TUONG, LUC_THU          # noqa: E402
from giotot.fetch import get_month_html                   # noqa: E402
from giotot.matching import HUYEN_VU                       # noqa: E402
from giotot.normalize import chuan_hoa                     # noqa: E402
from giotot.parse import parse_month                       # noqa: E402
from giotot.reference import LOOKUP                         # noqa: E402
from giotot.service import _loai_ngay_cua                   # noqa: E402

DATA_VERSION = 1


def _months(y1, m1, y2, m2):
    y, m = y1, m1
    while (y, m) <= (y2, m2):
        yield y, m
        m, y = (1, y + 1) if m == 12 else (m + 1, y)


def _day_json(d):
    gio = []
    for g in d["gio"]:
        key = (chuan_hoa(g["que1"]), chuan_hoa(g["que2"]))
        hit = LOOKUP.get(key)
        gio.append({
            "chi": g["chi"],
            "kg": g["khung_gio"],
            "sh": g["start_hour"],
            "cc": g["canchi"],
            "q1": g["que1"],
            "q2": g["que2"],
            "lt": g["luc_thu"],
            "tier": hit["tier"] if hit else "",
            "hv": chuan_hoa(g["luc_thu"]) == HUYEN_VU,
            "ln": (hit["loai_ngay"] if hit else (_loai_ngay_cua(g["que1"]) or "")),
        })
    return {
        "d": d["date"].isoformat(),
        "thu": d["thu"],
        "am": d["am"],
        "cc": d["canchi"],
        "g": gio,
    }


def main():
    if len(sys.argv) == 3:
        (y1, m1) = map(int, sys.argv[1].split("-"))
        (y2, m2) = map(int, sys.argv[2].split("-"))
    else:
        y1, m1, y2, m2 = 2025, 1, 2030, 12

    root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    data_dir = os.path.join(root, "docs", "data")
    mdir = os.path.join(data_dir, "m")
    os.makedirs(mdir, exist_ok=True)

    done, failed = [], []
    for yy, mm in _months(y1, m1, y2, m2):
        ym = f"{yy:04d}-{mm:02d}"
        try:
            days = parse_month(get_month_html(yy, mm), yy, mm)
            payload = [_day_json(d) for d in days]
            with open(os.path.join(mdir, f"{ym}.json"), "w", encoding="utf-8") as f:
                json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
            done.append(ym)
            print(f"  ✓ {ym}  ({len(payload)} ngày)")
        except Exception as e:                       # mạng lỗi / site đổi -> bỏ qua
            failed.append(ym)
            print(f"  ✗ {ym}  — {e}")
        time.sleep(0.4)                              # lịch sự với nguồn

    with open(os.path.join(data_dir, "reference.json"), "w", encoding="utf-8") as f:
        json.dump({"dichtuong": DICH_TUONG, "lucthu": LUC_THU},
                  f, ensure_ascii=False, separators=(",", ":"))

    with open(os.path.join(data_dir, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump({
            "months": done,
            "version": DATA_VERSION,
            "generated": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
        }, f, ensure_ascii=False)

    print(f"\nXong: {len(done)} tháng OK, {len(failed)} lỗi.")
    if failed:
        print("  Lỗi:", ", ".join(failed))


if __name__ == "__main__":
    main()
