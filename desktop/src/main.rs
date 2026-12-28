#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod export;
use export::save_csv;
use gitpulse::Source;
use std::sync::{Arc, Mutex};

#[derive(Default)]
struct Connection {
    initial: Arc<Option<Source>>,
    active: Mutex<Option<Arc<Option<Source>>>>,
}

impl Connection {
    fn current(&self) -> Arc<Option<Source>> {
        self.active
            .lock()
            .unwrap()
            .clone()
            .unwrap_or_else(|| self.initial.clone())
    }
}

#[tauri::command]
async fn connect(
    source: tauri::State<'_, Connection>,
    host: String,
    token: String,
    proxy: Option<String>,
) -> Result<(), String> {
    let candidate = Source::with_proxy(&host, &token, None, proxy.as_deref())?;
    candidate.verify().await?;
    *source.active.lock().unwrap() = Some(Arc::new(Some(candidate)));
    Ok(())
}

#[tauri::command]
fn connection_settings(source: tauri::State<'_, Connection>) -> Option<serde_json::Value> {
    let active = source.active.lock().unwrap();
    let candidate = active.as_deref()?.as_ref()?;
    Some(serde_json::json!({"host":candidate.host(),"proxy":candidate.session_proxy()}))
}

#[tauri::command]
fn team_host(source: tauri::State<'_, Connection>) -> Option<String> {
    source
        .current()
        .as_ref()
        .as_ref()
        .map(|s| s.host().to_owned())
}

#[tauri::command]
fn disconnect(source: tauri::State<'_, Connection>) {
    *source.active.lock().unwrap() = None;
}

#[tauri::command]
async fn dashboard(
    source: tauri::State<'_, Connection>,
    project: Option<u64>,
) -> Result<serde_json::Value, String> {
    gitpulse::snapshot(&source.current(), project).await
}

#[tauri::command]
async fn projects(source: tauri::State<'_, Connection>) -> Result<serde_json::Value, String> {
    gitpulse::projects(&source.current()).await
}

#[tauri::command]
async fn lines(
    source: tauri::State<'_, Connection>,
    query: String,
) -> Result<serde_json::Value, String> {
    gitpulse::lines(&source.current(), &query).await
}

#[tauri::command]
async fn activity(
    source: tauri::State<'_, Connection>,
    query: String,
) -> Result<serde_json::Value, String> {
    gitpulse::activity(&source.current(), &query).await
}

#[tauri::command]
async fn team(
    app: tauri::AppHandle,
    source: tauri::State<'_, Connection>,
    query: String,
    roster: Option<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    use tauri::Manager;
    let config = app.path().app_config_dir().map_err(|e| e.to_string())?;
    let mut path = config.join("team.json");
    let uses_file = roster
        .as_ref()
        .is_none_or(|value| value.get("aliases").is_some());
    if uses_file && !path.exists() && std::path::Path::new("team.json").is_file() {
        path = "team.json".into();
    }
    gitpulse::team_report(&source.current(), &query, &path, roster).await
}

#[tauri::command]
fn page_templates() -> serde_json::Value {
    serde_json::json!({
        "/":include_str!("../../ui/index.html"),
        "/person.html":include_str!("../../ui/person.html"),
        "/project.html":include_str!("../../ui/project.html"),
    })
}

fn main() {
    let source = gitpulse::Source::from_env().expect("Check GitLab environment variables");
    tauri::Builder::default()
        .setup(|app| {
            use std::io::Write;
            use tauri::Manager;
            if let Ok(dir) = app.path().app_config_dir() {
                let template = dir.join("team.example.json");
                if std::fs::create_dir_all(dir).is_ok()
                    && let Ok(mut file) = std::fs::File::create_new(template)
                {
                    file.write_all(include_bytes!("../../team.example.json"))?;
                }
            }
            Ok(())
        })
        .manage(Connection {
            initial: Arc::new(source),
            ..Default::default()
        })
        .invoke_handler(tauri::generate_handler![
            page_templates,
            connect,
            disconnect,
            connection_settings,
            team_host,
            dashboard,
            activity,
            lines,
            team,
            projects,
            save_csv
        ])
        .run(tauri::generate_context!())
        .expect("GitPulse desktop failed");
}
