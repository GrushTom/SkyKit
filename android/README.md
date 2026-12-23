# SkyKit Android

[GrushTom/SkyKit](https://github.com/GrushTom/SkyKit)（天戮/天拼 3D 天空资源包制作器）的安卓移植版：把纯前端核心塞进 WebView 壳，直接在手机上选截图、摆 3D、导出 `.zip` 资源包，产出保存到 `下载/SkyKit/`。

![UI](sky_ui.png)

## 已适配 / 改动

- **选图**：走系统图片选择器（`onShowFileChooser`），不再依赖桌面端文件 API。
- **保存**：JS 侧把 ZIP 分块 base64 推给原生桥（`Android.saveBegin/saveChunk/saveEnd`），Android 10+ 用 MediaStore 写入 `下载/SkyKit/`，旧版本走公共目录 + 存储权限；保存完可直接调系统分享。
- **3D 预览**：同一帧 `readPixels` 验证（截图 API 拍不到 WebGL 层）。
- **非标准比例图**：原版要求 3:2 正方格（1440×972），安卓版放宽到 8% 以内、居中裁剪。
- **ZIP 打包**：自写 STORE（无压缩）实现，避免手机浏览器上 fflate/CompressionStream 兼容问题。
- 包名 `com.skykit.app`，minSdk 24 / targetSdk 34，versionName 1.0.0。

## 目录结构

```
android/
├── AndroidManifest.xml
├── build.sh              # 一键构建脚本（无 Gradle）
├── java/com/skykit/app/MainActivity.java   # WebView 壳 + 保存桥
├── assets/               # 纯前端核心（index.html / app.js / skycore.js / preview3d.js / zip.js）
├── res/                  # 图标、主题
├── tools/                # add_dex.py（合并 dex）及测试辅助脚本
└── sky_ui.png            # 截图
```

调试签名密钥库不入库：`debug.keystore` 缺失时 `build.sh` 会用 keytool 自动生成（storepass/keypass 均为 android）。

## 构建本机要求

无 Gradle，脚本依次调用 `aapt2 → javac → d8 → add_dex.py → apksigner`（即 Android SDK build-tools / platforms + 任一 JDK 8+）。脚本优先读取 `ANDROID_HOME` / `ANDROID_SDK_ROOT`，在 `platforms/android-35/android.jar` 查找系统库；也可以用 `ANDROID_JAR` 直接指定 `android.jar`，用 `AAPT2`、`JAVAC`、`D8`、`APKSIGNER`、`KEYTOOL`、`PYTHON` 覆盖各工具路径：

```bash
cd android
ANDROID_HOME=/path/to/android-sdk ./build.sh   # 产物在 build/SkyKit.apk
```

## 许可

沿用上游 [MIT License](../LICENSE)。
