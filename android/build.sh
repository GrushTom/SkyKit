#!/usr/bin/env bash
# 无 Gradle 构建 SkyKit 安卓版 APK：aapt2 -> javac -> d8 -> 合并 dex -> apksigner
set -e
cd "$(dirname "$0")"

# 默认保留原开发机路径；其他环境用 ANDROID_HOME / ANDROID_SDK_ROOT 或 ANDROID_JAR 覆盖
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/data/user/0/com.androidharness.app/files/linux/home/android-sdk}}"
AJ="${ANDROID_JAR:-$SDK/platforms/android-35/android.jar}"
OUT=build

AAPT2="${AAPT2:-aapt2}"
JAVAC="${JAVAC:-javac}"
D8="${D8:-d8}"
APKSIGNER="${APKSIGNER:-apksigner}"
KEYTOOL="${KEYTOOL:-keytool}"
PYTHON="${PYTHON:-python3}"
FIND="${FIND:-find}"

if [ ! -f "$AJ" ]; then
  echo "缺少 android.jar: $AJ" >&2
  exit 1
fi

rm -rf "$OUT"
mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/dex"

echo "[1/6] aapt2 compile"
"$AAPT2" compile --dir res -o "$OUT/res.zip"

echo "[2/6] aapt2 link"
"$AAPT2" link -o "$OUT/base.apk" \
  -I "$AJ" \
  --manifest AndroidManifest.xml \
  -A assets \
  -R "$OUT/res.zip" \
  --java "$OUT/gen" \
  --min-sdk-version 24 \
  --target-sdk-version 34 \
  --version-code 1 \
  --version-name 1.0.0 \
  --auto-add-overlay

echo "[3/6] javac"
"$JAVAC" --release 8 -encoding UTF-8 -nowarn \
  -cp "$AJ" \
  -d "$OUT/classes" \
  java/com/skykit/app/MainActivity.java \
  "$OUT/gen/com/skykit/app/R.java"

echo "[4/6] d8"
"$D8" --lib "$AJ" --min-api 24 --output "$OUT/dex" $("$FIND" "$OUT/classes" -name '*.class')

echo "[5/6] 合并 dex"
cp "$OUT/base.apk" "$OUT/unsigned.apk"
"$PYTHON" tools/add_dex.py "$OUT/unsigned.apk" "$OUT/dex/classes.dex"

echo "[6/6] 签名"
if [ ! -f debug.keystore ]; then
  "$KEYTOOL" -genkeypair -keystore debug.keystore -alias skykit \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass android -keypass android \
    -dname "CN=SkyKit Android, O=SkyKit, C=CN" >/dev/null 2>&1
fi
"$APKSIGNER" sign --ks debug.keystore --ks-pass pass:android --key-pass pass:android \
  --v1-signing-enabled true --v2-signing-enabled true \
  --out "$OUT/SkyKit.apk" "$OUT/unsigned.apk"

ls -l "$OUT/SkyKit.apk"
echo "完成: $(pwd)/$OUT/SkyKit.apk"
