use gitpulse::Source;
use std::{env, io, sync::Arc, time::Duration};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    time::timeout,
};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()?
        .block_on(run())
}

async fn run() -> Result<(), Box<dyn std::error::Error>> {
    let source = Arc::new(Source::from_env()?);
    let listener = match TcpListener::bind("127.0.0.1:3000").await {
        Err(e) if e.kind() == io::ErrorKind::AddrInUse => {
            TcpListener::bind("127.0.0.1:3001").await?
        }
        result => result?,
    };
    let addr = listener.local_addr()?;
    println!(
        "GitPulse • http://{addr} • {} • Ctrl+C to stop",
        if source.is_some() { "GitLab" } else { "Demo" }
    );
    if env::args().any(|a| a == "--desktop") {
        let mut opened = false;
        for bin in browsers() {
            if std::process::Command::new(bin)
                .env_remove("GITLAB_TOKEN")
                .arg(format!("--app=http://{addr}"))
                .spawn()
                .is_ok()
            {
                opened = true;
                break;
            }
        }
        if !opened {
            eprintln!("Install Edge/Chrome or open the URL above.")
        }
    }
    let slots = Arc::new(tokio::sync::Semaphore::new(32));
    loop {
        let permit = slots.clone().acquire_owned().await?;
        let (socket, _) = listener.accept().await?;
        let state = source.clone();
        tokio::spawn(async move {
            let _permit = permit;
            let _ = timeout(Duration::from_secs(135), handle(socket, &state)).await;
        });
    }
}
fn browsers() -> Vec<String> {
    if cfg!(windows) {
        return ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"]
            .iter()
            .filter_map(|k| env::var(k).ok())
            .flat_map(|dir| {
                [
                    format!("{dir}/Microsoft/Edge/Application/msedge.exe"),
                    format!("{dir}/Google/Chrome/Application/chrome.exe"),
                ]
            })
            .collect();
    }
    if cfg!(target_os = "macos") {
        return vec![
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome".into(),
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge".into(),
        ];
    }
    ["chromium", "google-chrome", "microsoft-edge"]
        .map(String::from)
        .to_vec()
}
fn allowed(headers: &[httparse::Header], port: u16) -> bool {
    let mut hosts = 0;
    for h in headers {
        if h.name.eq_ignore_ascii_case("host") {
            hosts += 1;
            if h.value != format!("127.0.0.1:{port}").as_bytes()
                && h.value != format!("localhost:{port}").as_bytes()
            {
                return false;
            }
        }
        if h.name.eq_ignore_ascii_case("sec-fetch-site")
            && !matches!(h.value, b"none" | b"same-origin")
        {
            return false;
        }
    }
    hosts == 1
}
fn request_source(headers: &[httparse::Header]) -> Result<Option<Source>, String> {
    let mut host = None;
    let mut token = None;
    let mut proxy = None;
    let mut proxy_auth = None;
    for h in headers {
        let field = if h.name.eq_ignore_ascii_case("x-gitlab-host") {
            &mut host
        } else if h.name.eq_ignore_ascii_case("x-gitlab-token") {
            &mut token
        } else if h.name.eq_ignore_ascii_case("x-gitlab-proxy") {
            &mut proxy
        } else if h.name.eq_ignore_ascii_case("x-gitlab-proxy-auth") {
            &mut proxy_auth
        } else {
            continue;
        };
        if field.is_some() {
            return Err("Повтор параметров GitLab".into());
        }
        *field = Some(std::str::from_utf8(h.value).map_err(|_| "Некорректные настройки GitLab")?);
    }
    match (host, token) {
        (None, None) if proxy.is_none() && proxy_auth.is_none() => Ok(None),
        (Some(host), Some(token)) => {
            let auth = proxy_auth
                .map(serde_json::from_str::<[String; 2]>)
                .transpose()
                .map_err(|_| "Проверьте логин и пароль прокси.")?;
            Source::with_proxy_auth(host, token, None, proxy, auth).map(Some)
        }
        _ => Err("Укажите адрес и токен GitLab.".into()),
    }
}

async fn handle(mut socket: TcpStream, source: &Option<Source>) -> io::Result<()> {
    let mut buf = [0; 16384];
    let mut used = 0;
    let (path, custom, body_start, body_len) = loop {
        let n = timeout(Duration::from_secs(5), socket.read(&mut buf[used..])).await??;
        if n == 0 {
            return Ok(());
        }
        used += n;
        let mut headers = [httparse::EMPTY_HEADER; 64];
        let mut request = httparse::Request::new(&mut headers);
        match request.parse(&buf[..used]) {
            Ok(httparse::Status::Partial) => continue,
            Ok(httparse::Status::Complete(start))
                if allowed(request.headers, socket.local_addr()?.port()) =>
            {
                let path = request.path.unwrap_or("");
                let length = match request.method {
                    Some("POST") if path == "/api/disconnect" => 0,
                    Some("GET") if path.split('?').next() != Some("/api/disconnect") => 0,
                    Some("POST") if path.split('?').next() == Some("/api/team") => {
                        let Some(len) = roster_length(request.headers) else {
                            return respond(
                                &mut socket,
                                "400 Bad Request",
                                "application/json",
                                r#"{"error":"Проверьте размер и формат состава команды."}"#,
                            )
                            .await;
                        };
                        len
                    }
                    _ => {
                        return respond(&mut socket, "403 Forbidden", "text/plain", "Forbidden")
                            .await;
                    }
                };
                break (path, request_source(request.headers), start, length);
            }
            _ => return respond(&mut socket, "403 Forbidden", "text/plain", "Forbidden").await,
        }
    };
    let (route, query) = path.split_once('?').unwrap_or((path, ""));
    let custom = match custom {
        Ok(value) => value,
        Err(error) => {
            return respond(
                &mut socket,
                "400 Bad Request",
                "application/json",
                &serde_json::json!({"error":error}).to_string(),
            )
            .await;
        }
    };
    let source = if custom.is_some() { &custom } else { source };
    let roster = if body_len > 0 {
        let mut body = vec![0; body_len];
        let n = (used - body_start).min(body_len);
        body[..n].copy_from_slice(&buf[body_start..body_start + n]);
        timeout(Duration::from_secs(5), socket.read_exact(&mut body[n..])).await??;
        match serde_json::from_slice::<serde_json::Value>(&body) {
            Ok(value) if value.is_object() => Some(value),
            _ => {
                return respond(
                    &mut socket,
                    "400 Bad Request",
                    "application/json",
                    r#"{"error":"Некорректный состав команды."}"#,
                )
                .await;
            }
        }
    } else {
        None
    };
    let (mime, body) = match route {
        "/" | "/index.html" => ("text/html", include_str!("../ui/index.html")),
        "/person.html" => ("text/html", include_str!("../ui/person.html")),
        "/team.js" => ("text/javascript", include_str!("../ui/team.js")),
        "/lines.js" => ("text/javascript", include_str!("../ui/lines.js")),
        "/groups.js" => ("text/javascript", include_str!("../ui/groups.js")),
        "/navigation.js" => ("text/javascript", include_str!("../ui/navigation.js")),
        "/i18n.js" => ("text/javascript", include_str!("../ui/i18n.js")),
        "/theme.js" => ("text/javascript", include_str!("../ui/theme.js")),
        "/connection.js" => ("text/javascript", include_str!("../ui/connection.js")),
        "/api/team-host" => {
            let host = source.as_ref().map(Source::host);
            return respond(
                &mut socket,
                "200 OK",
                "application/json",
                &serde_json::json!(host).to_string(),
            )
            .await;
        }
        "/api/connect" | "/api/disconnect" => {
            let result = match custom.as_ref() {
                Some(candidate) if route == "/api/disconnect" => candidate.clear_history(),
                Some(candidate) => candidate.verify().await,
                None => Err("Укажите адрес и токен GitLab.".into()),
            };
            return match result {
                Ok(()) => respond(&mut socket, "200 OK", "application/json", "{}").await,
                Err(error) => {
                    respond(
                        &mut socket,
                        "400 Bad Request",
                        "application/json",
                        &serde_json::json!({"error":error}).to_string(),
                    )
                    .await
                }
            };
        }
        "/calendar.js" => ("text/javascript", include_str!("../ui/calendar.js")),
        "/project.html" => ("text/html", include_str!("../ui/project.html")),
        "/activity.js" => ("text/javascript", include_str!("../ui/activity.js")),
        "/api/activity" | "/api/team" | "/api/lines" => {
            let result = timeout(Duration::from_secs(120), async {
                if route == "/api/lines" {
                    gitpulse::lines(source, query).await
                } else if route == "/api/team" {
                    gitpulse::team_report(source, query, std::path::Path::new("team.json"), roster)
                        .await
                } else {
                    gitpulse::activity(source, query).await
                }
            })
            .await
            .unwrap_or_else(|_| Err("Запрос занял больше двух минут. Сократите период.".into()));
            let (code, data) = match result {
                Ok(data) => ("200 OK", data),
                Err(message) => ("400 Bad Request", serde_json::json!({"error":message})),
            };
            return respond(&mut socket, code, "application/json", &data.to_string()).await;
        }
        "/style.css" => ("text/css", include_str!("../ui/style.css")),
        "/app.js" => ("text/javascript", include_str!("../ui/app.js")),
        "/api/dashboard" | "/api/projects" => {
            let result = if route == "/api/projects" {
                gitpulse::projects(source).await
            } else if query.is_empty() {
                gitpulse::snapshot(source, None).await
            } else if let Some(id) = query
                .strip_prefix("project=")
                .and_then(|v| v.parse::<u64>().ok())
            {
                gitpulse::snapshot(source, Some(id)).await
            } else {
                Err("Некорректный ID проекта".into())
            };
            let (code, data) = match result {
                Ok(data) => ("200 OK", data),
                Err(message) => ("502 Bad Gateway", serde_json::json!({"error":message})),
            };
            return respond(&mut socket, code, "application/json", &data.to_string()).await;
        }
        _ => return respond(&mut socket, "404 Not Found", "text/plain", "Not Found").await,
    };
    respond(&mut socket, "200 OK", mime, body).await
}
async fn respond(socket: &mut TcpStream, status: &str, mime: &str, body: &str) -> io::Result<()> {
    let head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {mime}; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'\r\nConnection: close\r\n\r\n",
        body.len()
    );
    socket.write_all(head.as_bytes()).await?;
    socket.write_all(body.as_bytes()).await?;
    socket.shutdown().await
}

fn roster_length(headers: &[httparse::Header]) -> Option<usize> {
    let mut length = None;
    let mut json = false;
    for h in headers {
        if h.name.eq_ignore_ascii_case("content-length") {
            if length.is_some() {
                return None;
            }
            length = Some(std::str::from_utf8(h.value).ok()?.parse().ok()?);
        } else if h.name.eq_ignore_ascii_case("content-type") {
            if json || !h.value.eq_ignore_ascii_case(b"application/json") {
                return None;
            }
            json = true;
        } else if h.name.eq_ignore_ascii_case("transfer-encoding") {
            return None;
        }
    }
    length.filter(|n| json && (1..=1024 * 1024).contains(n))
}

#[test]
fn disconnect_requires_post_and_explicit_session() {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    runtime.block_on(async {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let headers = "X-GitLab-Host: https://logout.invalid\r\nX-GitLab-Token: demo-disconnect\r\n";
        for (method, extra, status) in [
            ("GET", headers, "403"),
            ("POST", "", "400"),
            ("POST", "X-GitLab-Host: https://logout.invalid\r\n", "400"),
            ("POST", headers, "200"),
        ] {
            let mut client = TcpStream::connect(addr).await.unwrap();
            let (socket, _) = listener.accept().await.unwrap();
            let request = format!("{method} /api/disconnect HTTP/1.1\r\nHost: {addr}\r\n{extra}Content-Length: 0\r\n\r\n");
            client.write_all(request.as_bytes()).await.unwrap();
            handle(socket, &None).await.unwrap();
            let mut response = String::new();
            client.read_to_string(&mut response).await.unwrap();
            assert!(response.starts_with(&format!("HTTP/1.1 {status} ")));
            assert!(!response.contains("demo-disconnect"));
        }
    });
}

#[test]
fn roster_requires_bounded_json() {
    let json = httparse::Header {
        name: "Content-Type",
        value: b"application/json",
    };
    let size = httparse::Header {
        name: "Content-Length",
        value: b"42",
    };
    assert_eq!(roster_length(&[json, size]), Some(42));
    assert_eq!(roster_length(&[size]), None);
    assert_eq!(roster_length(&[json, size, size]), None);
    assert_eq!(
        roster_length(&[
            json,
            httparse::Header {
                value: b"1048577",
                ..size
            }
        ]),
        None
    );
}

#[test]
fn credentials_must_be_paired() {
    let host = httparse::Header {
        name: "X-Gitlab-Host",
        value: b"https://example.org",
    };
    let token = httparse::Header {
        name: "X-Gitlab-Token",
        value: b"test",
    };
    assert!(request_source(&[]).unwrap().is_none());
    assert!(request_source(&[host]).is_err());
    assert!(request_source(&[token]).is_err());
    assert!(request_source(&[host, token, host]).is_err());
    assert!(request_source(&[host, token]).unwrap().is_some());
    let proxy = httparse::Header {
        name: "X-GitLab-Proxy",
        value: b"socks5h://127.0.0.1:1080",
    };
    let auth = httparse::Header {
        name: "X-GitLab-Proxy-Auth",
        value: br#"["demo","pass"]"#,
    };
    assert!(request_source(&[host, token, proxy, auth]).is_ok());
    assert!(request_source(&[host, token, auth]).is_err());
    assert!(request_source(&[host, token, proxy, auth, auth]).is_err());
    assert!(
        request_source(&[
            host,
            token,
            proxy,
            httparse::Header {
                value: b"invalid",
                ..auth
            }
        ])
        .is_err()
    );
    assert!(request_source(&[proxy]).is_err());
    assert!(request_source(&[host, token, proxy, proxy]).is_err());
    let source = request_source(&[host, token, proxy]).unwrap().unwrap();
    assert_eq!(source.session_proxy(), Some("socks5h://127.0.0.1:1080"));
}

#[test]
fn rejects_foreign_hosts() {
    let host = |value| httparse::Header {
        name: "Host",
        value,
    };
    assert!(allowed(&[host(b"localhost:3000")], 3000));
    assert!(!allowed(&[host(b"localhost:3000")], 3001));
    assert!(!allowed(&[host(b"other.test")], 3000));
    assert!(!allowed(&[], 3000));
}
