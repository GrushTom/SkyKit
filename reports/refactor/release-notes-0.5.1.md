# mcSky Overlay Maker 0.5.1 — 安装版修复发布说明

> 本次 0.5.1 是 0.5.0 的**安装版缺陷修复 + 界面产品化**更新。
> 转换算法、六面朝向、OptiFine 布局与导出结构保持不变。

## 修复

- **修复安装版导入图片后不显示、生成后六面/天空贴图破图**：生产构建会按 `tauri.conf.json` 注入 CSP，
  而 Windows 上 `convertFileSrc` 生成的是 `http://asset.localhost/...`，原 CSP 的 `img-src` 未包含该来源，
  导致图片被浏览器安全策略拦截。现已把 CSP 调整为：

  ```
  default-src 'self'; img-src 'self' asset: http://asset.localhost data: blob:;
  style-src 'self' 'unsafe-inline'; script-src 'self';
  connect-src 'self' ipc: http://ipc.localhost
  ```

  修复后导入图片、2D 预览、3D 预览贴图与生成的天空贴图均正常显示（已在 release 构建中通过 CDP 实测：
  原图 6144×4096、`sky.png` 768×512、`cubemap/east.png` 256×256 全部加载成功，CSP 违规数为 0）。

- **生产版隐藏开发界面**：安装版不再显示「运行状态 / 组件库」开发页签；标题栏副标题改为产品文案
  「立方体贴图 · 1.8.9 兼容 · CTS 六面导出」；状态栏显示「转换引擎」而非内部进程名，版本号与 PID 仅在开发模式显示。
- 版本号提升到 0.5.1（`apps/desktop/package.json`、`tauri.conf.json`、`Cargo.toml`）。

## 系统要求

- Windows 10 / 11（64 位）
- Microsoft Edge WebView2 Runtime（Windows 10/11 通常已自带）
- 支持 WebGL 的显卡驱动（3D 预览需要）

## 安装

1. 运行 `mcSky Overlay Maker_0.5.1_x64-setup.exe`（按用户安装，无需管理员权限）。
2. 默认安装到 `%LOCALAPPDATA%\mcSky Overlay Maker`。
3. 从开始菜单或安装目录启动「MC 天空材质包工具」。

## 卸载

设置 → 应用 → 「mcSky Overlay Maker」→ 卸载，或运行安装目录下的 `uninstall.exe`。
用户数据（`%LOCALAPPDATA%\com.grushtom.mcskyoverlaymaker`）不会被自动删除。

## 产物校验

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `mcSky Overlay Maker_0.5.1_x64-setup.exe` | 20,009,819 B | `907182811D5882E0F8065EBF6F454B889A3159E06E450DC1E5E36C96F089D440` |

## 已知问题 / 限制

- 安装包**未签名**：首次运行可能出现 SmartScreen 提示。
- 未提供自动更新；升级需重新安装新版本安装包。
- 单实例未强制：开发版与安装版同时运行会共享 WebView2 数据目录，可能异常退出；请一次只运行一个实例。
- 3D 预览需要可用的 WebGL 上下文；不可用时界面会提示并降级为 2D 视图。
- 跨版本覆盖安装、真正干净的 Windows 虚拟机、标准用户令牌与 WebView2 缺失路径暂未验证
  （详见 `reports/refactor/task-09-report.md` 第 6、9 节）。
