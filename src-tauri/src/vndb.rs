use serde::Serialize;
use std::time::Duration;

const VNDB_ULIST_URL: &str = "https://api.vndb.org/kana/ulist/";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VndbRequestError {
    status: u16,
    message: String,
}

impl VndbRequestError {
    fn new(status: u16, message: impl Into<String>) -> Self {
        Self {
            status,
            message: message.into(),
        }
    }
}

fn is_valid_vn_id(value: &str) -> bool {
    value
        .strip_prefix('v')
        .is_some_and(|digits| !digits.is_empty() && digits.bytes().all(|byte| byte.is_ascii_digit()))
}

fn extract_api_message(body: &str) -> String {
    if let Ok(payload) = serde_json::from_str::<serde_json::Value>(body) {
        if let Some(message) = payload
            .get("message")
            .and_then(|value| value.as_str())
            .map(str::trim)
            .filter(|message| !message.is_empty())
        {
            return message.to_string();
        }
    }
    body.trim().chars().take(500).collect()
}

#[tauri::command]
pub async fn vndb_patch_ulist(
    vn_id: String,
    token: String,
    body: serde_json::Value,
) -> Result<(), VndbRequestError> {
    let id = vn_id.trim();
    if !is_valid_vn_id(id) {
        return Err(VndbRequestError::new(
            0,
            "VNDB 条目 ID 格式不正确，应类似 v12345",
        ));
    }
    let token = token.trim();
    if token.is_empty() {
        return Err(VndbRequestError::new(0, "VNDB Token 不能为空"));
    }
    if !body.is_object() {
        return Err(VndbRequestError::new(0, "VNDB 收藏修改内容格式不正确"));
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|error| VndbRequestError::new(0, error.to_string()))?;
    let response = client
        .patch(format!("{VNDB_ULIST_URL}{id}"))
        .header("Authorization", format!("Token {token}"))
        .header(
            "User-Agent",
            concat!("GalManager/", env!("CARGO_PKG_VERSION")),
        )
        .json(&body)
        .send()
        .await
        .map_err(|error| {
            if error.is_timeout() {
                VndbRequestError::new(0, "VNDB 请求超时，请检查网络连接")
            } else {
                VndbRequestError::new(0, error.to_string())
            }
        })?;

    let status = response.status();
    if status.is_success() {
        return Ok(());
    }
    let text = response.text().await.unwrap_or_default();
    Err(VndbRequestError::new(
        status.as_u16(),
        extract_api_message(&text),
    ))
}

#[cfg(test)]
mod tests {
    use super::{extract_api_message, is_valid_vn_id};

    #[test]
    fn validates_vn_ids() {
        assert!(is_valid_vn_id("v9001"));
        assert!(!is_valid_vn_id("20424"));
        assert!(!is_valid_vn_id("v"));
        assert!(!is_valid_vn_id("v12x"));
        assert!(!is_valid_vn_id("v12/evil"));
    }

    #[test]
    fn extracts_api_error_messages() {
        assert_eq!(
            extract_api_message(r#"{"message":"  invalid token  "}"#),
            "invalid token"
        );
        assert_eq!(extract_api_message("plain failure"), "plain failure");
        assert_eq!(extract_api_message(""), "");
    }
}
