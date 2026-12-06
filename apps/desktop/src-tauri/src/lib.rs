//! Tauri 2 桌面外壳（Task 02）。
//!
//! 本阶段只暴露一个只读的 `health` 命令，用于验证「窗口 → 命令 → 前端状态」链路。
//! Python Sidecar 的进程管理与 JSON Lines 协议桥接在 Task 03 实现；Rust 侧不承载任何
//! 图像处理业务逻辑（见 AGENTS.md 第 2 节）。

use serde::Serialize;

const APP_NAME: &str = "MC 天空材质包工具";
const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
/// 与 `python-backend/src/sky_backend/protocol/spec.py` 保持一致；Task 03 前尚未握手。
const PROTOCOL_VERSION: u32 = 1;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct HealthInfo {
    app_name: String,
    app_version: String,
    tauri_version: String,
    /// `connected` | `not-configured` | `unknown`
    backend: String,
    protocol_version: Option<u32>,
}

#[derive(Serialize)]
struct HealthEnvelope {
    ok: bool,
    message: String,
    info: HealthInfo,
}

#[tauri::command]
fn health() -> HealthEnvelope {
    HealthEnvelope {
        ok: true,
        message: "Tauri 外壳已启动；Python Sidecar 尚未接入（Task 03）。".to_string(),
        info: HealthInfo {
            app_name: APP_NAME.to_string(),
            app_version: APP_VERSION.to_string(),
            tauri_version: tauri::VERSION.to_string(),
            backend: "not-configured".to_string(),
            protocol_version: Some(PROTOCOL_VERSION),
        },
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![health])
        .run(tauri::generate_context!())
        .expect("Tauri 应用启动失败");
}
