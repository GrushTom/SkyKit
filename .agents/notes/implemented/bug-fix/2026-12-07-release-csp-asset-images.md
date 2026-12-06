# Agent Note: 安装版资产图片被 CSP 拦截

Status: implemented

## Problem

0.5.0 安装版（生产构建）中，导入图片后左侧缩略图与中间预览均显示破图，生成天空包后的六面贴图与天空贴图同样无法显示；开发模式（`pnpm tauri dev`）却一切正常。用户截图显示 `img` 的 alt 文本「已导入的原始图片」「原始图片预览」被渲染，说明 `<img>` 存在但资源加载失败。

## Decision

生产构建由 `apps/desktop/src-tauri/tauri.conf.json` 的 `app.security.csp` 注入 CSP，而 Windows 上 `tauri::convertFileSrc` 的 asset 协议生成 `http://asset.localhost/<encoded-path>` URL。原 CSP 为

```
default-src 'self'; img-src 'self' asset: data:; style-src 'self' 'unsafe-inline'; script-src 'self'
```

`img-src` 只允许 `asset:` scheme，不含 `http://asset.localhost`，因此所有经 asset 协议加载的图片被拦截；开发模式不注入 CSP，所以看不出问题。

现在 `img-src` 增加 `http://asset.localhost`，并按 Tauri 2 的 IPC 需求把 `connect-src` 改为 `'self' ipc: http://ipc.localhost`，保持 `default-src`/`style-src`/`script-src` 不变：

```
default-src 'self'; img-src 'self' asset: http://asset.localhost data: blob:;
style-src 'self' 'unsafe-inline'; script-src 'self';
connect-src 'self' ipc: http://ipc.localhost
```

同时把 `apps/desktop/_verify_asset_csp.mjs`（临时验证脚本，已删除）用于 release 构建的 CDP 验证：通过窗口配置临时加入 `additionalBrowserArgs: "--remote-debugging-port=9223"` 生成诊断构建，用 Playwright 连接后调用 `allow_asset_path` + `convertFileSrc` 校验原图加载（6144×4096 ok），再调用 `convert_image` 校验 `sky.png`（768×512）与 `cubemap/east.png`（256×256）可加载，且 `cspViolations=[]`。验证后移除该诊断字段并重打最终 0.5.1 安装包。

额外的产品化改动同批完成：生产构建隐藏「运行状态 / 组件库」开发页签（`showDevPages = import.meta.env.DEV`），副标题、页脚、状态栏标签改为产品文案，版本徽章由 `vite.config.ts` 注入 `__APP_VERSION__`。

## Alternatives considered

- 只加 `asset:` 并保留原 CSP：Windows 上 asset 协议走 `http://asset.localhost`，仅允许 scheme 不足以放行该 URL（Windows 上 `asset://localhost` 的别名机制不适用），实测仍被拦截。
- 把图片转成 Base64/data URL 显示：违反仓库约束「禁止通过 JSON 传大图/大 Base64」，且 6144×4096 图片体积过大。
- 用自定义协议或 Tauri 内置 `convertFileSrc` 以外的方案：改动面大，且 `convertFileSrc` 是既定实现与测试覆盖点。
- 仅在 Windows 使用 `https://asset.localhost`：CSP 白名单仍需要显式列出，且不解决跨平台差异，收益低。

## Consequences

- 修复安装版核心可用性缺陷：导入、2D/3D 预览、生成贴图全部恢复正常；CSP 仍保持最小放行（仅新增 asset 主机与 IPC scheme）。
- CDP 诊断流程依赖临时改动 `additionalBrowserArgs`，无法在最终安装包中直接自动化验证；最终安装包只做了进程级与资源哈希/字符串校验（已确认安装版 exe 内含 `asset.localhost` CSP 且不含开发页签文案）。
- 生产界面不再暴露开发页签与内部进程名/版本号，减少用户困惑；开发模式仍可访问「运行状态 / 组件库」。
- 后续若更换 Tauri/wry 版本，需要重新确认 asset 协议 URL 形态与 CSP 放行规则。
