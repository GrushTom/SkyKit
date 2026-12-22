//! Tauri 2 桌面外壳（Task 02 + Task 03）。
//!
//! - 暴露 `health` / `backend_status` / `backend_start` / `backend_restart` / `backend_stop` /
//!   `backend_request` / `cancel_task` 命令。
//! - Python Sidecar 的进程管理与 JSON Lines 协议路由在 [`backend`] 模块；Rust 侧不承载任何
//!   图像处理业务逻辑（见 AGENTS.md 第 2 节）。
//! - 应用退出时统一关闭 Sidecar，避免孤儿进程。

mod backend;
mod fonts;
mod projects;
mod update;

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::{Manager, State};

use crate::backend::{BackendManager, BackendStatus, TauriEventSink};

const APP_NAME: &str = "SkyKit";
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
async fn health(manager: State<'_, Arc<BackendManager>>) -> Result<HealthEnvelope, String> {
    let manager = manager.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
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
    })
    .await
    .map_err(|err| format!("健康检查线程异常：{err}"))?
}

#[tauri::command]
fn backend_status(manager: State<'_, Arc<BackendManager>>) -> BackendStatus {
    manager.status()
}

#[tauri::command]
async fn backend_start(manager: State<'_, Arc<BackendManager>>) -> Result<BackendStatus, String> {
    let manager = manager.inner().clone();
    tauri::async_runtime::spawn_blocking(move || manager.start())
        .await
        .map_err(|err| format!("启动线程异常：{err}"))?
}

#[tauri::command]
async fn backend_restart(manager: State<'_, Arc<BackendManager>>) -> Result<BackendStatus, String> {
    let manager = manager.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        manager.stop()?;
        manager.start()
    })
    .await
    .map_err(|err| format!("重启线程异常：{err}"))?
}

#[tauri::command]
async fn backend_stop(manager: State<'_, Arc<BackendManager>>) -> Result<BackendStatus, String> {
    let manager = manager.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        manager.stop()?;
        Ok(manager.status())
    })
    .await
    .map_err(|err| format!("停止线程异常：{err}"))?
}

/// 通用请求入口：供前端服务层调用，也便于手工排障。
///
/// `task_id` 由 UI 生成（任务型方法使用），使进度事件和取消请求在响应返回前即可关联。
#[tauri::command]
async fn backend_request(
    manager: State<'_, Arc<BackendManager>>,
    method: String,
    params: Option<Value>,
    timeout_ms: Option<u64>,
    task_id: Option<String>,
) -> Result<Value, String> {
    let manager = manager.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        if method.trim().is_empty() {
            return Err("method 不能为空".to_string());
        }
        manager.ensure_started()?;
        let timeout = timeout_ms
            .map(Duration::from_millis)
            .unwrap_or_else(|| manager.request_timeout());
        let params = params.unwrap_or_else(|| serde_json::json!({}));
        match task_id.as_deref().map(str::trim).filter(|value| !value.is_empty()) {
            Some(task_id) => manager.request_with_task(&method, params, timeout, task_id),
            None => manager.request(&method, params, timeout),
        }
    })
    .await
    .map_err(|err| format!("请求线程异常：{err}"))?
}

/// 返回应用本地数据目录下的稳定工作目录（用于转换输出与预览贴图）。
#[tauri::command]
fn prepare_work_dir(app: tauri::AppHandle) -> Result<String, String> {
    let base = app
        .path()
        .app_local_data_dir()
        .map_err(|err| format!("无法定位应用数据目录：{err}"))?;
    let dir = base.join("work");
    std::fs::create_dir_all(&dir).map_err(|err| format!("无法创建工作目录：{err}"))?;
    Ok(dir.to_string_lossy().into_owned())
}

/// 允许前端通过 `asset:` 协议读取某个已选中的本地文件（仅该文件）。
#[tauri::command]
fn allow_asset_path(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let file = PathBuf::from(&path);
    if !file.is_file() {
        return Err(format!("文件不存在或不是文件：{path}"));
    }
    let canonical = file
        .canonicalize()
        .map_err(|err| format!("无法解析路径：{err}"))?;
    app.asset_protocol_scope()
        .allow_file(&canonical)
        .map_err(|err| format!("无法授权访问该文件：{err}"))
}

/// 在文件管理器中定位文件或目录（仅 Windows 目标平台）。
#[tauri::command]
fn reveal_path(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("路径不存在：{path}"));
    }
    #[cfg(target_os = "windows")]
    {
        use std::process::Command;
        let status = if target.is_dir() {
            Command::new("explorer").arg(&target).spawn()
        } else {
            Command::new("explorer")
                .arg(format!("/select,{}", target.to_string_lossy()))
                .spawn()
        };
        status
            .map(|_| ())
            .map_err(|err| format!("无法打开文件管理器：{err}"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("当前平台暂不支持打开文件管理器".to_string())
    }
}

/// 允许打开的项目外链白名单元数据（只允许这些地址，杜绝任意 URL 注入）。
const EXTERNAL_LINKS: &[&str] = &[
    "https://github.com/GrushTom/mcSkyOverlayMaker",
    "https://qm.qq.com/q/P1frZn0QUg",
    "https://blog.grushtom.com/",
    "https://space.bilibili.com/306384186",
];

/// 判断 URL 是否在白名单内。提取为纯函数以便单元测试。
fn is_allowed_external_url(url: &str) -> bool {
    EXTERNAL_LINKS.contains(&url)
}

/// 用系统默认浏览器打开白名单内的项目链接。
#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !is_allowed_external_url(&url) {
        return Err("不允许打开该链接".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map(|_| ())
            .map_err(|err| format!("打开链接失败：{err}"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("当前平台暂不支持打开外部链接".to_string())
    }
}

#[tauri::command]
async fn cancel_task(
    manager: State<'_, Arc<BackendManager>>,
    task_id: String,
) -> Result<Value, String> {
    let manager = manager.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        if task_id.trim().is_empty() {
            return Err("task_id 不能为空".to_string());
        }
        manager.ensure_started()?;
        manager.request(
            "cancel_task",
            serde_json::json!({ "task_id": task_id }),
            Duration::from_secs(10),
        )
    })
    .await
    .map_err(|err| format!("取消线程异常：{err}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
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
            cancel_task,
            prepare_work_dir,
            allow_asset_path,
            reveal_path,
            open_external_url,
            fonts::list_local_fonts,
            projects::project_root_get,
            projects::project_root_set,
            projects::project_list,
            projects::project_get,
            projects::project_save,
            projects::project_delete,
            projects::project_trash_list,
            projects::project_restore,
            projects::project_purge,
            projects::project_trash_empty,
            projects::project_duplicate,
            update::update_check,
            update::update_download,
            update::update_install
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

#[cfg(test)]
mod external_link_tests {
    use super::{is_allowed_external_url, EXTERNAL_LINKS};

    #[test]
    fn allows_every_project_link() {
        assert_eq!(EXTERNAL_LINKS.len(), 4);
        for link in EXTERNAL_LINKS {
            assert!(is_allowed_external_url(link), "应允许 {link}");
        }
    }

    #[test]
    fn rejects_untrusted_urls() {
        let rejected = [
            "",
            "https://github.com/GrushTom",
            "https://github.com/GrushTom/mcSkyOverlayMaker/issues",
            "javascript:alert(1)",
            "file:///C:/Windows/System32/calc.exe",
            "https://evil.example.com/",
            " https://github.com/GrushTom/mcSkyOverlayMaker",
        ];
        for url in rejected {
            assert!(!is_allowed_external_url(url), "不应允许 {url}");
        }
    }
}
