use jiff::{Timestamp, civil::Date, tz::TimeZone};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    env, fs,
    io::{self, BufWriter, Write},
    path::{Path, PathBuf},
    sync::{Arc, LazyLock, Mutex, RwLock, Weak},
};

// Веб-сервер создаёт новый Source для каждого запроса. Запросы одного
// подключения разделяют разрешение записи до момента отключения.
type Gate = RwLock<bool>;
static SESSIONS: LazyLock<Mutex<BTreeMap<String, Weak<Gate>>>> = LazyLock::new(Default::default);

pub(crate) struct History {
    key: String,
    gate: Arc<Gate>,
}

fn roots() -> impl Iterator<Item = PathBuf> {
    env::current_exe()
        .ok()
        .and_then(|exe| location(&exe))
        .into_iter()
        .chain(user_cache())
}

fn location(exe: &Path) -> Option<PathBuf> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    if exe.starts_with(root.join("target")) || exe.starts_with(root.join("desktop/target")) {
        return Some(root.join(".gitpulse-cache"));
    }
    // Содержимое пакета .app должно оставаться неизменным.
    if cfg!(target_os = "macos") && exe.parent()?.ends_with("Contents/MacOS") {
        return None;
    }
    Some(exe.parent()?.join(".gitpulse-cache"))
}

fn user_cache() -> Option<PathBuf> {
    let dir = if cfg!(windows) {
        PathBuf::from(env::var_os("LOCALAPPDATA")?)
    } else if cfg!(target_os = "macos") {
        PathBuf::from(env::var_os("HOME")?).join("Library/Caches")
    } else {
        env::var_os("XDG_CACHE_HOME")
            .map(PathBuf::from)
            .or_else(|| Some(PathBuf::from(env::var_os("HOME")?).join(".cache")))?
    };
    Some(dir.join("GitPulse"))
}

fn namespace(api: &str, token: &str) -> String {
    let mut hash = Sha256::new();
    hash.update(api);
    hash.update([0]);
    hash.update(token);
    {
        use std::fmt::Write;
        let mut key = String::from("v1-");
        for byte in hash.finalize() {
            write!(key, "{byte:02x}").unwrap();
        }
        key
    }
}

impl History {
    pub fn new(api: &str, token: &str) -> Self {
        let key = namespace(api, token);
        let mut sessions = SESSIONS.lock().unwrap();
        sessions.retain(|_, entry| entry.strong_count() > 0);
        let entry = sessions.entry(key.clone()).or_default();
        let gate = entry.upgrade().unwrap_or_else(|| Arc::new(Gate::new(true)));
        *entry = Arc::downgrade(&gate);
        Self { key, gate }
    }

    pub fn project(&self, id: u64) -> Store {
        self.project_in(id, roots())
    }

    fn project_in(&self, id: u64, dirs: impl Iterator<Item = PathBuf>) -> Store {
        let enabled = self.gate.read().unwrap();
        if !*enabled {
            return Store::default();
        }
        let path = dirs.map(|base| base.join(&self.key)).find(|dir| {
            let mut builder = fs::DirBuilder::new();
            builder.recursive(true);
            #[cfg(unix)]
            std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
            builder.create(dir).is_ok()
        });
        Store(path.map(|dir| dir.join(id.to_string())), self.gate.clone())
    }

    fn clear(&self, dirs: impl Iterator<Item = PathBuf>) -> io::Result<()> {
        let mut sessions = SESSIONS.lock().unwrap();
        let mut enabled = self.gate.write().unwrap();
        if !*enabled {
            return Ok(());
        }
        for dir in dirs {
            let path = dir.join(&self.key);
            match fs::remove_dir_all(path) {
                Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
                _ => {}
            }
        }
        *enabled = false;
        sessions.remove(&self.key);
        Ok(())
    }
}

impl crate::Source {
    pub fn clear_history(&self) -> Result<(), String> {
        self.history.clear(roots()).map_err(|_| {
            "Не удалось очистить кэш. Закройте другие окна GitPulse и повторите попытку.".into()
        })
    }
}

#[derive(Default)]
pub(crate) struct Store(Option<PathBuf>, Arc<Gate>);
pub(crate) type Stats = BTreeMap<String, [u64; 2]>;

#[derive(Serialize, Deserialize)]
pub(crate) struct Commit {
    pub id: String,
    committed_date: String,
    author_email: Option<String>,
    author_name: Option<String>,
    #[serde(skip)]
    pub counts: Option<[u64; 2]>,
}

impl Commit {
    pub fn from_entry(v: &Value) -> Option<Self> {
        Some(Self {
            id: v["id"].as_str().filter(|s| !s.is_empty())?.into(),
            committed_date: v["committed_date"].as_str()?.into(),
            author_email: v["author_email"].as_str().map(str::to_owned),
            counts: crate::activity::stats(v).map(|[a, d, _]| [a, d]),
            author_name: v["author_name"].as_str().map(str::to_owned),
        })
    }

    pub fn entry(&self, stats: &Stats) -> Value {
        let mut v = json!(self);
        if let Some([a, d]) = stats.get(&self.id).or(self.counts.as_ref()) {
            v["stats"] = json!({"additions":a,"deletions":d});
        }
        v
    }
}

#[derive(Serialize, Deserialize)]
pub(crate) struct Day {
    pub at: i64,
    pub commits: Vec<Commit>,
}

#[derive(Serialize, Deserialize)]
pub(crate) struct Merge {
    pub version: String,
    pub commits: Vec<Commit>,
}

#[derive(Default, Serialize, Deserialize)]
pub(crate) struct Data {
    pub days: BTreeMap<String, Day>,
    pub merges: BTreeMap<u64, Merge>,
}

impl Data {
    // Группируем соседние пропуски, чтобы не делать запрос на каждый день года.
    pub fn gaps(&self, start: Date, end: Date, now: Timestamp) -> Vec<(Date, Date)> {
        let today = now.to_zoned(TimeZone::UTC).date();
        let mut gaps = Vec::new();
        let mut first = None;
        let mut date = start;
        loop {
            let ttl = if date.tomorrow().ok() == Some(today) {
                3600
            } else {
                7 * 86400
            };
            let fresh = date < today
                && self
                    .days
                    .get(&date.to_string())
                    .is_some_and(|d| (0..ttl).contains(&now.as_second().saturating_sub(d.at)));
            if !fresh {
                first.get_or_insert(date);
            } else if let Some(from) = first.take() {
                gaps.push((from, date.yesterday().unwrap()));
            }
            if date == end {
                break;
            }
            date = date.tomorrow().unwrap();
        }
        if let Some(from) = first {
            gaps.push((from, end));
        }
        gaps
    }
}

fn read(path: &Path) -> Data {
    fs::read(path)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn read_stats(path: &Path) -> Stats {
    let mut stats = Stats::new();
    if let Ok(bytes) = fs::read(path) {
        for line in bytes.split(|&b| b == b'\n') {
            if let Ok(batch) = serde_json::from_slice::<Stats>(line) {
                stats.extend(batch);
            }
        }
    }
    stats
}

impl Store {
    #[cfg(test)]
    pub fn for_test(path: PathBuf) -> Self {
        Self(Some(path), Arc::new(Gate::new(true)))
    }

    pub fn load(&self) -> (Data, Stats) {
        let enabled = self.1.read().unwrap();
        if !*enabled {
            return Default::default();
        }
        let Some(path) = &self.0 else {
            return Default::default();
        };
        (
            read(&path.with_extension("json")),
            read_stats(&path.with_extension("stats")),
        )
    }

    // Блокировка только на слияние изменений и замену файла, без сетевых ожиданий.
    fn update(&self, delta: Data) -> io::Result<()> {
        let Some(base) = &self.0 else { return Ok(()) };
        let lock = fs::File::options()
            .create(true)
            .write(true)
            .truncate(false)
            .open(base.with_extension("lock"))?;
        lock.lock()?;
        let path = base.with_extension("json");
        let mut data = read(&path);
        for (day, fresh) in delta.days {
            if data.days.get(&day).is_none_or(|old| old.at <= fresh.at) {
                data.days.insert(day, fresh);
            }
        }
        data.merges.extend(delta.merges);
        let tmp = base.with_extension("tmp");
        {
            let mut writer = BufWriter::new(fs::File::create(&tmp)?);
            serde_json::to_writer(&mut writer, &data)?;
            writer.flush()?;
        }
        fs::rename(tmp, path)
    }

    pub fn save(&self, delta: Data) {
        let enabled = self.1.read().unwrap();
        if !*enabled || (delta.days.is_empty() && delta.merges.is_empty()) {
            return;
        }
        let _ = self.update(delta);
    }

    // Добавляем только полученную порцию, без перезаписи всего года на каждый SHA.
    pub fn save_stats(&self, stats: Stats) {
        let enabled = self.1.read().unwrap();
        if *enabled
            && let Some(base) = &self.0
            && !stats.is_empty()
        {
            let _ = append_stats(&base.with_extension("stats"), &stats);
        }
    }
}

fn append_stats(path: &Path, stats: &Stats) -> io::Result<()> {
    let mut file = fs::File::options()
        .create(true)
        .read(true)
        .append(true)
        .open(path)?;
    file.lock()?;
    let mut batch = vec![b'\n'];
    serde_json::to_writer(&mut batch, stats)?;
    file.write_all(&batch)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn disconnect_invalidates_pending_writes_and_preserves_other_sessions() {
        let root = env::temp_dir().join(format!(
            "gitpulse-logout-{}-{}",
            std::process::id(),
            Timestamp::now().as_nanosecond()
        ));
        let dirs = || [root.join("primary"), root.join("fallback")].into_iter();
        let session = || History::new("https://one.invalid/api/v4", "demo-cache");
        let first = session();
        let pending = session();
        let other = History::new("https://two.invalid/api/v4", "demo-cache");
        let stats = || Stats::from([("abc".into(), [1, 2])]);
        let old = pending.project_in(1, dirs());
        old.save_stats(stats());
        first.project_in(2, dirs().skip(1)).save_stats(stats());
        let untouched = other.project_in(1, dirs());
        untouched.save_stats(stats());
        first.clear(dirs()).unwrap();
        assert!(dirs().all(|dir| !dir.join(&first.key).exists()));
        assert_eq!(untouched.load().1, stats());
        let fresh = session().project_in(1, dirs());
        old.save_stats(stats());
        pending.project_in(1, dirs()).save_stats(stats());
        assert!(fresh.load().1.is_empty());
        fresh.save_stats(stats());
        assert_eq!(fresh.load().1, stats());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn dates_expire_and_today_is_always_live() {
        let now = "2025-01-01T01:00:00Z".parse::<Timestamp>().unwrap();
        let day = |s: &str| s.parse::<Date>().unwrap();
        let mut data = Data::default();
        for (s, age) in [
            ("2024-12-29", 7 * 86400),
            ("2024-12-30", 600),
            ("2024-12-31", 3600),
            ("2025-01-01", 0),
        ] {
            data.days.insert(
                s.into(),
                Day {
                    at: now.as_second() - age,
                    commits: vec![],
                },
            );
        }
        let start = day("2024-12-29");
        let end = day("2025-01-02");
        assert_eq!(
            data.gaps(start, end, now),
            [(start, start), (day("2024-12-31"), end)]
        );
    }
    #[test]
    fn paths_and_connections_are_separate() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"));
        for exe in ["target/debug/gitpulse", "desktop/target/release/gitpulse"] {
            assert_eq!(
                location(&root.join(exe)).unwrap(),
                root.join(".gitpulse-cache")
            );
        }
        assert_eq!(
            location(Path::new("installed/gitpulse")).unwrap(),
            Path::new("installed/.gitpulse-cache")
        );
        let a = namespace("https://example.org", "demo-one");
        assert!(!a.contains("demo-one"));
        assert_ne!(a, namespace("https://example.org", "demo-two"));
        assert_ne!(a, namespace("https://example.org/lab", "demo-one"));
    }
}
