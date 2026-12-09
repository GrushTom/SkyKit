# Agent Note: 打包前强制同步 Python sidecar

Status: implemented

## Problem

`tauri.conf.json` 把 `apps/desktop/src-tauri/resources/backend/**/*` 打进安装包，但那个目录只是
`python-backend/dist/sky-backend` 的**手工拷贝**。0.5.5 首次发布时就漏了这一步：前端已经是新代码、
按钮也在，安装包里却是 12-08 的旧 sidecar，于是「随机出图」无论选哪个类型都返回
`未知方法：random_image_fetch`。构建本身是成功的（`pnpm tauri build` 通过、安装包正常生成），
所以 CI/眼睛都看不出问题——直到用户点按钮。

这类错配的代价不对称：sidecar 旧了会让全新功能整体失效，而且报错文案（unknown method）离真实原因
（打包漏拷）隔了两层，容易误判成「Python 侧没实现」。

## Decision（现在时）

把「同步 sidecar」做成构建管线的强制前置步骤，而不是文档里的一条注意事项：

- 新增 `apps/desktop/scripts/sync-sidecar.mjs`：删掉 `src-tauri/resources/backend` 后整目录复制
  `python-backend/dist/sky-backend`（onedir 产物必须连 `_internal` 一起拷，只拷 exe 会得到运行时崩溃）；
  dist 不存在时以非零码退出并打印 PyInstaller 命令。
- `tauri.conf.json` 的 `beforeBuildCommand` 改为 `node scripts/sync-sidecar.mjs && pnpm build`，
  因此 `pnpm tauri build`、`pnpm build:installer` 都无法绕过同步。
- `package.json` 增加 `sync:sidecar`（单独手动跑）与 `build:installer`（同步 + `tauri build`）。

## Alternatives considered

1. **只写进文档**（原来就是这样）：靠人记得，成本最低但已经证明会失败；发布包不可复现。
2. **把 `resources/backend` 纳入 git**：60 MB 的二进制进仓库，每次升级 sidecar 都是一次巨大的历史累积，
   且与「构建产物不入库」的既有约定冲突。
3. **在 `build.rs` 里复制**：Cargo 的构建脚本在 Rust 编译前执行，时机上可行，但一份 Node 脚本能被
   `pnpm sync:sidecar` 单独调用、也能在非 Rust 环境验证，比 bury 在 build.rs 里更好排查。
4. **让 Rust 直接从 `python-backend/dist` 读**：开发期方便，安装包没有这个路径，等于把开发布局泄漏到生产。

## Consequences

收益：安装包里的 sidecar 永远等于最近一次 PyInstaller 产物，`unknown method` 这类版本错配从机制上消失；
发布流程少一个必须靠记忆的步骤；`pnpm sync:sidecar` 可在打包前单独核验。

代价：构建要求 `python-backend/dist/sky-backend` 已存在（缺失时直接失败并提示命令，属于「早失败」而非回退）；
每次构建多一次 60 MB 的目录复制（约 1 秒）；`resources/backend` 仍是 git 忽略目录，别人 clone 后必须先构建 sidecar
才能打包桌面版——这一点由错误信息里的命令提示覆盖。
