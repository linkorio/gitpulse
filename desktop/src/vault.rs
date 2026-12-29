use keyring::{Entry, Error};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

const STORAGE: &str = "Не удалось открыть или изменить системное хранилище паролей.";
const MISSING: &str = "Введите токен и данные прокси заново или проверьте настройки подключения.";

#[derive(Deserialize, Serialize)]
pub struct Credentials {
    pub host: String,
    pub proxy: Option<String>,
    pub token: String,
    pub proxy_auth: Option<[String; 2]>,
}

fn entry(host: &str) -> Result<Entry, String> {
    // Пути GitLab чувствительны к регистру даже в хранилищах без такого различия.
    use std::fmt::Write;
    let mut account = String::with_capacity(64);
    for byte in Sha256::digest(host.as_bytes()) {
        write!(&mut account, "{byte:02x}").unwrap();
    }
    Entry::new("dev.gitpulse.desktop", &account).map_err(|_| STORAGE.into())
}

impl Credentials {
    pub fn save(&self) -> Result<(), String> {
        let bytes = serde_json::to_vec(self).map_err(|_| STORAGE)?;
        entry(&self.host)?
            .set_secret(&bytes)
            .map_err(|_| STORAGE.into())
    }

    pub fn load(host: &str, proxy: Option<&str>) -> Result<Self, String> {
        let bytes = entry(host)?.get_secret().map_err(|e| match e {
            Error::NoEntry => MISSING,
            _ => STORAGE,
        })?;
        let saved: Self = serde_json::from_slice(&bytes).map_err(|_| MISSING)?;
        if saved.host != host || saved.proxy.as_deref() != proxy {
            return Err(MISSING.into());
        }
        Ok(saved)
    }
}

pub fn forget(host: &str) -> Result<(), String> {
    match entry(host)?.delete_credential() {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(_) => Err(STORAGE.into()),
    }
}

#[test]
#[ignore = "Использует системное хранилище паролей"]
fn system_vault_round_trip() {
    let host = format!(
        "https://demo.invalid/test-{}-{:?}",
        std::process::id(),
        std::time::SystemTime::now()
    );
    let data = Credentials {
        host: host.clone(),
        proxy: Some("https://proxy.invalid:443".into()),
        token: "demo-token".into(),
        proxy_auth: Some(["демо".into(), "example".into()]),
    };
    data.save().unwrap();
    let restored = Credentials::load(&host, data.proxy.as_deref());
    let wrong = Credentials::load(&host, Some("http://proxy.invalid:443"));
    forget(&host).unwrap();
    forget(&host).unwrap();
    let restored = restored.unwrap();
    assert!(data.token == restored.token && data.proxy_auth == restored.proxy_auth);
    assert!(wrong.is_err());
    assert!(Credentials::load(&host, data.proxy.as_deref()).is_err());
}
