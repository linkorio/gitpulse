#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod export;
use export::{save_csv, save_settings};
use gitpulse::Source;
use std::sync::{Arc, Mutex};

#[derive(Default)]
struct Connection {
    initial: Arc<Option<Source>>,
    // Активный сервер идёт первым. При отключении возвращаемся к предыдущему.
    sessions: Mutex<Vec<Arc<Option<Source>>>>,
}

impl Connection {
    fn current(&self) -> Arc<Option<Source>> {
        self.sessions
            .lock()
            .unwrap()
            .first()
            .cloned()
            .unwrap_or_else(|| self.initial.clone())
    }

    fn activate(&self, candidate: Source) {
        let mut sessions = self.sessions.lock().unwrap();
        sessions.retain(|entry| entry.as_ref().as_ref().unwrap().host() != candidate.host());
        sessions.insert(0, Arc::new(Some(candidate)));
    }

    fn select(&self, host: &str) -> Result<(), String> {
        let mut sessions = self.sessions.lock().unwrap();
        let index = sessions
            .iter()
            .position(|entry| entry.as_ref().as_ref().unwrap().host() == host)
            .ok_or("Подключение не найдено.")?;
        sessions[..=index].rotate_right(1);
        Ok(())
    }

    fn remove(&self, host: &str) -> Result<(), String> {
        let mut sessions = self.sessions.lock().unwrap();
        let client = sessions
            .first()
            .and_then(|s| s.as_ref().as_ref())
            .filter(|s| s.host() == host)
            .ok_or("Подключение изменилось. Обновите окно.")?;
        client.clear_history()?;
        sessions.remove(0);
        Ok(())
    }
}

#[tauri::command]
async fn connect(
    source: tauri::State<'_, Connection>,
    host: String,
    token: String,
    proxy: Option<String>,
    proxy_auth: Option<[String; 2]>,
) -> Result<(), String> {
    let candidate = Source::with_proxy_auth(&host, &token, None, proxy.as_deref(), proxy_auth)?;
    candidate.verify().await?;
    source.activate(candidate);
    Ok(())
}

#[tauri::command]
fn connection_settings(source: tauri::State<'_, Connection>) -> Vec<serde_json::Value> {
    source
        .sessions
        .lock()
        .unwrap()
        .iter()
        .filter_map(|s| s.as_ref().as_ref())
        .map(|s| serde_json::json!({"host":s.host(),"proxy":s.session_proxy()}))
        .collect()
}

#[tauri::command]
fn switch_connection(source: tauri::State<'_, Connection>, host: String) -> Result<(), String> {
    source.select(&host)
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
fn disconnect(source: tauri::State<'_, Connection>, host: String) -> Result<(), String> {
    source.remove(&host)
}

#[test]
fn disconnect_only_selected_server() {
    let state = Connection::default();
    let a = "https://gitlab.invalid/one";
    let b = "https://gitlab.invalid/two";
    for host in [a, b, a] {
        state.activate(Source::new(host, "multi-session-demo", None).unwrap());
    }
    assert_eq!(state.sessions.lock().unwrap().len(), 2);
    let retained = state.current();
    assert!(state.select("https://other.invalid").is_err());
    state.select(b).unwrap();
    assert!(state.remove(a).is_err());
    state.remove(b).unwrap();
    assert!(Arc::ptr_eq(&retained, &state.current()));
    assert!(state.select(b).is_err());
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
            save_settings,
            connect,
            disconnect,
            connection_settings,
            switch_connection,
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
