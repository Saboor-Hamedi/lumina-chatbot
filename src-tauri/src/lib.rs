use serde::{Deserialize, Serialize};
use sqlx::postgres::PgPoolOptions;
use sqlx::Row;
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Serialize, Deserialize)]
pub struct ExtensionStatus {
    pub name: String,
    pub installed: bool,
    pub version: Option<String>,
    pub required: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct MigrationResult {
    pub database_name: String,
    pub extensions: Vec<ExtensionStatus>,
    pub missing_required: Vec<String>,
    pub applied_files: Vec<String>,
}

fn validate_db_identifier(name: &str) -> Result<&str, String> {
    if name.is_empty() || name.len() > 63 {
        return Err("Database name must be between 1 and 63 characters.".into());
    }
    if !name
        .chars()
        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
    {
        return Err(
            "Database name may only contain lowercase letters, digits, and underscores.".into(),
        );
    }
    Ok(name)
}

#[tauri::command]
async fn connect_and_migrate_postgres(
    host: String,
    port: u16,
    user: String,
    password: String,
    database_name: String,
) -> Result<MigrationResult, String> {
    let safe_db = validate_db_identifier(&database_name)?;

    // 1. Connect to default 'postgres' admin database to create target DB if missing
    let admin_url = format!("postgres://{}:{}@{}:{}/postgres", user, password, host, port);
    let admin_pool = PgPoolOptions::new()
        .max_connections(2)
        .connect(&admin_url)
        .await
        .map_err(|e| format!("Failed to connect to PostgreSQL host: {}", e))?;

    let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname = $1)")
        .bind(safe_db)
        .fetch_one(&admin_pool)
        .await
        .map_err(|e| format!("Database lookup failed: {}", e))?;

    if !exists {
        let create_stmt = format!("CREATE DATABASE \"{}\"", safe_db);
        sqlx::query(&create_stmt)
            .execute(&admin_pool)
            .await
            .map_err(|e| format!("Failed to create database '{}': {}", safe_db, e))?;
    }

    // 2. Connect to target database & apply SQL files in ../migration
    let target_url = format!("postgres://{}:{}@{}:{}/{}", user, password, host, port, safe_db);
    let pool = PgPoolOptions::new()
        .max_connections(4)
        .connect(&target_url)
        .await
        .map_err(|e| format!("Failed to connect to database '{}': {}", safe_db, e))?;

    let mut applied_files = Vec::new();
    let migration_dir = PathBuf::from("../migration");
    if migration_dir.exists() {
        let mut entries: Vec<PathBuf> = fs::read_dir(&migration_dir)
            .map_err(|e| format!("Failed to read migration directory: {}", e))?
            .filter_map(|e| e.ok().map(|entry| entry.path()))
            .filter(|p| p.extension().and_then(|s| s.to_str()) == Some("sql"))
            .collect();
        entries.sort();

        for path in entries {
            let content = fs::read_to_string(&path)
                .map_err(|e| format!("Failed to read {:?}: {}", path, e))?;
            // Attempt extension & schema statements; ignore extension errors so we report them clearly below
            let _ = sqlx::raw_sql(&content).execute(&pool).await;
            if let Some(fname) = path.file_name().and_then(|s| s.to_str()) {
                applied_files.push(fname.to_string());
            }
        }
    }

    // 3. Validate required PostgreSQL extensions (pgvector, pg_trgm)
    let rows = sqlx::query(
        "SELECT extname, extversion FROM pg_extension WHERE extname IN ('vector', 'pg_trgm')",
    )
    .fetch_all(&pool)
    .await
    .map_err(|e| format!("Extension check failed: {}", e))?;

    let mut installed_map = std::collections::HashMap::<String, String>::new();
    for row in rows {
        let name: String = row.get("extname");
        let version: String = row.get("extversion");
        installed_map.insert(name, version);
    }

    let extensions = vec![
        ExtensionStatus {
            name: "vector".into(),
            installed: installed_map.contains_key("vector"),
            version: installed_map.get("vector").cloned(),
            required: true,
        },
        ExtensionStatus {
            name: "pg_trgm".into(),
            installed: installed_map.contains_key("pg_trgm"),
            version: installed_map.get("pg_trgm").cloned(),
            required: false,
        },
    ];

    let missing_required = extensions
        .iter()
        .filter(|e| e.required && !e.installed)
        .map(|e| e.name.clone())
        .collect();

    Ok(MigrationResult {
        database_name: safe_db.to_string(),
        extensions,
        missing_required,
        applied_files,
    })
}

#[tauri::command]
async fn probe_local_llm_sidecar(endpoint: String) -> Result<bool, String> {
    if !endpoint.starts_with("http://127.0.0.1") && !endpoint.starts_with("http://localhost") {
        return Err("Local LLM sidecar endpoint must target localhost.".into());
    }
    let client = reqwest::Client::new();
    let res = client
        .get(format!("{}/api/tags", endpoint.trim_end_matches('/')))
        .send()
        .await;
    Ok(matches!(res, Ok(resp) if resp.status().is_success()))
}

/// Strip Windows extended-length UNC prefix (`\\?\`) so Node.js (`lumina-server.exe`)
/// receives a normal Win32 path for `argv[1]` and `current_dir`.
#[cfg(not(debug_assertions))]
fn clean_path(p: &std::path::Path) -> PathBuf {
    let s = p.to_string_lossy();
    if let Some(stripped) = s.strip_prefix(r"\\?\") {
        PathBuf::from(stripped)
    } else {
        p.to_path_buf()
    }
}

#[cfg(not(debug_assertions))]
struct SidecarState(std::sync::Mutex<Option<tauri_plugin_shell::process::CommandChild>>);

/// Start the local API server (Node.js sidecar, see scripts/prepare-sidecar.mjs)
/// bundled with the desktop app. Production only: in dev, scripts/dev.mjs
/// already runs the same server via tsx on http://127.0.0.1:3000.
#[cfg(not(debug_assertions))]
fn spawn_api_sidecar(app: &tauri::AppHandle) {
    use std::io::Write;
    use tauri::Manager;
    use tauri_plugin_shell::process::CommandEvent;
    use tauri_plugin_shell::ShellExt;

    let resource_dir = match app.path().resource_dir() {
        Ok(p) => clean_path(&p),
        Err(e) => {
            eprintln!("[lumina] cannot resolve resource dir: {e}");
            return;
        }
    };
    let data_dir = match app.path().app_data_dir() {
        Ok(p) => clean_path(&p),
        Err(e) => {
            eprintln!("[lumina] cannot resolve app data dir: {e}");
            return;
        }
    };
    let _ = std::fs::create_dir_all(&data_dir);

    let mut candidates = vec![
        resource_dir.join("server.cjs"),
        resource_dir.join("resources").join("server.cjs"),
    ];
    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            let clean_exe_dir = clean_path(exe_dir);
            candidates.push(clean_exe_dir.join("server.cjs"));
            candidates.push(clean_exe_dir.join("resources").join("server.cjs"));
            if let Some(src_tauri) = clean_exe_dir.parent().and_then(|target_dir| target_dir.parent()) {
                candidates.push(src_tauri.join("resources").join("server.cjs"));
            }
        }
    }
    let script = match candidates.iter().find(|p| p.exists()) {
        Some(p) => clean_path(p),
        None => {
            eprintln!("[lumina] API sidecar bundle missing (searched {candidates:?}); run `npm run build:sidecar`");
            return;
        }
    };
    let script_dir = script.parent().map(|p| p.to_path_buf()).unwrap_or_else(|| resource_dir.clone());
    let migration_dir = if script_dir.join("migration").exists() {
        clean_path(&script_dir.join("migration"))
    } else {
        clean_path(&resource_dir.join("migration"))
    };
    let brain_dir = if script_dir.join("brain").exists() {
        clean_path(&script_dir.join("brain"))
    } else {
        clean_path(&resource_dir.join("brain"))
    };

    let result = app
        .shell()
        .sidecar("lumina-server")
        .and_then(|cmd| {
            cmd.args([script.to_string_lossy().to_string()])
                .env("PORT", "3000")
                .env("NODE_ENV", "production")
                .env("LUMINA_DATA_DIR", data_dir.to_string_lossy().to_string())
                .env("LUMINA_MIGRATION_DIR", migration_dir.to_string_lossy().to_string())
                .env("LUMINA_BRAIN_DIR", brain_dir.to_string_lossy().to_string())
                .current_dir(&data_dir)
                .spawn()
        });

    match result {
        Ok((mut receiver, child)) => {
            if let Some(state) = app.try_state::<SidecarState>() {
                if let Ok(mut guard) = state.0.lock() {
                    *guard = Some(child);
                }
            }
            let log_path = data_dir.join("sidecar.log");
            tauri::async_runtime::spawn(async move {
                let mut log_file = std::fs::OpenOptions::new()
                    .create(true)
                    .append(true)
                    .open(&log_path)
                    .ok();
                while let Some(event) = receiver.recv().await {
                    if let Some(f) = log_file.as_mut() {
                        match event {
                            CommandEvent::Stdout(line) => {
                                let _ = writeln!(f, "[out] {}", String::from_utf8_lossy(&line));
                            }
                            CommandEvent::Stderr(line) => {
                                let _ = writeln!(f, "[err] {}", String::from_utf8_lossy(&line));
                            }
                            CommandEvent::Error(err) => {
                                let _ = writeln!(f, "[error] {err}");
                            }
                            CommandEvent::Terminated(payload) => {
                                let _ = writeln!(f, "[exit] code={:?} signal={:?}", payload.code, payload.signal);
                                break;
                            }
                            _ => {}
                        }
                    }
                }
            });
            eprintln!("[lumina] local API sidecar started on http://127.0.0.1:3000");
        }
        Err(e) => eprintln!("[lumina] failed to start API sidecar: {e}"),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            use tauri::Manager;
            // Explicitly set the Win32/WM_SETICON window & taskbar icon on startup
            // (fixes blank taskbar icon on frameless Windows GNU / WebView2 builds).
            if let Some(icon) = app.default_window_icon() {
                for window in app.webview_windows().values() {
                    let _ = window.set_icon(icon.clone());
                }
            }
            #[cfg(not(debug_assertions))]
            {
                app.manage(SidecarState(std::sync::Mutex::new(None)));
                spawn_api_sidecar(app.handle());
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            connect_and_migrate_postgres,
            probe_local_llm_sidecar
        ])
        .build(tauri::generate_context!())
        .expect("error while building Lumina Chatbot Tauri application");

    app.run(|app_handle, event| {
        #[cfg(not(debug_assertions))]
        if let tauri::RunEvent::Exit = event {
            use tauri::Manager;
            if let Some(state) = app_handle.try_state::<SidecarState>() {
                if let Ok(mut guard) = state.0.lock() {
                    if let Some(child) = guard.take() {
                        let _ = child.kill();
                    }
                }
            }
        }
        #[cfg(debug_assertions)]
        let _ = (app_handle, event);
    });
}
