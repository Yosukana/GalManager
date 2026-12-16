use serde::Serialize;
use std::fs;
use std::io;
use std::path::Path;

pub const PORTABLE_FLAG_FILE: &str = "portable.flag";
const DATABASE_FILE_NAME: &str = "galmanager.sqlite3";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppPaths {
    pub exe_dir: String,
    pub data_dir: String,
    pub db_path: String,
    pub images_dir: String,
    pub icons_dir: String,
    pub backups_dir: String,
    pub logs_dir: String,
    pub portable: bool,
}

fn display_path(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// Builds the path set for a chosen data directory. Kept pure so both data
/// directory modes can be unit-tested without the Tauri runtime.
pub fn build_paths(exe_dir: &Path, data_dir: &Path, portable: bool) -> AppPaths {
    AppPaths {
        exe_dir: display_path(exe_dir),
        data_dir: display_path(data_dir),
        db_path: display_path(&data_dir.join(DATABASE_FILE_NAME)),
        images_dir: display_path(&data_dir.join("images")),
        icons_dir: display_path(&data_dir.join("icons")),
        backups_dir: display_path(&data_dir.join("backups")),
        logs_dir: display_path(&data_dir.join("logs")),
        portable,
    }
}

/// Portable mode is selected by a `portable.flag` file placed next to the
/// executable. Otherwise the app uses the per-user application data directory
/// supplied by Tauri (`%APPDATA%\<identifier>` on Windows).
pub fn resolve_paths_from(exe_dir: &Path, standard_data_dir: &Path) -> AppPaths {
    let portable = exe_dir.join(PORTABLE_FLAG_FILE).is_file();
    let data_dir = if portable {
        exe_dir.join("data")
    } else {
        standard_data_dir.to_path_buf()
    };
    build_paths(exe_dir, &data_dir, portable)
}

pub fn ensure_data_directories(paths: &AppPaths) -> io::Result<()> {
    for directory in [
        &paths.data_dir,
        &paths.images_dir,
        &paths.icons_dir,
        &paths.backups_dir,
        &paths.logs_dir,
    ] {
        fs::create_dir_all(directory)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn resolves_standard_mode_paths() {
        let root = tempdir().unwrap();
        let exe_dir = root.path().join("app");
        fs::create_dir_all(&exe_dir).unwrap();
        let app_data_dir = root.path().join("appdata").join("com.galmanager.app");

        let paths = resolve_paths_from(&exe_dir, &app_data_dir);

        assert!(!paths.portable);
        assert_eq!(paths.exe_dir, exe_dir.display().to_string());
        assert_eq!(paths.data_dir, app_data_dir.display().to_string());
        assert_eq!(
            paths.db_path,
            app_data_dir.join("galmanager.sqlite3").display().to_string()
        );
        assert_eq!(
            paths.backups_dir,
            app_data_dir.join("backups").display().to_string()
        );
        assert_eq!(paths.logs_dir, app_data_dir.join("logs").display().to_string());
    }

    #[test]
    fn resolves_portable_mode_paths() {
        let root = tempdir().unwrap();
        let exe_dir = root.path().join("app");
        fs::create_dir_all(&exe_dir).unwrap();
        fs::write(exe_dir.join(PORTABLE_FLAG_FILE), "").unwrap();
        let app_data_dir = root.path().join("appdata").join("com.galmanager.app");

        let paths = resolve_paths_from(&exe_dir, &app_data_dir);

        assert!(paths.portable);
        assert_eq!(
            paths.data_dir,
            exe_dir.join("data").display().to_string()
        );
        assert_eq!(
            paths.db_path,
            exe_dir
                .join("data")
                .join("galmanager.sqlite3")
                .display()
                .to_string()
        );
        assert!(!app_data_dir.exists());
    }

    #[test]
    fn creates_data_directories_idempotently() {
        let root = tempdir().unwrap();
        let exe_dir = root.path().join("app");
        fs::create_dir_all(&exe_dir).unwrap();
        fs::write(exe_dir.join(PORTABLE_FLAG_FILE), "").unwrap();
        let paths = resolve_paths_from(&exe_dir, &root.path().join("appdata"));

        ensure_data_directories(&paths).unwrap();
        ensure_data_directories(&paths).unwrap();

        for directory in [
            &paths.data_dir,
            &paths.images_dir,
            &paths.icons_dir,
            &paths.backups_dir,
            &paths.logs_dir,
        ] {
            assert!(Path::new(directory).is_dir(), "{directory} 应已创建");
        }
        assert!(!Path::new(&paths.db_path).exists());
    }
}
