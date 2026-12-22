//! 项目库：本地项目保存 / 列表 / 打开 / 回收站 / 复制。
//!
//! 项目以文件夹形式存放在用户配置的项目根目录下：
//! `<root>/<project-id>/project.json + cover.* + assets/*`。
//! `project.json` 中只保存相对路径；读取时在 Rust 侧还原为绝对路径交给前端，
//! 避免把本机路径写死进可迁移的项目文件夹。

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

const PROJECT_FILE: &str = "project.json";
const TRASH_DIR: &str = ".trash";
const ASSET_DIR: &str = "assets";
const SETTINGS_FILE: &str = "projects-settings.json";

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct ProjectSettings {
    root: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSummary {
    pub id: String,
    pub name: String,
    pub ratio: String,
    pub created_at: u64,
    pub updated_at: u64,
    pub cover_path: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TrashSummary {
    pub trash_name: String,
    pub id: String,
    pub name: String,
    pub ratio: String,
    pub updated_at: u64,
    pub cover_path: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDocument {
    pub id: String,
    pub name: String,
    pub ratio: String,
    pub created_at: u64,
    pub updated_at: u64,
    pub cover_path: Option<String>,
    pub state: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveProjectRequest {
    pub id: Option<String>,
    pub name: String,
    pub ratio: String,
    pub cover_source: Option<String>,
    pub state: Value,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn new_project_id() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.subsec_nanos())
        .unwrap_or(0);
    format!("p-{:x}-{:x}", now_ms(), nanos)
}

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map_err(|err| format!("无法定位应用数据目录：{err}"))
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join(SETTINGS_FILE))
}

fn root_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let settings = settings_path(app)?;
    let root = fs::read_to_string(&settings)
        .ok()
        .and_then(|text| serde_json::from_str::<ProjectSettings>(&text).ok())
        .and_then(|s| s.root)
        .filter(|r| !r.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| data_dir(app).map(|d| d.join("projects")).unwrap_or_default());
    if root.as_os_str().is_empty() {
        return Err("无法定位项目根目录".to_string());
    }
    fs::create_dir_all(&root).map_err(|err| format!("无法创建项目根目录：{err}"))?;
    Ok(root)
}

fn is_safe_component(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
}

fn validate_project_id(id: &str) -> Result<(), String> {
    if is_safe_component(id) {
        Ok(())
    } else {
        Err("项目标识不合法".to_string())
    }
}

fn sanitize_file_name(name: &str) -> String {
    let mut out = String::new();
    for ch in name.chars() {
        if ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_') {
            out.push(ch);
        } else {
            out.push('_');
        }
    }
    let cleaned = out.trim_matches('.').to_string();
    if cleaned.is_empty() {
        "asset.png".to_string()
    } else {
        cleaned
    }
}

fn text_field(value: &Value, key: &str) -> String {
    value
        .get(key)
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string()
}

fn u64_field(value: &Value, key: &str) -> u64 {
    value.get(key).and_then(Value::as_u64).unwrap_or(0)
}

fn read_project_file(dir: &Path) -> Result<Value, String> {
    let file = dir.join(PROJECT_FILE);
    let text = fs::read_to_string(&file)
        .map_err(|err| format!("无法读取项目文件 {}：{err}", file.display()))?;
    serde_json::from_str(&text).map_err(|err| format!("项目文件格式无效：{err}"))
}

fn cover_path(dir: &Path, project: &Value) -> Option<String> {
    let rel = project.get("cover").and_then(Value::as_str)?;
    if rel.is_empty() {
        return None;
    }
    let path = dir.join(rel);
    if path.is_file() {
        Some(path.to_string_lossy().into_owned())
    } else {
        None
    }
}

fn summary_of(dir: &Path, project: &Value) -> Result<ProjectSummary, String> {
    let id = text_field(project, "id");
    validate_project_id(&id)?;
    Ok(ProjectSummary {
        id,
        name: text_field(project, "name"),
        ratio: text_field(project, "ratio"),
        created_at: u64_field(project, "createdAt"),
        updated_at: u64_field(project, "updatedAt"),
        cover_path: cover_path(dir, project),
    })
}

fn allow_cover_scope(app: &AppHandle, cover: &Option<String>) {
    if let Some(path) = cover {
        if let Ok(canonical) = Path::new(path).canonicalize() {
            let _ = app.asset_protocol_scope().allow_file(&canonical);
        }
    }
}

fn write_project_file(dir: &Path, value: &Value) -> Result<(), String> {
    let text = serde_json::to_string_pretty(value)
        .map_err(|err| format!("项目数据序列化失败：{err}"))?;
    fs::write(dir.join(PROJECT_FILE), text)
        .map_err(|err| format!("写入项目文件失败：{err}"))
}

/// 遍历工作区快照中所有文件路径字段。保存时转为相对路径，打开时还原绝对路径。
fn rewrite_state_paths<F>(state: &mut Value, f: &mut F) -> Result<(), String>
where
    F: FnMut(&str) -> Result<String, String>,
{
    let Some(obj) = state.as_object_mut() else {
        return Ok(());
    };
    for key in ["imagePath", "originalPath", "layerBasePath", "sheetBasePath"] {
        if let Some(Value::String(value)) = obj.get_mut(key) {
            if !value.is_empty() {
                *value = f(value)?;
            }
        }
    }
    for key in ["layers", "appliedLayers"] {
        if let Some(Value::Array(items)) = obj.get_mut(key) {
            rewrite_layer_vec(items, f)?;
        }
    }
    if let Some(Value::Array(entries)) = obj.get_mut("layerHistory") {
        for entry in entries.iter_mut() {
            if let Some(Value::Array(items)) = entry.get_mut("layers") {
                rewrite_layer_vec(items, f)?;
            }
        }
    }
    Ok(())
}

fn rewrite_layer_vec<F>(items: &mut [Value], f: &mut F) -> Result<(), String>
where
    F: FnMut(&str) -> Result<String, String>,
{
    for item in items.iter_mut() {
        let Some(obj) = item.as_object_mut() else {
            continue;
        };
        if let Some(Value::String(path)) = obj.get_mut("path") {
            if !path.is_empty() {
                *path = f(path)?;
            }
        }
        if let Some(url) = obj.get_mut("imageUrl") {
            *url = Value::String(String::new());
        }
    }
    Ok(())
}

struct SaveCtx<'a> {
    dir: &'a Path,
    map: HashMap<String, String>,
    used: HashSet<String>,
    referenced: HashSet<String>,
    seq: usize,
}

impl<'a> SaveCtx<'a> {
    fn new(dir: &'a Path) -> Self {
        Self {
            dir,
            map: HashMap::new(),
            used: HashSet::new(),
            referenced: HashSet::new(),
            seq: 0,
        }
    }

    fn store(&mut self, source: &str) -> Result<String, String> {
        if source.is_empty() {
            return Ok(String::new());
        }
        if let Some(existing) = self.map.get(source) {
            return Ok(existing.clone());
        }
        let src = Path::new(source);
        if !src.is_file() {
            // 历史记录可能引用已被清理的临时图层文件：保留原路径，不让整次保存失败。
            return Ok(source.to_string());
        }
        self.seq += 1;
        let raw_name = src
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| format!("asset-{}", self.seq));
        let clean = sanitize_file_name(&raw_name);
        let stem = Path::new(&clean)
            .file_stem()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_else(|| "asset".to_string());
        let ext = Path::new(&clean)
            .extension()
            .map(|s| format!(".{}", s.to_string_lossy()))
            .unwrap_or_default();
        let mut suffix: Option<usize> = None;
        loop {
            let candidate = match suffix {
                None => clean.clone(),
                Some(n) => format!("{stem}-{n}{ext}"),
            };
            let rel = format!("{ASSET_DIR}/{candidate}");
            if self.used.contains(&rel) {
                self.seq += 1;
                suffix = Some(self.seq);
                continue;
            }
            let target = self.dir.join(&rel);
            // 打开项目后工作区路径已指向项目 assets 内的副本：再次保存时源与目标同一文件，
            // 直接复用，避免 Windows 上复制到自身触发共享冲突（os error 32）或清空文件。
            let same_file = match (src.canonicalize(), target.canonicalize()) {
                (Ok(src_canon), Ok(target_canon)) => src_canon == target_canon,
                _ => false,
            };
            if same_file {
                self.used.insert(rel.clone());
                self.referenced.insert(rel.clone());
                self.map.insert(source.to_string(), rel.clone());
                return Ok(rel);
            }
            if target.exists() {
                // 目标名已被旧版本素材占用且不是同一文件：改用递增后缀，避免覆盖仍被
                // WebView 或图片解码器打开的旧文件；旧文件会在 prune 中按未引用清理。
                self.seq += 1;
                suffix = Some(self.seq);
                continue;
            }
            fs::copy(src, &target)
                .map_err(|err| format!("无法复制项目素材 {}：{err}", src.display()))?;
            self.used.insert(rel.clone());
            self.referenced.insert(rel.clone());
            self.map.insert(source.to_string(), rel.clone());
            return Ok(rel);
        }
    }

    fn prune(&self) -> Result<(), String> {
        let assets = self.dir.join(ASSET_DIR);
        let Ok(entries) = fs::read_dir(&assets) else {
            return Ok(());
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().into_owned();
            let rel = format!("{ASSET_DIR}/{name}");
            if !self.referenced.contains(&rel) {
                let _ = fs::remove_file(path);
            }
        }
        Ok(())
    }
}

fn load_relative_path(dir: &Path, rel: &str) -> Result<String, String> {
    if rel.is_empty() {
        return Ok(String::new());
    }
    let path = Path::new(rel);
    if path.is_absolute() || rel.starts_with('/') || rel.starts_with('\\') {
        return Ok(rel.to_string());
    }
    if path
        .components()
        .any(|c| matches!(c, Component::ParentDir | Component::RootDir | Component::Prefix(_)))
    {
        return Err("项目中的文件路径不合法".to_string());
    }
    Ok(dir.join(path).to_string_lossy().into_owned())
}

fn copy_dir_all(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|err| format!("无法创建目录 {}：{err}", dst.display()))?;
    let entries = fs::read_dir(src)
        .map_err(|err| format!("无法读取目录 {}：{err}", src.display()))?;
    for entry in entries.flatten() {
        let path = entry.path();
        let target = dst.join(entry.file_name());
        if path.is_dir() {
            copy_dir_all(&path, &target)?;
        } else {
            fs::copy(&path, &target)
                .map_err(|err| format!("无法复制文件 {}：{err}", path.display()))?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn project_root_get(app: AppHandle) -> Result<String, String> {
    Ok(root_dir(&app)?.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn project_root_set(app: AppHandle, path: String) -> Result<String, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("项目保存位置不能为空".to_string());
    }
    let dir = PathBuf::from(trimmed);
    fs::create_dir_all(&dir).map_err(|err| format!("无法创建项目保存目录：{err}"))?;
    if !dir.is_dir() {
        return Err("所选路径不是文件夹".to_string());
    }
    let canonical = dir
        .canonicalize()
        .map_err(|err| format!("无法解析所选目录：{err}"))?;
    let settings = ProjectSettings {
        root: Some(canonical.to_string_lossy().into_owned()),
    };
    let text = serde_json::to_string_pretty(&settings)
        .map_err(|err| format!("保存设置失败：{err}"))?;
    fs::write(settings_path(&app)?, text).map_err(|err| format!("保存设置失败：{err}"))?;
    Ok(canonical.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn project_list(app: AppHandle) -> Result<Vec<ProjectSummary>, String> {
    let root = root_dir(&app)?;
    let entries = fs::read_dir(&root).map_err(|err| format!("无法读取项目库：{err}"))?;
    let mut items = Vec::new();
    for entry in entries.flatten() {
        let dir = entry.path();
        if !dir.is_dir() {
            continue;
        }
        if entry.file_name().to_string_lossy() == TRASH_DIR {
            continue;
        }
        if !dir.join(PROJECT_FILE).is_file() {
            continue;
        }
        if let Ok(project) = read_project_file(&dir) {
            if let Ok(summary) = summary_of(&dir, &project) {
                allow_cover_scope(&app, &summary.cover_path);
                items.push(summary);
            }
        }
    }
    items.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(items)
}

#[tauri::command]
pub fn project_get(app: AppHandle, id: String) -> Result<ProjectDocument, String> {
    validate_project_id(&id)?;
    let root = root_dir(&app)?;
    let dir = root.join(&id);
    let project = read_project_file(&dir)?;
    let summary = summary_of(&dir, &project)?;
    allow_cover_scope(&app, &summary.cover_path);
    let mut state = project.get("state").cloned().unwrap_or_else(|| json!({}));
    rewrite_state_paths(&mut state, &mut |rel| load_relative_path(&dir, rel))?;
    Ok(ProjectDocument {
        id: summary.id,
        name: summary.name,
        ratio: summary.ratio,
        created_at: summary.created_at,
        updated_at: summary.updated_at,
        cover_path: summary.cover_path,
        state,
    })
}

#[tauri::command]
pub fn project_save(app: AppHandle, request: SaveProjectRequest) -> Result<ProjectSummary, String> {
    let name = request.name.trim().to_string();
    if name.is_empty() {
        return Err("项目名称不能为空".to_string());
    }
    let root = root_dir(&app)?;
    let (id, created_at, existing_cover) = match request.id.as_deref().filter(|s| !s.is_empty()) {
        Some(id) => {
            validate_project_id(id)?;
            let dir = root.join(id);
            match read_project_file(&dir) {
                Ok(previous) => (
                    id.to_string(),
                    u64_field(&previous, "createdAt"),
                    previous
                        .get("cover")
                        .and_then(Value::as_str)
                        .map(|s| s.to_string()),
                ),
                Err(_) => (id.to_string(), now_ms(), None),
            }
        }
        None => (new_project_id(), now_ms(), None),
    };
    let dir = root.join(&id);
    fs::create_dir_all(dir.join(ASSET_DIR))
        .map_err(|err| format!("无法创建项目目录：{err}"))?;

    let mut state = request.state;
    let mut ctx = SaveCtx::new(&dir);
    rewrite_state_paths(&mut state, &mut |path| ctx.store(path))?;
    ctx.prune()?;

    let mut cover_rel = existing_cover.filter(|rel| dir.join(rel).is_file());
    if let Some(source) = request.cover_source.as_deref().filter(|s| !s.is_empty()) {
        let src = Path::new(source);
        if src.is_file() {
            let ext = src
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.to_ascii_lowercase())
                .filter(|e| matches!(e.as_str(), "png" | "jpg" | "jpeg" | "webp"))
                .unwrap_or_else(|| "png".to_string());
            // 每次写入新的封面文件名再替换引用，避免 Windows 上覆盖被占用的旧封面。
            let stamp = now_ms();
            let mut rel = format!("cover-{stamp}.{ext}");
            let mut n = 1usize;
            while dir.join(&rel).exists() {
                rel = format!("cover-{stamp}-{n}.{ext}");
                n += 1;
            }
            fs::copy(src, dir.join(&rel))
                .map_err(|err| format!("无法写入项目天空图：{err}"))?;
            if let Some(old) = cover_rel.replace(rel) {
                let _ = fs::remove_file(dir.join(old));
            }
        }
    }

    let updated_at = now_ms();
    let record = json!({
        "schema": 1,
        "id": id,
        "name": name,
        "ratio": request.ratio,
        "createdAt": created_at,
        "updatedAt": updated_at,
        "cover": cover_rel,
        "state": state,
    });
    write_project_file(&dir, &record)?;
    let summary = summary_of(&dir, &record)?;
    allow_cover_scope(&app, &summary.cover_path);
    Ok(summary)
}

#[tauri::command]
pub fn project_delete(app: AppHandle, id: String) -> Result<(), String> {
    validate_project_id(&id)?;
    let root = root_dir(&app)?;
    let src = root.join(&id);
    if !src.is_dir() {
        return Err("项目不存在或已被删除".to_string());
    }
    let trash = root.join(TRASH_DIR);
    fs::create_dir_all(&trash).map_err(|err| format!("无法创建回收站：{err}"))?;
    let dest = trash.join(format!("{id}-{:x}", now_ms()));
    fs::rename(&src, &dest).map_err(|err| format!("无法移入回收站：{err}"))
}

#[tauri::command]
pub fn project_trash_list(app: AppHandle) -> Result<Vec<TrashSummary>, String> {
    let root = root_dir(&app)?;
    let trash = root.join(TRASH_DIR);
    if !trash.is_dir() {
        return Ok(Vec::new());
    }
    let entries = fs::read_dir(&trash).map_err(|err| format!("无法读取回收站：{err}"))?;
    let mut items = Vec::new();
    for entry in entries.flatten() {
        let dir = entry.path();
        if !dir.is_dir() || !dir.join(PROJECT_FILE).is_file() {
            continue;
        }
        if let Ok(project) = read_project_file(&dir) {
            if let Ok(summary) = summary_of(&dir, &project) {
                allow_cover_scope(&app, &summary.cover_path);
                items.push(TrashSummary {
                    trash_name: entry.file_name().to_string_lossy().into_owned(),
                    id: summary.id,
                    name: summary.name,
                    ratio: summary.ratio,
                    updated_at: summary.updated_at,
                    cover_path: summary.cover_path,
                });
            }
        }
    }
    items.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(items)
}

fn trash_dir_entry(app: &AppHandle, trash_name: &str) -> Result<PathBuf, String> {
    if !is_safe_component(trash_name) {
        return Err("回收站项目标识不合法".to_string());
    }
    let root = root_dir(app)?;
    Ok(root.join(TRASH_DIR).join(trash_name))
}

#[tauri::command]
pub fn project_restore(app: AppHandle, trash_name: String) -> Result<ProjectSummary, String> {
    let src = trash_dir_entry(&app, &trash_name)?;
    let project = read_project_file(&src)?;
    let id = text_field(&project, "id");
    validate_project_id(&id)?;
    let root = root_dir(&app)?;
    let dest = root.join(&id);
    if dest.exists() {
        return Err("项目库中已存在同一项目，无法恢复".to_string());
    }
    fs::rename(&src, &dest).map_err(|err| format!("恢复项目失败：{err}"))?;
    let restored = read_project_file(&dest)?;
    let summary = summary_of(&dest, &restored)?;
    allow_cover_scope(&app, &summary.cover_path);
    Ok(summary)
}

#[tauri::command]
pub fn project_purge(app: AppHandle, trash_name: String) -> Result<(), String> {
    let dir = trash_dir_entry(&app, &trash_name)?;
    if !dir.exists() {
        return Ok(());
    }
    fs::remove_dir_all(&dir).map_err(|err| format!("彻底删除失败：{err}"))
}

#[tauri::command]
pub fn project_trash_empty(app: AppHandle) -> Result<(), String> {
    let root = root_dir(&app)?;
    let trash = root.join(TRASH_DIR);
    if !trash.is_dir() {
        return Ok(());
    }
    let entries = fs::read_dir(&trash).map_err(|err| format!("无法读取回收站：{err}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            fs::remove_dir_all(&path).map_err(|err| format!("清空回收站失败：{err}"))?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn project_duplicate(app: AppHandle, id: String) -> Result<ProjectSummary, String> {
    validate_project_id(&id)?;
    let root = root_dir(&app)?;
    let src = root.join(&id);
    let project = read_project_file(&src)?;
    let new_id = new_project_id();
    let dest = root.join(&new_id);
    copy_dir_all(&src, &dest)?;
    let mut record = project;
    let now = now_ms();
    let old_name = text_field(&record, "name");
    record["id"] = Value::String(new_id.clone());
    record["name"] = Value::String(format!("{old_name} 副本"));
    record["createdAt"] = Value::Number(now.into());
    record["updatedAt"] = Value::Number(now.into());
    write_project_file(&dest, &record)?;
    let summary = summary_of(&dest, &record)?;
    allow_cover_scope(&app, &summary.cover_path);
    Ok(summary)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_safe_components() {
        assert!(is_safe_component("p-abc-123"));
        assert!(is_safe_component("SkyKit_058"));
        assert!(!is_safe_component(""));
        assert!(!is_safe_component(".."));
        assert!(!is_safe_component("a/b"));
        assert!(!is_safe_component("a\\b"));
    }

    #[test]
    fn rewrites_state_and_history_layer_paths() {
        let mut state = json!({
            "imagePath": "/abs/base.png",
            "originalPath": "/abs/orig.png",
            "layerBasePath": "/abs/layer-base.png",
            "sheetBasePath": "/abs/sheet.png",
            "layers": [{ "path": "/abs/l1.png", "imageUrl": "asset://x" }],
            "appliedLayers": [],
            "layerHistory": [
                { "label": "初始", "layers": [] },
                { "label": "添加", "layers": [{ "path": "/abs/l2.png", "imageUrl": "asset://y" }] }
            ]
        });
        rewrite_state_paths(&mut state, &mut |p| {
            Ok(match p {
                "/abs/base.png" => "assets/base.png".to_string(),
                "/abs/orig.png" => "assets/orig.png".to_string(),
                "/abs/layer-base.png" => "assets/layer-base.png".to_string(),
                "/abs/sheet.png" => "assets/sheet.png".to_string(),
                "/abs/l1.png" => "assets/l1.png".to_string(),
                "/abs/l2.png" => "assets/l2.png".to_string(),
                other => other.to_string(),
            })
        })
        .unwrap();
        assert_eq!(state["imagePath"], "assets/base.png");
        assert_eq!(state["layers"][0]["path"], "assets/l1.png");
        assert_eq!(state["layers"][0]["imageUrl"], "");
        assert_eq!(state["layerHistory"][1]["layers"][0]["path"], "assets/l2.png");
    }

    #[test]
    fn reuses_asset_already_inside_project_without_self_copy() {
        let dir = std::env::temp_dir().join(format!("skykit-project-test-{}", now_ms()));
        let assets = dir.join(ASSET_DIR);
        fs::create_dir_all(&assets).unwrap();
        let src = assets.join("sky.png");
        fs::write(&src, b"sky-bytes").unwrap();

        let mut ctx = SaveCtx::new(&dir);
        let source = src.to_string_lossy().into_owned();
        let first = ctx.store(&source).unwrap();
        let second = ctx.store(&source).unwrap();
        assert_eq!(first, "assets/sky.png");
        assert_eq!(second, "assets/sky.png");
        assert_eq!(fs::read(&src).unwrap(), b"sky-bytes");

        ctx.prune().unwrap();
        assert!(src.is_file());

        let incoming_dir = dir.join("incoming");
        fs::create_dir_all(&incoming_dir).unwrap();
        let incoming = incoming_dir.join("sky.png");
        fs::write(&incoming, b"new-sky").unwrap();
        let mut next_ctx = SaveCtx::new(&dir);
        let renamed = next_ctx.store(&incoming.to_string_lossy()).unwrap();
        assert_ne!(renamed, "assets/sky.png");
        assert_eq!(fs::read(&src).unwrap(), b"sky-bytes");
        assert_eq!(fs::read(dir.join(&renamed)).unwrap(), b"new-sky");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_parent_dir_in_relative_paths() {
        let dir = Path::new("C:/project");
        assert!(load_relative_path(dir, "assets/a.png").unwrap().contains("assets"));
        assert!(load_relative_path(dir, "../secret.png").is_err());
        assert!(load_relative_path(dir, "/abs/a.png").unwrap().contains("/abs"));
    }
}
