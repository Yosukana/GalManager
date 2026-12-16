use keyring::Entry;

const SERVICE_NAME: &str = "com.galmanager.app";
const ALLOWED_ACCOUNTS: [&str; 1] = ["vndb_token"];

pub fn is_allowed_account(account: &str) -> bool {
    ALLOWED_ACCOUNTS.contains(&account)
}

fn entry_for(account: &str) -> Result<Entry, String> {
    if !is_allowed_account(account) {
        return Err(format!("不支持的凭据账户：{account}"));
    }
    Entry::new(SERVICE_NAME, account)
        .map_err(|error| format!("无法访问 Windows 凭据管理器：{error}"))
}

#[tauri::command]
pub fn secret_get(account: String) -> Result<Option<String>, String> {
    let entry = entry_for(&account)?;
    match entry.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(format!("读取凭据失败：{error}")),
    }
}

#[tauri::command]
pub fn secret_set(account: String, value: String) -> Result<(), String> {
    if value.is_empty() {
        return Err("凭据值不能为空".to_string());
    }
    let entry = entry_for(&account)?;
    entry
        .set_password(&value)
        .map_err(|error| format!("保存凭据失败：{error}"))
}

#[tauri::command]
pub fn secret_delete(account: String) -> Result<(), String> {
    let entry = entry_for(&account)?;
    match entry.delete_credential() {
        Ok(()) => Ok(()),
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!("删除凭据失败：{error}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_known_accounts_are_allowed() {
        assert!(is_allowed_account("vndb_token"));
        assert!(!is_allowed_account("bangumi_token"));
        assert!(!is_allowed_account("other"));
        assert!(!is_allowed_account(""));
    }

    #[test]
    fn rejects_unknown_account_before_touching_credential_store() {
        let error = entry_for("unknown").unwrap_err();
        assert!(error.contains("不支持的凭据账户"));
    }

    #[test]
    #[ignore = "writes to the real Windows credential store"]
    fn windows_credential_roundtrip() {
        let service = format!("com.galmanager.app.test.{}", std::process::id());
        let entry = Entry::new(&service, "smoke_test").expect("create temporary credential entry");

        entry
            .set_password("roundtrip-secret")
            .expect("write temporary credential");
        assert_eq!(
            entry.get_password().expect("read temporary credential"),
            "roundtrip-secret"
        );
        entry
            .delete_credential()
            .expect("delete temporary credential");
    }
}
