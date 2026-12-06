# Agent Note: Python JSON Lines 协议（Sidecar v1）

Status: implemented

## Problem

Phase 1 把图像处理逻辑抽成了无 Qt 的 `sky_backend`，但进程边界仍是「CLI 单次调用、一次一条
JSON」。Tauri 需要长时间驻留、可并行、可取消、可汇报进度的后端：必须先把 Python 侧的协议
契约定下来，否则 Rust 侧无法可靠实现进程管理、事件转发和错误处理。

## Decision

在 `python-backend/src/sky_backend/protocol/` 实现版本化 JSON Lines 协议 v1，由
`python -m sky_backend serve` 提供：

- stdin/stdout 每行一个 JSON；stdout 只允许协议消息，日志走 stderr；行长上限 1 MiB。
- 信封为 request / event / response（错误用 `ok:false` + `error{code,message,details}`）；
  `protocol_version=1`；`request_id` 在飞行中必须唯一，`task_id` 可由调用方指定或推导。
- 9 个方法：`health`、`inspect_image`、`convert_image`、`adjust_image`、`plan_pack`、
  `build_pack`、`export_faces`、`cancel_task`、`shutdown`。长任务（convert/adjust/plan/build/
  export）在 `ThreadPoolExecutor` 上执行，按阶段（convert/pack/faces/adjust）发单调 0–100 的
  `progress` 事件。
- 严格参数校验：拒绝未知参数、`face_size` 白名单、`kind` 枚举、crop box 四整数约束、
  `sky` 字段白名单；错误码区分协议错误与业务错误，任务级错误在响应顶层带 `task_id`。
- 取消是协作式的（进度回调检查点）；`shutdown` 取消全部任务、等待 worker、返回后退出 0；
  重复 request_id 返回 `DUPLICATE_REQUEST_ID` 而不是合并。
- 服务层不加算法逻辑，只做「路径 → 落盘 → 结构化输出」；算法仍集中在 `core/*`。

## Alternatives considered

1. **直接上 gRPC / HTTP 本地服务**：需要额外依赖（grpcio/uvicorn）与端口管理，Windows 防火墙
   与打包复杂度上升；Sidecar 场景 stdout 管道已足够，且 Tauri 官方对 sidecar 的 stdout 事件
   转发支持最直接。被否决。
2. **jsonrpc 2.0**：规范完整，但 request/notification/response 语义与我们的 task 取消、进度
   事件模型并不完全对齐；需要额外做协议版本与错误码映射，收益有限。采用更小的自定义信封，
   保留版本号与稳定错误码以便后续演进。
3. **一次性 CLI + 每次进程启动**：每次转换重启 Python 进程，导入 numpy/Pillow 与加载资源造成
   数百毫秒级开销，且无法支持取消与进度。仅保留为脚本入口（`sky_backend` 单次命令）。
4. **在 Rust 侧重写算法**：违反「默认不重写算法」的迁移原则，且失去 110 个已有测试保护。

## Consequences

收益：Rust/Tauri 侧有稳定契约可对接；协议测试（16 个）覆盖畸形输入、版本、未知方法、参数、
重复 ID、取消、关闭、并发与 stdout 纯净性；业务错误码不再被折叠成 `INTERNAL_ERROR`；取消与
优雅关闭有确定行为。

代价：多了一层信封与参数校验的维护成本；协议尚未做鉴权（本地 stdio 信任边界内）；
进程崩溃/孤儿恢复、心跳与重启策略留给 Task 03（Rust 侧）；取消粒度受限于算法进度检查点；
协议 v1 尚未冻结，若后续调整需升级 `protocol_version` 并保留兼容策略。
