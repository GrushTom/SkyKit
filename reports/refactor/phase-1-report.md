# Phase 1 Report — Isolate Python Core

日期：2026-12-07（JST）
任务：`tasks/refactor/01-python-core.md`
状态：**实现完成，等待 owner 审核 Gate B**（未进入 Task 02 / Tauri）

## 1. 结论摘要

| 验收项 | 结果 | 证据 |
| --- | --- | --- |
| 后端模块无 PySide6 可导入/运行 | ✅ | `python-backend/tests/test_no_qt.py`（子进程屏蔽 Qt 后 import + 转换；`qt:` 为空） |
| 现有测试通过 | ✅ | `.venv\Scripts\python.exe -m pytest -q` → **129 passed in 12.98s**（旧 110 + 新 19） |
| 新增 headless 测试覆盖服务边界 | ✅ | `test_services.py`（13）、`test_cli.py`（4）、`test_no_qt.py`（2） |
| 文档化 CLI smoke 完成代表性转换/导出 | ✅ | 下方 §4，14/14 PASS，真实子进程 `python -m sky_backend` |
| 迁移报告列出移动模块与兼容 shim | ✅ | 本文件 §2、§3 |
| 算法/面序/输出路径/properties 未改 | ✅ | 仅相对导入改写 + 两处函数内漏网导入修复；旧测试全绿 |
| 旧 UI 未被删除且可启动 | ✅ | GUI smoke 经 shim 启动，标题 `MC 天空材质包工具 v1.4.0`，退出码 0 |

## 2. 移动的模块

`git mv`（保留历史）：

| 旧路径 | 新路径 | 说明 |
| --- | --- | --- |
| `src/core/__init__.py` | `python-backend/src/sky_backend/core/__init__.py` | 原 Core 包初始化 |
| `src/core/cubemap.py` | `python-backend/src/sky_backend/core/cubemap.py` | 六面基/UV/合成/ZIP 前接缝检查 |
| `src/core/equirectangular.py` | `python-backend/src/sky_backend/core/equirectangular.py` | 2:1 全景投影 |
| `src/core/image_adjust.py` | `python-backend/src/sky_backend/core/image_adjust.py` | 比例裁剪/拉伸（无 Qt） |
| `src/core/image_detector.py` | `python-backend/src/sky_backend/core/image_detector.py` | 类型检测 |
| `src/core/image_loader.py` | `python-backend/src/sky_backend/core/image_loader.py` | 加载/EXIF/尺寸校验 |
| `src/core/optifine_converter.py` | `python-backend/src/sky_backend/core/optifine_converter.py` | 转换入口/properties |
| `src/core/pack_builder.py` | `python-backend/src/sky_backend/core/pack_builder.py` | 资源包/ZIP/CTS |
| `src/models/settings.py` 等 | `python-backend/src/sky_backend/models/settings.py` 等 | 常量与 dataclass |
| `src/utils/image_utils.py` 等 | `python-backend/src/sky_backend/utils/image_utils.py` 等 | 图像工具/校验 |

算法内容未改；唯一源码编辑是把绝对导入改为相对导入（9 个文件），并修复两处原包内引用：
- `core/pack_builder.py:460` 函数内 `from core.cubemap` → `from .cubemap`；
- `errors.py` 顶层 `from ..utils.image_utils` → `from .utils.image_utils`。

## 3. 兼容 shim 与新增后端

### 兼容 shim（`src/` 保留）

- `src/core/__init__.py`：静态导入 7 个 `sky_backend.core.*` 子模块，并同时注册到 `sys.modules["core.<name>"]` 与包属性；
- `src/models/__init__.py`：`from sky_backend.models import *` + `settings` 子模块别名；
- `src/utils/__init__.py`：`image_utils`、`validation` 别名。

验证：`import core.cubemap is sky_backend.core.cubemap → True`。

### 新增后端文件

```text
python-backend/
  pyproject.toml                       # sky-backend 0.1.0（Pillow/numpy）
  README.md                            # 结构 / 安装 / CLI 示例 / 服务 API
  src/sky_backend/
    __init__.py                        # __version__ = "0.1.0"
    __main__.py                        # python -m sky_backend
    errors.py                          # BackendError + 错误码 + 中文错误翻译
    cli.py                             # health/inspect/convert/plan/build/export-cts/adjust
    core/  models/  utils/             # 迁移后的原业务代码（无 Qt）
    services/
      __init__.py                      # 统一门面导出
      results.py                       # Inspect/Convert/PackPlan/Pack/CtsExport/Adjust 结果 dataclass
      inspect.py                       # 路径 → 检测结果
      convert.py                       # 路径 → sky.png + cubemap/*.png（face_size 白名单校验）
      pack.py                          # plan/build/export-cts（ZIP-only、1.8.9 legacy、CTS 命名）
      adjust.py                        # suggested_crop / crop_to_file / stretch_to_file / target_size_for_aspect
  tests/
    conftest.py  backend_images.py     # 测试图片生成（已更名避免与旧 tests/helpers.py 冲突）
    test_services.py                   # 13
    test_cli.py                        # 4（子进程真实 CLI）
    test_no_qt.py                      # 2（MetaPathFinder 屏蔽 Qt）
```

### 服务层 API（路径输入 / 结构化输出）

```python
inspect_image(path) -> InspectResult
convert_to_directory(source, output_dir, *, kind=None, face_size=1024,
                     write_sky=True, write_faces=True, progress=None) -> ConvertResult
plan_pack_from_file(source, output_root, *, kind=None, face_size=1024, **pack_opts) -> PackPlanResult
build_pack_from_file(source, output_root, *, kind=None, face_size=1024, **pack_opts) -> PackResult
export_cts_faces_from_file(source, output_dir, *, kind=None, face_size=1024,
                           source_stem="") -> CtsExportResult
suggested_crop(width, height, aspect) -> dict
crop_to_file(source, output, box, *, target_size=None, allow_upscale=False) -> AdjustResult
stretch_to_file(source, output, target_size) -> AdjustResult
target_size_for_aspect(aspect, face_size) -> dict
```

## 4. CLI smoke（精确记录）

命令模板（Windows PowerShell）：

```powershell
$env:PYTHONPATH = "python-backend\src"
.venv\Scripts\python.exe -m sky_backend health
```

完整 smoke 脚本（临时文件，不随仓库交付）依次执行并校验 14 项，全部 PASS：

| 步骤 | 命令（摘要） | 观察结果 |
| --- | --- | --- |
| health | `-m sky_backend health` | 单行 JSON，`qt_required=false` |
| inspect | `inspect -i pano.png` | `equirectangular`，1024×512 |
| convert | `convert -i pano.png -o out --face-size 256` | `sky.png` + `cubemap/{bottom,top,east,south,west,north}.png`，接缝 99.66 |
| plan | `plan -i pano.png -o packs --face-size 256` | 未落盘；`zip_only=true`；预计 397,475 B |
| build（默认 ZIP） | `build -i pano.png -o packs --face-size 256 --pack-name SmokePack` | `SmokePack.zip` 220,478 B；源目录已清理；10 条目含 `assets/minecraft/optifine/sky/world0/sky0.png` |
| build（1.8.9） | `build ... --mc-version 1.8.9` | `pack_format=1`；`mcpatcher/sky/world0/sky1.png`；`source=./sky1.png` |
| export-cts | `export-cts ... --source-stem cloud1` | 六面命名 `bottom/top/back/left/front/right`，文件名 `cloud1_<name>.png` |
| adjust（crop） | `adjust -i pano.png -o crop.png --mode crop --box 0,0,512,256` | 输出裁剪图 |
| adjust（stretch） | `adjust ... --mode stretch --target 768x512 --allow-upscale` | 输出拉伸图 |
| 错误路径 | `inspect -i nope.png` | 退出码 2，`{"ok":false,"error":{"code":"FILE_NOT_FOUND"}}` |

## 5. GUI 兼容性验证（证明旧应用仍可用）

```powershell
$env:QT_QPA_PLATFORM='offscreen'
$env:QTWEBENGINE_CHROMIUM_FLAGS='--disable-gpu --no-sandbox --disable-software-rasterizer'
.venv\Scripts\python.exe -u %TEMP%\mcsky_p1_gui_smoke.py
```

结果：`shim identity: cubemap=True settings=True`、`GUI smoke title = 'MC 天空材质包工具 v1.4.0' -> PASS`、`proc_exit=0`。stderr 的 WebEngine GPU 告警是 offscreen 无 GPU 的预期输出。

## 6. 测试与构建检查

| 命令 | 结果 |
| --- | --- |
| `.venv\Scripts\python.exe -m pytest -q` | **129 passed in 12.98s**（首次全量运行：13 failed → 修复 helpers 重名/广播/face_size 校验后全绿） |
| `.venv\Scripts\python.exe -m compileall -q src python-backend\src` | exit 0 |
| GUI smoke（见 §5） | PASS，proc_exit=0 |
| CLI smoke（见 §4） | 14/14 PASS |

未运行：`pyinstaller` 重建（改动仅新增 backend 包与 shim，打包产物体积会增大；Phase 8 前重建一次即可）、Tauri/前端（不属于 Phase 1）。

## 7. 行为保持与差异

保持不变（旧测试逐项覆盖）：六面顺序与朝向、全景 u/v 约定、模板网格旋转、普通图片 1-6 映射、超采样策略、OptiFine 现代/1.8.9 legacy 路径与文件名、`sky0.properties`/`sky1.properties` 内容、ZIP 条目与 `pack.mcmeta`、CTS 六面命名、ZIP-only 清理语义。

迁移期新增（仅 backend，不影响旧 GUI）：`convert_to_directory` 输出 `sky.png` + `cubemap/<face>.png`（旧 GUI 仍走自己的临时目录路径，未改动）；服务层对 `face_size` 施加 `(256, 512, 1024, 2048)` 白名单（Core 本身仍支持任意 ≤8192，旧 GUI 行为不变）。

## 8. 已知限制与风险

1. **双导入路径并存**：迁移期 `sys.path` 同时包含 `python-backend/src` 与 `src`；旧代码用 shim，新代码用 `sky_backend.*`。Phase 3 后应统一到 `sky_backend.*`。
2. **无取消/节流**：Core 只有进度回调，无取消令牌；`convert_to_directory` 直接透传。协议阶段需实现协作式取消与进度节流。
3. **PyInstaller spec 已加入 backend pathex**，但未重建验证；`assets`/QtWebEngine 体积不变。
4. **旧 GUI 仍捆入 backend 包**：打包体积增加（backend 源文件仅 ~120 KB，可忽略）。
5. **`convert_image` 仍接受内存 `PIL.Image`**：Core 保持原 API（避免重写），服务层负责路径化；后续协议阶段禁止图像字节走 JSON 的约束在服务层落实。
6. **进度/日志**：CLI 进度写 stderr，stdout 单行 JSON 已由测试守护；Sidecar 常驻模式（多 task、并发）尚未实现。

## 9. 建议下一步（等待 owner 审核后再做）

- Gate B 审核通过后进入 **Task 02 — Backend protocol**：定义 JSON Lines 信封、错误码表、请求/任务 ID、进度节流、协作式取消、shutdown 与崩溃重启策略，并补 malformed message / 并发 / 取消测试。
- 建议同时把 `src/` 的 shim 标记为迁移期过渡层，写入 `docs/ai/01-architecture.md`（已在本轮补充现状）。

## 10. 命令与产物清单

```text
<项目根>
├─ python-backend/                # 新增：无 Qt 后端（core/models/utils 迁移 + services + CLI + tests）
├─ src/
│  ├─ main.py                     # 修改：加入 python-backend/src 到 sys.path
│  ├─ core/__init__.py            # 新增 shim
│  ├─ models/__init__.py          # 新增 shim
│  └─ utils/__init__.py           # 新增 shim
├─ tests/conftest.py              # 修改：加入 python-backend/src 到 sys.path
├─ pyproject.toml                 # 修改：testpaths 覆盖两套测试、pythonpath 含 backend/src
├─ mcsky.spec                     # 修改：pathex 含 backend/src
└─ reports/refactor/phase-1-report.md  # 本文件
```

`.agents/notes/implemented/architecture/2026-12-07-python-core-extraction.md` 记录本次决策与被否方案。
