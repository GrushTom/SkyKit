# Agent Note: 项目库首屏、素材保存与应用内更新

Status: implemented

## Problem

需求方要求 0.5.8 增加两项桌面能力（先在本地实现）：

1. 软件内检测更新：用户点击按钮检查是否为最新版，可选择自动或手动更新；更新直接从 GitHub
   Release 拉取安装包到本地安装；非最新版时显示最新 Release 内容。
2. 素材保存与项目库：允许用户通过快捷键快速保存或手动保存到本地，并且打开应用时先显示项目库
   （参考 AThumbNail 的项目库首屏：横幅、保存位置设置、项目卡片网格）。

约束：版本号归为 0.5.8，只在本地执行，不推送、不发布 Release；不得触碰 Python 算法、Sidecar
协议与资源包导出格式（AGENTS.md §2.1 UI 改动红线）。

## Decision（现在时）

### Rust 桌面层

- `apps/desktop/src-tauri/src/projects.rs`：项目库读写。
  - 项目根目录记录于 `%LOCALAPPDATA%\com.grushtom.skykit\projects-settings.json`，默认
    `%LOCALAPPDATA%\com.grushtom.skykit\projects`；切换保存位置只写设置，不移动已有项目。
  - 每个项目是独立文件夹 `<root>/<project-id>/`：`project.json + cover.* + assets/*`。
    `project.json` 内只存相对路径，读取时由 Rust 还原绝对路径，使整个项目文件夹可迁移。
  - 保存时把工作区状态引用的素材（原图、换色/裁剪/图层合成产物、图层图）复制为项目内
    `assets/*` 副本，并把状态中的路径改写成副本路径；不删除工作目录，也不移动旧项目。
  - 删除移入 `<root>/.trash/`，可恢复、彻底删除或清空回收站；支持按 `project.json` 复制项目。
  - 命令：`project_root_get / project_root_set / project_list / project_get / project_save /
    project_delete / project_duplicate / project_trash_list / project_restore / project_purge /
    project_trash_empty`。
- `apps/desktop/src-tauri/src/update.rs`：应用内更新。
  - `update_check`：通过系统 `curl.exe` 请求固定仓库 `GrushTom/SkyKit` 的
    `releases/latest`，比较版本号、挑选 `*-setup.exe` 资产；拒绝不在固定下载前缀下的 URL。
  - `update_download`：`curl.exe` 下载到 `%LOCALAPPDATA%\com.grushtom.skykit\updates\`，校验
    文件名白名单，进度通过 `update-progress` 事件（`downloaded/total/percent`）汇报。
  - `update_install`：只允许执行更新目录内文件；用辅助 `cmd` 延迟 2 秒静默运行
    `<installer> /S` 并重新拉起当前可执行文件，然后退出当前进程。
  - 版本解析与 Release 评估、资产选择为纯函数并配有单元测试。

### 前端

- `src/lib/desktop.ts`：Tauri 命令封装与类型（`ProjectSummary / ProjectDocument /
  SaveProjectRequest / UpdateInfo / UpdateProgress`）；浏览器预览模式下读取返回空、写操作抛出
  明确中文错误。
- `src/features/projects/store.ts` + `LibraryPage.tsx` + `NewProjectDialog.tsx` +
  `TrashDialog.tsx`：项目库状态与界面。
  - 启动默认页面由 `workspace` 改为 `library`，标题栏标签组新增「项目库」。
  - 顶部渐变横幅（标题、说明、新建项目 / 刷新、版本号徽章）；保存位置设置条
    （仅存本机、选择文件夹、切换不移动旧项目）；标题行「我的项目」计数、搜索框、排序
    （最近编辑 / 名称 / 最早创建）、回收站入口；项目卡片网格（天空缩略图）、当前标记、复制 / 删除。
  - 「新建项目」对话框填写名称与画布比例，创建工作区并切到「工作台」。
  - 保存：`Ctrl+S` 全局快捷键与标题栏「保存」按钮触发 `saveProject()`；保存状态写入
    `saveStatus/saveMessage`，App 顶部 Toast（成功主色 / 失败 destructive）短暂提示。
  - 未保存保护（2026-12-23 追加）：`workspaceSignature` 对工作区导出快照做 JSON 签名，项目 store 订阅工作区变化维护 `dirty/hasUnsavedChanges`；标题栏显示「未保存」徽标。已打开 / 已首次保存的项目记录 `baselineSignature`。后续改动采用**事件驱动的静默自动保存**（`requestAutoSave`，不使用定时器）：图层编辑在历史记录更新（`layerHistory` / `historyIndex` 变化，含新增步骤、撤销、重做）时触发；导入、图层应用等离散状态变化触发；普通设置项在 `bindAutoSaveEvents` 监听的 UI 提交事件（`click` / `change` / `focusout`）后触发；微任务合并同一事件内多次变更，静默保存跳过项目列表刷新，失败保留未保存状态。Tauri `onCloseRequested` 拦截有未保存改动的关闭，弹出 `UnsavedChangesDialog`（取消 / 不保存需确认 / 保存并退出），窗口关闭权限补齐 `core:window:allow-destroy`。`projects/store.test.ts` 覆盖未保存新项目不自动保存、拖拽中间态不保存而历史记录更新触发、撤销/重做触发、离散导入触发、普通设置项在提交事件后触发、新建项目重置脏状态。
- `src/features/update/store.ts` + `UpdateDialog.tsx`：
  - 更新方式「手动更新 / 自动检查」持久化到 `localStorage["skykit-update-mode"]`（默认手动）；
    手动模式仅在按钮/对话框触发时访问 GitHub，自动模式启动时检查一次且只在发现新版时弹窗。
  - 对话框展示当前版本、更新方式切换、说明、检查结果四态（未检查 / 检查中 / 已是最新 /
    发现新版本）；发现新版时展示 Release 标题、版本号、发布时间、正文，支持下载（进度条）、
    取消、安装并重启；错误显示可读中文。
  - 标题栏新增更新按钮（`data-tour="update-check"`）与保存按钮。
- `docs/SKYKIT_UI_SPEC.md.md` 新增 §11「项目库、保存与软件内更新规范」，验收清单顺延为 §12
  并补充对应条目；`AGENTS.md §2.1` 引用同步为第 12 节。README、项目结构、Tauri 命令清单与
  持久化说明同步更新。

## Alternatives considered

- **用 `reqwest` 发 GitHub 请求**：`Cargo.lock` 中虽有传递依赖 `reqwest`，但没有 rustls /
  native-tls 等 TLS 栈；为一次 JSON 请求与一个安装包下载引入 TLS 依赖不划算。Windows 10+ 自带
  `curl.exe`，复用系统工具零新依赖、无编译负担。
- **用 `tauri-plugin-updater`**：需要远端 `latest.json`、签名公私钥与额外发布流程，且当前是
  「本地先做、不发布；发布后才可从 GitHub 拉更新包」的形态，插件无法在发布前验证；自研命令
  更贴合现有 `gh release` + NSIS 资产流程。
- **项目直接存进 localStorage**：无法保存图片素材副本，也无法让用户自由选择项目保存目录；
  采用 Rust 文件夹项目 + 相对路径 `project.json`。
- **启动时总是自动检查更新**：会在未获用户确认时访问 GitHub；默认手动，自动模式由用户显式
  切换并持久化。

## Consequences

- 收益：应用有完整的本地项目库（可迁移、可回收站恢复、素材副本不丢），项目库首屏与保存状态
  清晰；应用内可检查 GitHub Release、展示更新说明并下载安装新版，手动/自动更新方式可配置。
- 代价：项目保存会复制素材副本，占用额外磁盘；更新依赖 `curl.exe` 与 NSIS 静默安装，仅支持
  Windows；更新安装会关闭并重启应用；`project.json` 字段与前端 `WorkspaceSnapshot` 结构需要
  同步演进（已通过 `rewrites_state_and_history_layer_paths` 单元测试锁定路径改写行为）。
- 追加收益/代价：未保存退出提示避免误关丢失编辑；自动保存仅在项目已落盘后生效，避免在用户未选定保存位置前偷偷写文件。事件驱动自动保存避免了拖拽等连续操作期间的定时检测与重复落盘；代价是新增离散状态字段或新的设置控件时必须同步接入触发路径（历史记录字段、`EVENT_TRIGGER_KEYS` 或 UI 提交事件），否则改动只标记未保存、需手动保存或退出时确认；签名计算随工作区状态变化运行、退出判断与保存共用同一快照导出逻辑，需保持 `WorkspaceSnapshot` 字段与项目文档同步。
- 限制：0.5.8 本地版本尚未发布到 GitHub，更新检查会以已发布的 0.5.7 为最新版本，因此当前构建
  会显示「已是最新」；发布 0.5.8 后新用户才会收到更新提示。更新包未做数字签名 / 校验和验证，
  依赖 GitHub HTTPS 与固定下载路径白名单。
