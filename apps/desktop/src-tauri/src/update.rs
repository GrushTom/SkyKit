//! 应用内更新：检测 GitHub Release、下载安装包并触发静默安装。
//!
//! - 只访问固定的 SkyKit GitHub 仓库 Release，下载地址必须落在该仓库的
//!   `releases/download/<tag>/` 路径下，杜绝任意 URL。
//! - 网络传输复用 Windows 自带 `curl.exe`，避免为桌面壳引入额外的 TLS 依赖。
//! - 安装完成后由辅助 cmd 进程重新拉起当前可执行文件。

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

const RELEASE_API: &str =
    "https://api.github.com/repos/GrushTom/SkyKit/releases/latest";
const RELEASE_DOWNLOAD_PREFIX: &str =
    "https://github.com/GrushTom/SkyKit/releases/download/";
const PROGRESS_EVENT: &str = "update-progress";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAsset {
    pub name: String,
    pub size: u64,
    pub url: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub name: String,
    pub body: String,
    pub html_url: String,
    pub published_at: String,
    pub asset: Option<UpdateAsset>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    pub downloaded: u64,
    pub total: u64,
    pub percent: u8,
}

/// 把 `v0.5.8` / `0.5.8` 这类版本号解析为数字分段用于比较。
fn parse_version(raw: &str) -> Vec<u64> {
    raw.trim()
        .trim_start_matches(['v', 'V'])
        .split(|c: char| !c.is_ascii_digit())
        .filter(|part| !part.is_empty())
        .map(|part| part.parse::<u64>().unwrap_or(0))
        .collect()
}

fn is_newer(latest: &str, current: &str) -> bool {
    let mut a = parse_version(latest);
    let mut b = parse_version(current);
    let len = a.len().max(b.len());
    a.resize(len, 0);
    b.resize(len, 0);
    a > b
}

fn pick_asset(assets: &[Value]) -> Option<UpdateAsset> {
    let mut best: Option<UpdateAsset> = None;
    for item in assets {
        let name = item.get("name").and_then(Value::as_str).unwrap_or("");
        let url = item
            .get("browser_download_url")
            .and_then(Value::as_str)
            .unwrap_or("");
        let lower = name.to_ascii_lowercase();
        let is_setup = lower.ends_with("x64-setup.exe")
            || lower.ends_with("x64-setup.msi")
            || lower == "skykit-setup.exe";
        if !is_setup || !url.starts_with(RELEASE_DOWNLOAD_PREFIX) {
            continue;
        }
        let asset = UpdateAsset {
            name: name.to_string(),
            size: item.get("size").and_then(Value::as_u64).unwrap_or(0),
            url: url.to_string(),
        };
        if best.as_ref().map(|b| asset.size > b.size).unwrap_or(true) {
            best = Some(asset);
        }
    }
    best
}

/// 解析 GitHub Release JSON 为前端可用的更新信息（纯函数，便于单测）。
fn evaluate_release(current: &str, release: &Value) -> Result<UpdateInfo, String> {
    let tag = release
        .get("tag_name")
        .and_then(Value::as_str)
        .ok_or_else(|| "GitHub Release 响应缺少 tag_name".to_string())?;
    let latest = tag.trim_start_matches(['v', 'V']).to_string();
    let assets = release
        .get("assets")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    Ok(UpdateInfo {
        current_version: current.trim_start_matches(['v', 'V']).to_string(),
        has_update: is_newer(&latest, current),
        latest_version: latest,
        name: release
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("SkyKit")
            .to_string(),
        body: release
            .get("body")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string(),
        html_url: release
            .get("html_url")
            .and_then(Value::as_str)
            .unwrap_or("https://github.com/GrushTom/SkyKit/releases")
            .to_string(),
        published_at: release
            .get("published_at")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string(),
        asset: pick_asset(&assets),
    })
}

fn run_curl(args: &[String]) -> Result<String, String> {
    let output = Command::new("curl.exe")
        .args(args)
        .output()
        .map_err(|err| format!("无法执行 curl：{err}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let detail = if stderr.is_empty() { stdout } else { stderr };
        return Err(format!("网络请求失败（curl 退出码 {:?}）：{detail}", output.status.code()));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

fn updates_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|err| format!("无法定位应用数据目录：{err}"))?
        .join("updates");
    fs::create_dir_all(&dir).map_err(|err| format!("无法创建更新目录：{err}"))?;
    Ok(dir)
}

/// 检测 GitHub 最新 Release。
#[tauri::command]
pub async fn update_check() -> Result<UpdateInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let args = vec![
            "-sS".to_string(),
            "-L".to_string(),
            "--fail".to_string(),
            "--max-time".to_string(),
            "30".to_string(),
            "-H".to_string(),
            "User-Agent: SkyKit".to_string(),
            "-H".to_string(),
            "Accept: application/vnd.github+json".to_string(),
            RELEASE_API.to_string(),
        ];
        let body = run_curl(&args)?;
        let value: Value =
            serde_json::from_str(&body).map_err(|err| format!("Release 数据解析失败：{err}"))?;
        evaluate_release(env!("CARGO_PKG_VERSION"), &value)
    })
    .await
    .map_err(|err| format!("更新检查线程异常：{err}"))?
}

/// 下载安装包到本地更新目录，过程中通过 `update-progress` 事件汇报进度。
#[tauri::command]
pub async fn update_download(
    app: AppHandle,
    url: String,
    file_name: String,
    total: Option<u64>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !url.starts_with(RELEASE_DOWNLOAD_PREFIX) {
            return Err("下载地址不在 SkyKit Release 白名单内".to_string());
        }
        let name = file_name.trim();
        let safe = !name.is_empty()
            && name.len() <= 128
            && name
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
            && name
                .to_ascii_lowercase()
                .ends_with("-setup.exe");
        if !safe {
            return Err("安装包文件名不合法".to_string());
        }
        let dir = updates_dir(&app)?;
        let final_path = dir.join(name);
        let part_path = dir.join(format!("{name}.part"));
        let _ = fs::remove_file(&part_path);
        let total = total.unwrap_or(0);

        let args = vec![
            "-sS".to_string(),
            "-L".to_string(),
            "--fail".to_string(),
            "--show-error".to_string(),
            "--retry".to_string(),
            "2".to_string(),
            "-o".to_string(),
            part_path.to_string_lossy().into_owned(),
            url.clone(),
        ];
        let mut child = Command::new("curl.exe")
            .args(&args)
            .spawn()
            .map_err(|err| format!("无法启动下载进程：{err}"))?;

        let emit = |downloaded: u64| {
            let percent = if total > 0 {
                ((downloaded.saturating_mul(100) / total).min(100)) as u8
            } else {
                0
            };
            let _ = app.emit(
                PROGRESS_EVENT,
                UpdateProgress {
                    downloaded,
                    total,
                    percent,
                },
            );
        };
        emit(0);
        let started = Instant::now();
        loop {
            match child.try_wait() {
                Ok(Some(status)) => {
                    if !status.success() {
                        let _ = fs::remove_file(&part_path);
                        return Err(format!(
                            "下载安装包失败（curl 退出码 {:?}）",
                            status.code()
                        ));
                    }
                    break;
                }
                Ok(None) => {
                    if started.elapsed() > Duration::from_secs(600) {
                        let _ = child.kill();
                        let _ = fs::remove_file(&part_path);
                        return Err("下载超时，请稍后重试".to_string());
                    }
                    let downloaded = fs::metadata(&part_path).map(|m| m.len()).unwrap_or(0);
                    emit(downloaded);
                    thread::sleep(Duration::from_millis(160));
                }
                Err(err) => {
                    let _ = child.kill();
                    let _ = fs::remove_file(&part_path);
                    return Err(format!("等待下载进程失败：{err}"));
                }
            }
        }
        let downloaded = fs::metadata(&part_path).map(|m| m.len()).unwrap_or(0);
        if downloaded == 0 {
            let _ = fs::remove_file(&part_path);
            return Err("下载到的安装包为空".to_string());
        }
        fs::rename(&part_path, &final_path)
            .map_err(|err| format!("保存安装包失败：{err}"))?;
        emit(if total > 0 { total } else { downloaded });
        Ok(final_path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|err| format!("更新下载线程异常：{err}"))?
}

fn is_under(dir: &Path, path: &Path) -> bool {
    let Ok(dir) = dir.canonicalize() else {
        return false;
    };
    let Ok(path) = path.canonicalize() else {
        return false;
    };
    path.starts_with(&dir)
}

/// 启动静默安装并退出当前应用；安装完成后重新拉起应用。
#[tauri::command]
pub fn update_install(app: AppHandle, path: String) -> Result<(), String> {
    let installer = PathBuf::from(&path);
    if !installer.is_file() {
        return Err("安装包不存在，请重新下载".to_string());
    }
    let dir = updates_dir(&app)?;
    if !is_under(&dir, &installer) {
        return Err("安装包不在更新目录内，拒绝执行".to_string());
    }
    let exe = std::env::current_exe().map_err(|err| format!("无法定位当前程序：{err}"))?;
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let script = format!(
            "timeout /t 2 /nobreak >nul & \"{}\" /S & start \"\" \"{}\"",
            installer.to_string_lossy().replace('"', ""),
            exe.to_string_lossy().replace('"', "")
        );
        Command::new("cmd")
            .args(["/C", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|err| format!("无法启动安装程序：{err}"))?;
        app.exit(0);
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (installer, exe, app);
        Err("当前平台暂不支持自动安装更新".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn compares_versions_numerically() {
        assert!(is_newer("0.5.10", "0.5.9"));
        assert!(is_newer("0.6.0", "0.5.9"));
        assert!(!is_newer("0.5.8", "0.5.8"));
        assert!(!is_newer("0.5.7", "0.5.8"));
        assert!(is_newer("v0.5.8", "0.5.7"));
    }

    #[test]
    fn evaluates_release_and_picks_setup_asset() {
        let release = json!({
            "tag_name": "v0.5.8",
            "name": "SkyKit 0.5.8",
            "body": "notes",
            "html_url": "https://github.com/GrushTom/SkyKit/releases/tag/v0.5.8",
            "published_at": "2026-12-23T00:00:00Z",
            "assets": [
                { "name": "SkyKit_0.5.8_x64-setup.exe", "size": 123, "browser_download_url": "https://github.com/GrushTom/SkyKit/releases/download/v0.5.8/SkyKit_0.5.8_x64-setup.exe" },
                { "name": "evil.exe", "size": 999, "browser_download_url": "https://evil.example.com/evil.exe" }
            ]
        });
        let info = evaluate_release("0.5.7", &release).expect("should parse");
        assert!(info.has_update);
        assert_eq!(info.latest_version, "0.5.8");
        assert_eq!(info.asset.as_ref().map(|a| a.size), Some(123));
        assert_eq!(info.asset.as_ref().map(|a| a.name.as_str()), Some("SkyKit_0.5.8_x64-setup.exe"));
    }

    #[test]
    fn rejects_release_without_tag() {
        assert!(evaluate_release("0.5.7", &json!({})).is_err());
    }
}
