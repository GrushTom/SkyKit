# Agent Note: 随机出图（Random Image API）

Status: implemented

## Problem

用户想把一张天空图做成资源包，第一步就得先有图。此前只能「自己找图 → 下载 → 拖进窗口」，而多数人手里没有合用的
2:1 全景。若在软件里直接给一个「随机出图」按钮，就少了一次跳出浏览器的手续。

难点不在 UI，而在于：图片来自第三方 HTTP 接口。谁去发请求、允许请求哪些地址、拿回来的格式不统一（AVIF/GIF）、
下载体积不可控、临时文件会越堆越多，这些都必须先定死，否则就是一个能拖垮主进程的远程输入口。

## Decision（现在时）

抓取放在 Python sidecar 里做，作为新的异步协议方法 `random_image_fetch`：

- **白名单图源**：只认 `sky_backend/services/random_image.py` 里的 `SOURCES`（alcy / uapis / zhuqiy / paugram），
  前端 `RANDOM_SOURCES` 与之一一对应。传入其它地址直接 `SOURCE_NOT_ALLOWED`，sidecar 不承担「通用下载器」的角色。
- **约束**：`MAX_DOWNLOAD_BYTES = 20 MiB`、`DOWNLOAD_TIMEOUT = 20 s`、带 UA；下载内容先过 Pillow 校验尺寸
  （复用 `MIN_IMAGE_SIZE/MAX_IMAGE_SIZE`），坏图不会落到磁盘上。
- **格式收敛**：PNG/JPG/WebP 直存，其它格式（目前实测会拿到 AVIF）转成 PNG。这样 `core/image_loader.py` 的
  `.png/.jpg/.jpeg/.webp` 白名单不需要动，后续转换链路一行不改。
- **落盘与清理**：`<工作目录>/random/` 下保留最近 `24` 个文件，超出按 mtime 删旧文件。
- **注册**：方法同时登记进 `protocol/spec.py` 的 `METHODS` 与 `ASYNC_METHODS`，`server.py` 的 stage 表加
  `"random_image_fetch": "random"`，`health` 回报 `random_image_sources` 供前端校验图源是否对齐。
- **前端语义**：`drawRandomImage` 从当前 `sourceIndex` 起顺序试源，成功则推进下标并 `allowAssetPath` + `toAssetUrl`；
  全部失败才抛错并保留逐源失败文案。`acceptRandomImage` 只调用既有 `importPath(pick.path)`，因此「就这张」之后
  的识别、转换、预览、打包全部走原有流程——用户仍然决定下一步做什么。

### 追加（0.5.5）：按类型出图

四个图源各自支持的类型并不相同，而且**参数语义完全不一样**：t.alcy.cc 用路径段（`/fj` `/pc` `/bd` …），
uapis.cn 用 `?category=`，rimg.zhuqiy.top 只认 `?type=pc|mb`（其它值静默回退 pc），api.paugram.com 只有
1920×1080 白底动漫壁纸、没有分类参数。把「类型」直接做成四个参数会泄漏实现差异，因此：

- **统一 7 个类型**：`landscape` / `pc` / `anime` / `ai` / `mobile` / `white` / `random`（风景 / 电脑横图 / 动漫 /
  AI 绘画 / 竖图 / 白底素材 / 不限），默认 **风景**——做天空最贴切，也让首屏结果稳定。
- **每个图源声明自己能服务哪些类型**（`RandomSource.variants`），没有就跳过，绝不把 `/moe` 当成竖图凑数。
  `random_image_fetch` 新增可选参数 `category`；未知类型 `INVALID_ARGUMENT`，该源不支持则 `SOURCE_NOT_ALLOWED`
  并在 `details.supported` 列出真正支持的源。
- **`health` 直接回报能力矩阵**（`random_image_categories`：类型 → 支持它的源），前端下拉与 sidecar 永远同源。
- **UI**：「随机出图」按钮右侧加一个 104px 的类型下拉，和对话框内的下拉共享同一份 store 状态；在对话框里改类型
  会立刻按新类型重抽。

## Alternatives considered

1. **前端 `fetch` 直连**：最省事，但 WebView 受 CORS 限制，几个图源都不带 `Access-Control-Allow-Origin`，
   实测直接失败；退而求其次用 `<img>` 加载又拿不到字节，无法交给导入流程。
2. **Rust 侧用 `reqwest` 抓取**：可行，但要为一次性功能引入 HTTP 栈 + TLS 依赖，并且下载结果还得跨进程回传给
   Python 做校验，等于把一条直线拆成两跳。sidecar 本来就有任务/事件模型和图片校验，放在这里最短。
3. **用系统「另存为」让用户自己下载**：等于没做这个功能。
4. **只用一个图源**：单点故障。四个源里任一挂掉时自动顺延，代价只是多一次失败记录。
5. **照搬每个源的原生参数**（如 `?category=pc_wallpaper`）：实现最省，但下拉里会出现九个近义项、还得解释哪一项
   在哪个源里无效；用户要的是「我要什么样的图」，不是某个站的参数表。
6. **在图源列表里按类型选源**（不做类型，让用户直接选「白底」= alcy）：能省掉一层映射，但一旦某个源挂了，
   同一类型就没有替补，而且下拉会变成「源 × 类型」的笛卡尔积。

## Consequences

收益：用户零跳转拿到可用素材；图源可集中审计与增删；格式差异被吸收在边界上，算法与导出链路零改动；
`health` 暴露图源清单，前端配置漂移会被测试和 UI 同时发现。

代价与风险：这是一条真实的外网出口，第三方图源可能返回成人向或不相关的图（因此「就这张」不做自动导入，用户必须
确认）；图源 URL 或返回格式随时可能变化，需要靠 `test_random_image.py` 的本地假服务器守住语义，真实源只能靠人工
抽查；`random/` 目录会留下最多 24 张临时图，用户删除工作目录即可清理。
