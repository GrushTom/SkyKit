//! 本地字体列表命令：扫描 Windows 字体目录并读取字体名称表。
//!
//! 仅返回字体文件路径与名称；前端选中字体后再通过 `allow_asset_path`
//! 授权 `asset:` 协议读取该文件并在 WebView 中注册 FontFace，
//! Python 侧文字图层渲染也直接读取同一本地字体文件路径。

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::OnceLock;

use serde::Serialize;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalFont {
    pub family: String,
    pub style: String,
    pub path: String,
}

static FONT_CACHE: OnceLock<Vec<LocalFont>> = OnceLock::new();

fn read_u16(data: &[u8], offset: usize) -> Option<u16> {
    let bytes = data.get(offset..offset.checked_add(2)?)?;
    Some(u16::from_be_bytes([bytes[0], bytes[1]]))
}

fn read_u32(data: &[u8], offset: usize) -> Option<u32> {
    let bytes = data.get(offset..offset.checked_add(4)?)?;
    Some(u32::from_be_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]))
}

fn decode_utf16_be(bytes: &[u8]) -> String {
    let units: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|pair| u16::from_be_bytes([pair[0], pair[1]]))
        .collect();
    String::from_utf16_lossy(&units)
}

fn decode_mac_roman(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|byte| if *byte < 0x80 { char::from(*byte) } else { '?' })
        .collect()
}

fn decode_name_record(platform: u16, raw: &[u8]) -> String {
    if platform == 0 || platform == 3 {
        decode_utf16_be(raw).trim_matches('\0').trim().to_string()
    } else {
        decode_mac_roman(raw).trim_matches('\0').trim().to_string()
    }
}

/// 解析 SFNT（TTF / OTF）或 TTC（取第一个字体）的 name 表，返回 (family, style)。
fn parse_font_names(data: &[u8]) -> Option<(String, String)> {
    let mut sfnt_offset = 0usize;
    if data.len() >= 12 && &data[0..4] == b"ttcf" {
        let count = read_u32(data, 8)? as usize;
        if count == 0 {
            return None;
        }
        sfnt_offset = read_u32(data, 12)? as usize;
    }
    let num_tables = read_u16(data, sfnt_offset + 4)? as usize;
    let mut name_offset = None;
    for index in 0..num_tables {
        let record = sfnt_offset + 12 + index * 16;
        if data.get(record..record + 4)? == b"name" {
            name_offset = Some(read_u32(data, record + 8)? as usize);
            break;
        }
    }
    let base = name_offset?;
    let count = read_u16(data, base + 2)? as usize;
    let strings = base + read_u16(data, base + 4)? as usize;

    let mut family: Option<(u8, String)> = None;
    let mut style: Option<(u8, String)> = None;
    for index in 0..count {
        let record = base + 6 + index * 12;
        let platform = read_u16(data, record)?;
        let language = read_u16(data, record + 4)?;
        let name_id = read_u16(data, record + 6)?;
        let length = read_u16(data, record + 8)? as usize;
        let offset = read_u16(data, record + 10)? as usize;
        if name_id != 1 && name_id != 2 && name_id != 16 && name_id != 17 {
            continue;
        }
        let Some(raw) = data.get(strings + offset..strings + offset + length) else {
            continue;
        };
        let text = decode_name_record(platform, raw);
        if text.is_empty() {
            continue;
        }
        // 优先级：Windows Unicode 英文 (0x409) > Windows Unicode 其他语言 > Mac Roman
        let mut score = if platform == 3 {
            if language == 0x0409 { 3 } else { 2 }
        } else if platform == 0 {
            2
        } else {
            1
        };
        if name_id == 16 {
            score += 1; // 排版家族名优先于旧式家族名
        }
        if name_id == 17 {
            score += 1;
        }
        match name_id {
            1 | 16 => update_best(&mut family, score, text),
            _ => update_best(&mut style, score, text),
        }
    }
    let family = family?.1;
    let style = style.map(|item| item.1).unwrap_or_else(|| "Regular".to_string());
    Some((family, style))
}

fn update_best(target: &mut Option<(u8, String)>, score: u8, text: String) {
    if target.as_ref().is_none_or(|(best, _)| score >= *best) {
        *target = Some((score, text));
    }
}

fn font_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(windir) = std::env::var("WINDIR") {
        dirs.push(PathBuf::from(windir).join("Fonts"));
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        dirs.push(PathBuf::from(local).join("Microsoft").join("Windows").join("Fonts"));
    }
    dirs
}

fn scan_fonts() -> Vec<LocalFont> {
    let mut seen = HashSet::new();
    let mut fonts = Vec::new();
    for dir in font_dirs() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let extension = path
                .extension()
                .and_then(|value| value.to_str())
                .map(str::to_ascii_lowercase)
                .unwrap_or_default();
            if !matches!(extension.as_str(), "ttf" | "otf" | "ttc" | "otc") {
                continue;
            }
            let Some(key) = path.to_str().map(str::to_string) else {
                continue;
            };
            if !seen.insert(key.clone()) {
                continue;
            }
            let bytes = match std::fs::read(&path) {
                Ok(value) => value,
                Err(_) => continue,
            };
            if bytes.len() > 64 * 1024 * 1024 {
                continue;
            }
            let (family, style) = parse_font_names(&bytes).unwrap_or_else(|| {
                let stem = path
                    .file_stem()
                    .and_then(|value| value.to_str())
                    .unwrap_or("Unknown")
                    .to_string();
                (stem, "Regular".to_string())
            });
            fonts.push(LocalFont {
                family,
                style,
                path: key,
            });
        }
    }
    fonts.sort_by(|a, b| {
        a.family
            .to_lowercase()
            .cmp(&b.family.to_lowercase())
            .then_with(|| a.style.to_lowercase().cmp(&b.style.to_lowercase()))
    });
    fonts
}

#[tauri::command]
pub async fn list_local_fonts() -> Result<Vec<LocalFont>, String> {
    tauri::async_runtime::spawn_blocking(|| FONT_CACHE.get_or_init(scan_fonts).clone())
        .await
        .map_err(|err| format!("读取本地字体线程异常：{err}"))
}

#[cfg(test)]
mod tests {
    use super::decode_utf16_be;

    #[test]
    fn decodes_utf16be_names() {
        let bytes = [0x00, b'S', 0x00, b'k', 0x00, b'y'];
        assert_eq!(decode_utf16_be(&bytes), "Sky");
    }
}
