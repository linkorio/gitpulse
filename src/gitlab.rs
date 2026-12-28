use reqwest::{
    Client, Url,
    header::{HeaderMap, HeaderValue},
    redirect::Policy,
};
use serde_json::{Value, json};
use std::{
    env,
    time::{Duration, Instant},
};
use tokio::sync::Mutex;

pub struct Source {
    client: Client,
    session_proxy: Option<String>,
    pub(crate) api: String,
    pub(crate) preferred: Option<u64>,
    pub(crate) catalog: crate::projects::CatalogCache,
    pub(crate) history: crate::cache::History,
    cache: Mutex<Option<(Instant, Value)>>,
}

fn api_url(host: &str) -> Result<String, String> {
    let url = Url::parse(host).map_err(|_| "Введите HTTPS-адрес GitLab.")?;
    if url.scheme() != "https"
        || url.host_str().is_none()
        || url.query().is_some()
        || url.fragment().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Укажите HTTPS-адрес GitLab без логина, пароля и параметров.".into());
    }
    Ok(format!("{}/api/v4", url.as_str().trim_end_matches('/')))
}

fn gitlab_client(
    headers: HeaderMap,
    proxy: &str,
    auth: Option<[String; 2]>,
) -> Result<Client, String> {
    let mut builder = Client::builder()
        .https_only(true)
        .default_headers(headers)
        .redirect(Policy::none())
        .timeout(Duration::from_secs(15));
    if !proxy.trim().is_empty() {
        let error = "Проверьте тип, адрес и порт прокси. Введите логин и пароль отдельно.";
        let url = Url::parse(proxy.trim()).map_err(|_| error)?;
        if !matches!(url.scheme(), "socks5h" | "socks5" | "http" | "https")
            || url.host_str().is_none()
            || url.port_or_known_default().unwrap_or(0) == 0
            || !url.username().is_empty()
            || url.password().is_some()
            || !matches!(url.path(), "" | "/")
            || url.query().is_some()
            || url.fragment().is_some()
        {
            return Err(error.into());
        }
        let socks = url.scheme().starts_with("socks");
        let mut transport = reqwest::Proxy::https(url).map_err(|_| error)?;
        if let Some([login, password]) = auth {
            if login.trim().is_empty()
                || password.is_empty()
                || login.chars().chain(password.chars()).any(char::is_control)
                || (!socks && login.contains(':'))
                || (socks && (login.len() > 255 || password.len() > 255))
            {
                return Err("Проверьте логин и пароль прокси.".into());
            }
            // reqwest передаёт пару через URL прокси и декодирует %XX при подключении.
            transport =
                transport.basic_auth(&login.replace('%', "%25"), &password.replace('%', "%25"));
        }
        builder = builder.proxy(transport);
    } else if auth.is_some() {
        return Err("Укажите адрес прокси.".into());
    }
    builder
        .build()
        .map_err(|_| "Не удалось настроить HTTPS-клиент GitLab.".into())
}

impl Source {
    pub fn from_env() -> Result<Option<Self>, String> {
        let vars = ["GITLAB_URL", "GITLAB_PROJECT_ID", "GITLAB_TOKEN"]
            .map(|k| env::var(k).unwrap_or_default());
        if vars.iter().all(String::is_empty) {
            return Ok(None);
        }
        let [host, id, token] = vars;
        let preferred = match id.trim() {
            "" => None,
            value => Some(
                value
                    .parse::<u64>()
                    .ok()
                    .filter(|v| *v > 0)
                    .ok_or("Expected numeric GITLAB_PROJECT_ID")?,
            ),
        };
        Self::new(&host, &token, preferred).map(Some)
    }

    pub fn new(host: &str, token: &str, preferred: Option<u64>) -> Result<Self, String> {
        Self::with_proxy(host, token, preferred, None)
    }

    pub fn with_proxy(
        host: &str,
        token: &str,
        preferred: Option<u64>,
        session_proxy: Option<&str>,
    ) -> Result<Self, String> {
        Self::with_proxy_auth(host, token, preferred, session_proxy, None)
    }

    pub fn with_proxy_auth(
        host: &str,
        token: &str,
        preferred: Option<u64>,
        session_proxy: Option<&str>,
        auth: Option<[String; 2]>,
    ) -> Result<Self, String> {
        if auth.is_some() && session_proxy.is_none() {
            return Err("Укажите адрес прокси.".into());
        }
        let api = api_url(host.trim())?;
        if token.is_empty() || !token.bytes().all(|b| b.is_ascii_graphic()) {
            return Err("Проверьте токен GitLab.".into());
        }
        let mut secret = HeaderValue::from_str(token.trim()).map_err(|_| "Invalid token")?;
        secret.set_sensitive(true);
        let mut headers = HeaderMap::new();
        headers.insert("private-token", secret);
        let proxy = match session_proxy {
            Some(value) if value.trim().is_empty() => return Err("Укажите адрес прокси.".into()),
            Some(value) => value.to_owned(),
            None => match env::var("GITPULSE_PROXY") {
                Ok(value) => value,
                Err(env::VarError::NotPresent) => String::new(),
                Err(_) => return Err("Проверьте кодировку GITPULSE_PROXY.".into()),
            },
        };
        let client = gitlab_client(headers, &proxy, auth)?;
        Ok(Self {
            history: crate::cache::History::new(&api, token),
            client,
            session_proxy: session_proxy.map(str::to_owned),
            api,
            preferred,
            catalog: Mutex::new(None),
            cache: Mutex::new(None),
        })
    }

    pub fn host(&self) -> &str {
        self.api.strip_suffix("/api/v4").unwrap_or(&self.api)
    }

    pub fn session_proxy(&self) -> Option<&str> {
        self.session_proxy.as_deref()
    }

    pub async fn verify(&self) -> Result<(), String> {
        let user = self.fetch(format!("{}/user", self.api)).await?;
        user["id"]
            .as_u64()
            .map(|_| ())
            .ok_or_else(|| "Проверьте адрес GitLab и токен.".into())
    }

    pub(crate) fn project_base(&self, id: u64) -> String {
        format!("{}/projects/{id}", self.api)
    }

    pub(crate) async fn fetch(&self, url: String) -> Result<Value, String> {
        let mut r = self
            .client
            .get(url)
            .send()
            .await
            .map_err(|error| match (self.session_proxy.is_some(), error.is_timeout()) {
                (true, true) => "Истекло время ожидания ответа GitLab через прокси.",
                (true, false) => "Не удалось подключиться через прокси. Проверьте адрес, порт, логин, пароль и сертификаты.",
                (false, _) => "GitLab недоступен. Проверьте адрес и соединение.",
            })?;
        if matches!(r.status().as_u16(), 401 | 403) {
            return Err(format!(
                "GitLab HTTP {}. Проверьте токен и право read_api.",
                r.status().as_u16()
            ));
        }
        if !r.status().is_success() {
            return Err(format!(
                "GitLab HTTP {}. Проверьте проект, права и лимиты API.",
                r.status().as_u16()
            ));
        }
        let mut data = Vec::new();
        while let Some(chunk) = r.chunk().await.map_err(|_| "Ошибка чтения GitLab")? {
            if data.len() + chunk.len() > 8 * 1024 * 1024 {
                return Err("Слишком большой ответ GitLab".into());
            }
            data.extend_from_slice(&chunk);
        }
        serde_json::from_slice(&data).map_err(|_| "GitLab вернул некорректный JSON".into())
    }

    pub(crate) async fn dashboard(&self, id: u64) -> Result<Value, String> {
        let base = self.project_base(id);
        let mut cache = self.cache.lock().await;
        if let Some((at, data)) = &*cache
            && data["projectId"] == id
            && at.elapsed() < Duration::from_secs(15)
        {
            return Ok(data.clone());
        }
        let get = |path: &str| self.fetch(format!("{base}{path}"));
        let (project, mrs, issues, pipes) = futures::try_join!(
            get(""),
            get("/merge_requests?state=opened&scope=all&order_by=updated_at&per_page=100"),
            get("/issues?state=opened&scope=all&order_by=updated_at&per_page=100"),
            get("/pipelines?order_by=id&sort=desc&per_page=30")
        )?;
        let data = json!({"demo":false,"projectId":id,"project":project["path_with_namespace"],
            "mrs":items(&mrs)?, "issues":items(&issues)?, "pipes":items(&pipes)?});
        *cache = Some((Instant::now(), data.clone()));
        Ok(data)
    }
}

fn items(list: &Value) -> Result<Vec<Value>, String> {
    Ok(list.as_array().ok_or("Ожидался список GitLab")?.iter().map(|v|json!({
        "id":v.get("iid").unwrap_or(&v["id"]), "title":v["title"], "author":v["author"]["username"],
        "branch":v["ref"],"status":v["status"],"url":v["web_url"],"draft":v["draft"]
    })).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn https_client_builds_without_manual_tls_setup() {
        let client = gitlab_client(HeaderMap::new(), "", None).unwrap();
        client
            .get("https://example.org/api/v4/projects")
            .build()
            .unwrap();
    }

    #[test]
    fn invalid_proxy_never_falls_back_or_echoes_credentials() {
        for proxy in [
            "127.0.0.1:1080",
            "ftp://localhost",
            "socks5h://localhost:0",
            "http://user:private@example.invalid:8080",
            "http://localhost/?private",
        ] {
            let error = gitlab_client(HeaderMap::new(), proxy, None).unwrap_err();
            assert!(error.contains("прокси") && !error.contains("private"));
        }
    }

    #[test]
    fn proxy_credentials_are_sent_only_to_the_proxy() {
        use tokio::{
            io::{AsyncReadExt, AsyncWriteExt},
            net::TcpListener,
        };
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap()
            .block_on(async {
                for scheme in ["http", "socks5h"] {
                    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
                    let proxy = format!("{scheme}://{}", listener.local_addr().unwrap());
                    let password = "a%20@:/";
                    let source = Source::with_proxy_auth(
                        "https://gitlab.invalid",
                        "test",
                        None,
                        Some(&proxy),
                        Some(["demo".into(), password.into()]),
                    )
                    .unwrap();
                    assert_eq!(source.session_proxy(), Some(proxy.as_str()));
                    let handshake = async {
                        let (mut socket, _) = listener.accept().await.unwrap();
                        if scheme == "http" {
                            let mut buf = Vec::new();
                            while !buf.ends_with(b"\r\n\r\n") {
                                buf.push(socket.read_u8().await.unwrap());
                            }
                            let request = String::from_utf8(buf).unwrap();
                            assert!(request.starts_with("CONNECT gitlab.invalid:443 "));
                            assert!(request.lines().any(|line| line.split_once(':').is_some_and(
                                |(key, value)| key.eq_ignore_ascii_case("proxy-authorization")
                                    && value.trim() == "Basic ZGVtbzphJTIwQDov"
                            )));
                            assert!(!request.to_ascii_lowercase().contains("private-token"));
                        } else {
                            assert_eq!(socket.read_u8().await.unwrap(), 5);
                            let mut methods = vec![0; socket.read_u8().await.unwrap() as usize];
                            socket.read_exact(&mut methods).await.unwrap();
                            assert!(methods.contains(&2));
                            socket.write_all(&[5, 2]).await.unwrap();
                            assert_eq!(socket.read_u8().await.unwrap(), 1);
                            for expected in ["demo", password] {
                                let mut value = vec![0; socket.read_u8().await.unwrap() as usize];
                                socket.read_exact(&mut value).await.unwrap();
                                assert_eq!(value, expected.as_bytes());
                            }
                        }
                    };
                    let (_, result) = tokio::time::timeout(
                        Duration::from_secs(5),
                        futures::future::join(handshake, source.verify()),
                    )
                    .await
                    .unwrap();
                    let error = result.unwrap_err();
                    assert!(!error.contains(password) && !error.contains("demo"));
                }
            });
    }

    #[test]
    fn socks5h_forwards_gitlab_hostname_to_proxy() {
        use tokio::{
            io::{AsyncReadExt, AsyncWriteExt},
            net::TcpListener,
        };
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap()
            .block_on(async {
                let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
                let proxy = format!("socks5h://{}", listener.local_addr().unwrap());
                let source =
                    Source::with_proxy("https://gitlab.invalid", "test", None, Some(&proxy))
                        .unwrap();
                assert_eq!(source.session_proxy(), Some(proxy.as_str()));
                let request = source.verify();
                let handshake = async {
                    let (mut socket, _) = listener.accept().await.unwrap();
                    let mut greeting = [0; 3];
                    socket.read_exact(&mut greeting).await.unwrap();
                    assert_eq!(greeting, [5, 1, 0]);
                    socket.write_all(&[5, 0]).await.unwrap();
                    let mut connect = [0; 5];
                    socket.read_exact(&mut connect).await.unwrap();
                    assert_eq!(connect, [5, 1, 0, 3, 14]);
                    let mut host = [0; 14];
                    socket.read_exact(&mut host).await.unwrap();
                    assert_eq!(&host, b"gitlab.invalid");
                    assert_eq!(socket.read_u16().await.unwrap(), 443);
                };
                tokio::time::timeout(
                    Duration::from_secs(5),
                    futures::future::join(handshake, request),
                )
                .await
                .expect("Прокси не получил запрос")
                .1
                .unwrap_err();
            });
    }

    #[test]
    fn url_rules() {
        assert_eq!(
            api_url("https://example.org/gitlab/").unwrap(),
            "https://example.org/gitlab/api/v4"
        );
        for host in [
            "http://localhost",
            "https://user@example.com",
            "https://example.org?a=1",
        ] {
            assert!(api_url(host).is_err())
        }
    }
    #[test]
    fn limited_fields() {
        let result = items(
            &json!([{"id":89,"iid":2,"description":"private","author":{"username":"alice"}}]),
        )
        .unwrap();
        assert_eq!(result[0]["id"], 2);
        assert_eq!(result[0]["author"], "alice");
        assert!(result[0].get("description").is_none());
        assert!(items(&json!({})).is_err());
    }
}
