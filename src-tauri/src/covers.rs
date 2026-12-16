use std::fs;
use std::path::Path;

const MAX_IMAGE_BYTES: u64 = 8 * 1024 * 1024;
const BASE64_TABLE: &[u8; 64] =
    b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn image_mime(extension: &str) -> Option<&'static str> {
    match extension.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "gif" => Some("image/gif"),
        _ => None,
    }
}

fn encode_base64(bytes: &[u8]) -> String {
    let mut output = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let first = chunk[0] as u32;
        let second = chunk.get(1).copied().unwrap_or(0) as u32;
        let third = chunk.get(2).copied().unwrap_or(0) as u32;
        let value = (first << 16) | (second << 8) | third;
        output.push(BASE64_TABLE[((value >> 18) & 63) as usize] as char);
        output.push(BASE64_TABLE[((value >> 12) & 63) as usize] as char);
        if chunk.len() > 1 {
            output.push(BASE64_TABLE[((value >> 6) & 63) as usize] as char);
        } else {
            output.push('=');
        }
        if chunk.len() > 2 {
            output.push(BASE64_TABLE[(value & 63) as usize] as char);
        } else {
            output.push('=');
        }
    }
    output
}

pub fn read_image_data_url(path: &str) -> Result<String, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("图片路径不能为空".to_string());
    }
    let file_path = Path::new(trimmed);
    if !file_path.is_file() {
        return Err("图片文件不存在".to_string());
    }
    let extension = file_path
        .extension()
        .map(|value| value.to_string_lossy().into_owned())
        .unwrap_or_default();
    let mime = image_mime(&extension)
        .ok_or_else(|| "仅支持 PNG、JPEG、WebP 或 GIF 图片".to_string())?;
    let metadata =
        fs::metadata(file_path).map_err(|error| format!("无法读取图片信息：{error}"))?;
    if metadata.len() > MAX_IMAGE_BYTES {
        return Err("图片不能超过 8 MB".to_string());
    }
    let bytes = fs::read(file_path).map_err(|error| format!("无法读取图片：{error}"))?;
    Ok(format!("data:{mime};base64,{}", encode_base64(&bytes)))
}

#[tauri::command]
pub fn read_image_file(path: String) -> Result<String, String> {
    read_image_data_url(&path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use tempfile::tempdir;

    #[test]
    fn encodes_base64_with_padding() {
        assert_eq!(encode_base64(b""), "");
        assert_eq!(encode_base64(b"f"), "Zg==");
        assert_eq!(encode_base64(b"fo"), "Zm8=");
        assert_eq!(encode_base64(b"foo"), "Zm9v");
        assert_eq!(encode_base64(b"hello world"), "aGVsbG8gd29ybGQ=");
    }

    #[test]
    fn reads_supported_image_as_data_url() {
        let root = tempdir().unwrap();
        let image = root.path().join("cover.PNG");
        let mut file = fs::File::create(&image).unwrap();
        file.write_all(b"png-bytes").unwrap();
        let result = read_image_data_url(image.to_string_lossy().as_ref()).unwrap();
        assert_eq!(result, "data:image/png;base64,cG5nLWJ5dGVz");
    }

    #[test]
    fn rejects_missing_or_unsupported_files() {
        let root = tempdir().unwrap();
        assert!(read_image_data_url("").is_err());
        assert!(read_image_data_url(root.path().join("missing.png").to_string_lossy().as_ref()).is_err());
        let text = root.path().join("cover.txt");
        fs::write(&text, b"text").unwrap();
        assert!(read_image_data_url(text.to_string_lossy().as_ref()).is_err());
    }
}
