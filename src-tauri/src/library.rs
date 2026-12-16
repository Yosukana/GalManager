use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};

const AUXILIARY_PREFIXES: &[&str] = &[
    "unins",
    "uninstall",
    "setup",
    "install",
    "vcredist",
    "vc_redist",
    "dxsetup",
    "dxwebsetup",
    "directx",
    "redist",
    "crash",
    "unitycrashhandler",
    "updater",
    "update",
    "config",
    "configure",
    "oalinst",
    "physx",
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExeCandidate {
    pub path: String,
    pub file_name: String,
    pub size_bytes: u64,
    pub auxiliary: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedGame {
    pub directory_path: String,
    pub folder_name: String,
    pub exe_candidates: Vec<ExeCandidate>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedRoot {
    pub path: String,
    pub accessible: bool,
    pub error: Option<String>,
    pub games: Vec<ScannedGame>,
}

pub fn is_auxiliary_executable(file_name: &str) -> bool {
    let lower = file_name.to_ascii_lowercase();
    let stem = lower.strip_suffix(".exe").unwrap_or(&lower);
    AUXILIARY_PREFIXES
        .iter()
        .any(|prefix| stem == *prefix || stem.starts_with(prefix))
}

fn normalized_name(value: &str) -> String {
    value
        .chars()
        .filter(|character| character.is_alphanumeric())
        .flat_map(|character| character.to_lowercase())
        .collect()
}

fn name_match_score(folder_name: &str, file_name: &str) -> u32 {
    let folder = normalized_name(folder_name);
    let lower = file_name.to_ascii_lowercase();
    let stem = lower.strip_suffix(".exe").unwrap_or(&lower);
    let executable = normalized_name(stem);
    if folder.is_empty() || executable.is_empty() {
        return 0;
    }
    if folder == executable {
        100
    } else if folder.contains(&executable) || executable.contains(&folder) {
        50
    } else {
        0
    }
}

fn sort_candidates(candidates: &mut [ExeCandidate], folder_name: &str) {
    candidates.sort_by(|left, right| {
        left.auxiliary
            .cmp(&right.auxiliary)
            .then_with(|| {
                name_match_score(folder_name, &right.file_name)
                    .cmp(&name_match_score(folder_name, &left.file_name))
            })
            .then_with(|| right.size_bytes.cmp(&left.size_bytes))
            .then_with(|| {
                left.file_name
                    .to_ascii_lowercase()
                    .cmp(&right.file_name.to_ascii_lowercase())
            })
    });
}

fn list_executable_candidates_in(folder: &Path, folder_name: &str) -> Vec<ExeCandidate> {
    let mut candidates = Vec::new();
    let Ok(entries) = fs::read_dir(folder) else {
        return candidates;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let file_name = entry.file_name().to_string_lossy().into_owned();
        if !file_name.to_ascii_lowercase().ends_with(".exe") {
            continue;
        }
        let size_bytes = entry.metadata().map(|metadata| metadata.len()).unwrap_or(0);
        candidates.push(ExeCandidate {
            path: path.to_string_lossy().into_owned(),
            file_name: file_name.clone(),
            size_bytes,
            auxiliary: is_auxiliary_executable(&file_name),
        });
    }
    sort_candidates(&mut candidates, folder_name);
    candidates
}

pub fn scan_root(root: &str) -> ScannedRoot {
    let path = Path::new(root);
    if !path.exists() {
        return ScannedRoot {
            path: root.to_string(),
            accessible: false,
            error: Some(format!("库目录不存在：{root}")),
            games: Vec::new(),
        };
    }
    if !path.is_dir() {
        return ScannedRoot {
            path: root.to_string(),
            accessible: false,
            error: Some(format!("库目录不是文件夹：{root}")),
            games: Vec::new(),
        };
    }
    let entries = match fs::read_dir(path) {
        Ok(entries) => entries,
        Err(error) => {
            return ScannedRoot {
                path: root.to_string(),
                accessible: false,
                error: Some(format!("无法读取库目录 {root}：{error}")),
                games: Vec::new(),
            };
        }
    };

    let mut games = Vec::new();
    for entry in entries.flatten() {
        let directory = entry.path();
        if !directory.is_dir() {
            continue;
        }
        let folder_name = entry.file_name().to_string_lossy().into_owned();
        let exe_candidates = list_executable_candidates_in(&directory, &folder_name);
        games.push(ScannedGame {
            directory_path: directory.to_string_lossy().into_owned(),
            folder_name,
            exe_candidates,
        });
    }
    games.sort_by(|left, right| {
        left.folder_name
            .to_lowercase()
            .cmp(&right.folder_name.to_lowercase())
            .then_with(|| left.directory_path.cmp(&right.directory_path))
    });

    ScannedRoot {
        path: root.to_string(),
        accessible: true,
        error: None,
        games,
    }
}

#[tauri::command]
pub fn scan_library_roots(roots: Vec<String>) -> Vec<ScannedRoot> {
    roots.iter().map(|root| scan_root(root)).collect()
}

#[tauri::command]
pub fn scan_library_root(root: String) -> Result<ScannedRoot, String> {
    let scan = scan_root(&root);
    if scan.accessible {
        Ok(scan)
    } else {
        Err(scan.error.unwrap_or_else(|| format!("无法访问库目录：{root}")))
    }
}

#[tauri::command]
pub fn list_game_executables(directory: String) -> Result<Vec<ExeCandidate>, String> {
    let folder = PathBuf::from(&directory);
    if !folder.is_dir() {
        return Err(format!("游戏目录不存在：{directory}"));
    }
    let folder_name = folder
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    Ok(list_executable_candidates_in(&folder, &folder_name))
}

pub fn parse_command_line(input: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;
    let mut has_token = false;
    let mut characters = input.chars().peekable();

    while let Some(character) = characters.next() {
        match character {
            '"' => {
                in_quotes = !in_quotes;
                has_token = true;
            }
            '\\' => {
                let mut backslashes = 1;
                while characters.peek() == Some(&'\\') {
                    characters.next();
                    backslashes += 1;
                }
                if characters.peek() == Some(&'"') {
                    for _ in 0..backslashes / 2 {
                        current.push('\\');
                    }
                    if backslashes % 2 == 1 {
                        current.push('"');
                    } else {
                        in_quotes = !in_quotes;
                    }
                    characters.next();
                } else {
                    for _ in 0..backslashes {
                        current.push('\\');
                    }
                }
                has_token = true;
            }
            value if value.is_whitespace() && !in_quotes => {
                if has_token {
                    args.push(std::mem::take(&mut current));
                    has_token = false;
                }
            }
            value => {
                current.push(value);
                has_token = true;
            }
        }
    }
    if has_token {
        args.push(current);
    }
    args
}

fn build_launch_target(
    exe_path: &str,
    working_dir: Option<&str>,
    launch_args: Option<&str>,
) -> Result<(PathBuf, PathBuf, Vec<String>), String> {
    let executable = PathBuf::from(exe_path.trim());
    if exe_path.trim().is_empty() {
        return Err("启动文件不能为空".to_string());
    }
    if !executable.is_file() {
        return Err(format!("启动文件不存在：{exe_path}"));
    }
    let is_exe = executable
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("exe"));
    if !is_exe {
        return Err("启动文件必须是 .exe 可执行程序".to_string());
    }

    let working_directory = match working_dir.map(str::trim).filter(|value| !value.is_empty()) {
        Some(directory) => {
            let folder = PathBuf::from(directory);
            if !folder.is_dir() {
                return Err(format!("工作目录不存在：{directory}"));
            }
            folder
        }
        None => executable
            .parent()
            .ok_or_else(|| "无法确定启动文件所在目录".to_string())?
            .to_path_buf(),
    };
    Ok((
        executable,
        working_directory,
        parse_command_line(launch_args.unwrap_or("")),
    ))
}

#[tauri::command]
pub fn launch_game(
    exe_path: String,
    working_dir: Option<String>,
    launch_args: Option<String>,
) -> Result<u32, String> {
    let (executable, working_directory, args) =
        build_launch_target(&exe_path, working_dir.as_deref(), launch_args.as_deref())?;
    let mut command = Command::new(executable);
    command.args(args).current_dir(working_directory);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
        command.creation_flags(CREATE_NEW_PROCESS_GROUP);
    }
    let child = command
        .spawn()
        .map_err(|error| format!("启动游戏失败：{error}"))?;
    Ok(child.id())
}

#[tauri::command]
pub fn open_directory(path: String) -> Result<(), String> {
    let target = PathBuf::from(path.trim());
    if !target.is_dir() {
        return Err(format!("目录不存在：{path}"));
    }
    Command::new("explorer.exe")
        .arg(&target)
        .spawn()
        .map_err(|error| format!("无法打开目录：{error}"))?;
    Ok(())
}

fn validate_external_url(url: &str) -> Result<String, String> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err("链接不能为空".to_string());
    }
    if !trimmed.starts_with("https://") {
        return Err("只能打开 https 链接".to_string());
    }
    if trimmed.chars().any(char::is_whitespace) {
        return Err("链接格式不正确".to_string());
    }
    Ok(trimmed.to_string())
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), String> {
    let target = validate_external_url(&url)?;
    Command::new("rundll32.exe")
        .args(["url.dll,FileProtocolHandler", &target])
        .spawn()
        .map_err(|error| format!("无法打开链接：{error}"))?;
    Ok(())
}

#[derive(Default)]
pub struct LibraryWatcherState {
    watchers: Mutex<Vec<RecommendedWatcher>>,
}

#[tauri::command]
pub fn set_library_watches(
    app: AppHandle,
    state: State<'_, LibraryWatcherState>,
    roots: Vec<String>,
) -> Result<(), String> {
    let mut guard = state
        .watchers
        .lock()
        .map_err(|_| "无法锁定库目录监听器".to_string())?;
    guard.clear();
    for root in roots {
        let path = PathBuf::from(root.trim());
        if !path.is_dir() {
            continue;
        }
        let app_handle = app.clone();
        let event_root = root;
        let mut watcher = notify::recommended_watcher(
            move |event: Result<Event, notify::Error>| {
                if event.is_ok() {
                    let _ = app_handle.emit("library-changed", event_root.clone());
                }
            },
        )
        .map_err(|error| format!("无法创建库目录监听器：{error}"))?;
        watcher
            .watch(&path, RecursiveMode::NonRecursive)
            .map_err(|error| format!("无法监听库目录 {path:?}：{error}"))?;
        guard.push(watcher);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn marks_auxiliary_executables() {
        assert!(is_auxiliary_executable("unins000.exe"));
        assert!(is_auxiliary_executable("vcredist_x64.exe"));
        assert!(is_auxiliary_executable("config.exe"));
        assert!(!is_auxiliary_executable("Game.exe"));
        assert!(!is_auxiliary_executable("launcher.exe"));
    }

    #[test]
    fn scans_first_level_directories_and_candidates() {
        let root = tempdir().unwrap();
        let game_a = root.path().join("GameA");
        let game_b = root.path().join("GameB");
        fs::create_dir_all(&game_a).unwrap();
        fs::create_dir_all(&game_b).unwrap();
        fs::write(game_a.join("GameA.exe"), b"game").unwrap();
        fs::write(game_a.join("readme.txt"), b"text").unwrap();
        fs::write(game_b.join("日本語版.exe"), b"jp").unwrap();
        fs::write(game_b.join("中文版.exe"), b"zh").unwrap();
        fs::write(game_b.join("unins000.exe"), b"uninstall").unwrap();
        fs::write(root.path().join("loose.txt"), b"not a game").unwrap();

        let scan = scan_root(&root.path().to_string_lossy());
        assert!(scan.accessible);
        assert!(scan.error.is_none());
        assert_eq!(scan.games.len(), 2);
        let names: Vec<_> = scan.games.iter().map(|game| game.folder_name.as_str()).collect();
        assert_eq!(names, vec!["GameA", "GameB"]);

        let first = &scan.games[0];
        assert_eq!(first.exe_candidates.len(), 1);
        assert_eq!(first.exe_candidates[0].file_name, "GameA.exe");
        assert!(!first.exe_candidates[0].auxiliary);

        let second = &scan.games[1];
        assert_eq!(second.exe_candidates.len(), 3);
        assert!(second.exe_candidates.last().unwrap().auxiliary);
    }

    #[test]
    fn reports_missing_root() {
        let root = tempdir().unwrap();
        let missing = root.path().join("missing");
        let scan = scan_root(&missing.to_string_lossy());
        assert!(!scan.accessible);
        assert!(scan.games.is_empty());
        assert!(scan.error.unwrap().contains("不存在"));
        assert!(scan_library_root(missing.to_string_lossy().into_owned()).is_err());
    }

    #[test]
    fn lists_executables_for_directory() {
        let root = tempdir().unwrap();
        fs::write(root.path().join("Game.exe"), b"exe").unwrap();
        fs::write(root.path().join("setup.exe"), b"setup").unwrap();
        let candidates = list_game_executables(root.path().to_string_lossy().into_owned()).unwrap();
        assert_eq!(candidates.len(), 2);
        assert!(!candidates[0].auxiliary);
        assert_eq!(candidates[0].file_name, "Game.exe");
        assert!(!list_game_executables(root.path().join("missing").to_string_lossy().into_owned()).is_ok());
    }

    #[test]
    fn parses_quoted_command_line() {
        assert_eq!(
            parse_command_line(r#"--window 1280x720 "path with spaces" \"quoted\""#),
            vec!["--window", "1280x720", "path with spaces", "\"quoted\""]
        );
        assert_eq!(parse_command_line(""), Vec::<String>::new());
    }

    #[test]
    fn validates_launch_targets() {
        let root = tempdir().unwrap();
        let exe = root.path().join("Game.exe");
        fs::write(&exe, b"exe").unwrap();
        let (resolved, working, args) =
            build_launch_target(&exe.to_string_lossy(), None, Some("--test")).unwrap();
        assert_eq!(resolved, exe);
        assert_eq!(working, root.path());
        assert_eq!(args, vec!["--test"]);
        assert!(build_launch_target("", None, None).is_err());
        assert!(build_launch_target(&root.path().join("missing.exe").to_string_lossy(), None, None).is_err());
        let text = root.path().join("readme.txt");
        fs::write(&text, b"text").unwrap();
        assert!(build_launch_target(&text.to_string_lossy(), None, None).is_err());
        assert!(build_launch_target(&exe.to_string_lossy(), Some(&root.path().join("missing").to_string_lossy()), None).is_err());
        assert!(open_directory(root.path().join("missing").to_string_lossy().into_owned()).is_err());
    }

    #[test]
    fn validates_external_links() {
        assert_eq!(
            validate_external_url(" https://vndb.org/v9001 ").unwrap(),
            "https://vndb.org/v9001"
        );
        assert!(validate_external_url("http://vndb.org/v9001").is_err());
        assert!(validate_external_url("javascript:alert(1)").is_err());
        assert!(validate_external_url("https://vndb.org/ has space").is_err());
        assert!(validate_external_url("  ").is_err());
    }
}
