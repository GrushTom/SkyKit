#!/usr/bin/env python3
"""把 classes.dex 追加进 APK（保留原有条目顺序与压缩方式）。"""
import sys
import zipfile

apk, dex = sys.argv[1], sys.argv[2]

with zipfile.ZipFile(apk) as zin:
    entries = [(i, zin.read(i.filename)) for i in zin.infolist()]

with open(dex, "rb") as f:
    dex_bytes = f.read()

with zipfile.ZipFile(apk, "w", zipfile.ZIP_DEFLATED) as zout:
    for info, data in entries:
        if info.filename == "classes.dex":
            continue
        zout.writestr(info, data)
    zout.writestr("classes.dex", dex_bytes, compress_type=zipfile.ZIP_DEFLATED)

print("classes.dex 已写入:", apk, len(dex_bytes), "字节")
