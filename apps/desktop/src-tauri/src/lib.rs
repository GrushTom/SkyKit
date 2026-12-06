//! Tauri 2 桌面外壳（Task 02 + Task 03）。
//!
//! - 暴露 `health` / `backend_status` / `backend_start` / `backend_restart` / `backend_stop` /
//!   `backend_request` / `cancel_task` 命令。
//! - Python Sidecar 的进程管理与 JSON Lines 协议路由在 [`backend`] 模块；Rust 侧不承载任何
//!   图像处理业务逻辑（见 AGENTS.md 第 2 节）。
//! - 应用退出时统一关闭 Sidecar，避免孤儿进程。

mod backend;

use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::{Manager, State};

use crate::backend::{BackendManager, BackendStatus, TauriEventSink};

const APP_NAME: &str = "MC 天空材质包工具";
const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct HealthInfo {
    app_name: String,
    app_version: String,
    tauri_version: String,
    /// `ready` | `not-configured` | `error`
    backend: String,
    backend_version: Option<String>,
    protocol_version: Option<u32>,
    methods: Vec<String>,
    pid: Option<u32>,
}

#[derive(Serialize)]
struct HealthEnvelope {
    ok: bool,
    message: String,
    info: HealthInfo,
}

fn envelope(ok: bool, message: impl Into<String>, status: &BackendStatus, backend: &str) -> HealthEnvelope {
    HealthEnvelope {
        ok,
        message: message.into(),
        info: HealthInfo {
            app_name: APP_NAME.to_string(),
            app_version: APP_VERSION.to_string(),
            tauri_version: tauri::VERSION.to_string(),
            backend: backend.to_string(),
            backend_version: status.version.clone(),
            protocol_version: status.protocol_version,
            methods: status.methods.clone(),
            pid: status.pid,
        },
    }
}

/// 健康检查：懒启动后端，并在同一次调用里完成协议握手。
#[tauri::command]
fn health(manager: State<'_, Arc<BackendManager>>) -> Result<HealthEnvelope, String> {
    match manager.ensure_started() {
        Ok(status) if status.state == "ready" => Ok(envelope(
            true,
            status.message.clone(),
            &status,
            "ready",
        )),
        Ok(status) => Ok(envelope(
            false,
            status.message.clone(),
            &status,
            "error",
        )),
        Err(err) => {
            let status = manager.status();
            let mut response = envelope(false, err.clone(), &status, "error");
            response.message = err;
            Ok(response)
        }
    }
}

#[tauri::command]
fn backend_status(manager: State<'_, Arc<BackendManager>>) -> BackendStatus {
    manager.status()
}

#[tauri::command]
fn backend_start(manager: State<'_, Arc<BackendManager>>) -> Result<BackendStatus, String> {
    manager.start()
}

#[tauri::command]
fn backend_restart(manager: State<'_, Arc<BackendManager>>) -> Result<BackendStatus, String> {
    manager.stop()?;
    manager.start()
}

#[tauri::command]
fn backend_stop(manager: State<'_, Arc<BackendManager>>) -> Result<BackendStatus, String> {
    manager.stop()?;
    Ok(manager.status())
}

/// 通用请求入口：供 Task 04+ 的前端服务层调用，也便于手工排障。
#[tauri::command]
fn backend_request(
    manager: State<'_, Arc<BackendManager>>,
    method: String,
    params: Option<Value>,
    timeout_ms: Option<u64>,
) -> Result<Value, String> {
    if method.trim().is_empty() {
        return Err("method 不能为空".to_string());
    }
    manager.ensure_started()?;
    let timeout = timeout_ms
        .map(Duration::from_millis)
        .unwrap_or_else(|| manager.request_timeout());
    manager.request(&method, params.unwrap_or_else(|| serde_json::json!({})), timeout)
}

#[tauri::command]
fn cancel_task(manager: State<'_, Arc<BackendManager>>, task_id: String) -> Result<Value, String> {
    if task_id.trim().is_empty() {
        return Err("task_id 不能为空".to_string());
    }
    manager.ensure_started()?;
    manager.request(
        "cancel_task",
        serde_json::json!({ "task_id": task_id }),
        Duration::from_secs(10),
    )
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let sink = Arc::new(TauriEventSink::new(app.handle().clone()));
            app.manage(Arc::new(BackendManager::new(sink)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            health,
            backend_status,
            backend_start,
            backend_restart,
            backend_stop,
            backend_request,
            cancel_task
        ])
        .build(tauri::generate_context!())
        .expect("Tauri 应用启动失败")
        .run(|app_handle, event| {
            if matches!(
                event,
                tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit
            ) {
                if let Some(manager) = app_handle.try_state::<Arc<BackendManager>>() {
                    manager.stop_silent();
                }
            }
        });
}
