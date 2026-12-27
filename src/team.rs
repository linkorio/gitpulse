use crate::{
    Source,
    activity::{Filter, scan, utc_day},
    projects::Project,
};
use futures::{StreamExt, stream};
use jiff::civil::Date;
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet, HashSet};

struct Roster {
    users: BTreeSet<String>,
    emails: BTreeMap<String, String>,
}

impl Roster {
    fn parse(config: &Value) -> Result<Self, String> {
        let mut users = BTreeSet::new();
        let mut emails = BTreeMap::new();
        for (user, addresses) in config["members"]
            .as_object()
            .ok_or("Укажите состав команды.")?
        {
            let login = user.trim_start_matches('@').to_ascii_lowercase();
            if login.is_empty()
                || !login
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
                || !users.insert(login.clone())
            {
                return Err("Проверьте логины участников и повторы.".into());
            }
            let list = addresses
                .as_array()
                .filter(|a| !a.is_empty())
                .ok_or("Для каждого участника нужен список email")?;
            for address in list {
                let email = address.as_str().unwrap_or("").trim().to_lowercase();
                if !email.contains('@') || emails.insert(email, login.clone()).is_some() {
                    return Err("Проверьте email участников и повторы.".into());
                }
            }
        }
        if users.is_empty() {
            return Err("Добавьте хотя бы одного участника.".into());
        }
        Ok(Self { users, emails })
    }
}

// One sparse series per project and person. Only aggregates leave the server.
#[derive(Default)]
struct Series {
    days: BTreeMap<String, BTreeMap<String, [u32; 4]>>,
    unmatched: u32,
}
impl Series {
    fn add(&mut self, login: &str, date: Date, kind: usize, n: u32) {
        self.days
            .entry(login.into())
            .or_default()
            .entry(date.to_string())
            .or_default()[kind] += n;
    }
    fn ingest(
        &mut self,
        f: &Filter,
        team: &Roster,
        v: &Value,
        commits: bool,
    ) -> Result<(), String> {
        let range = f.start..=f.end;
        if commits {
            let day = utc_day(&v["committed_date"])?;
            let email = v["author_email"]
                .as_str()
                .unwrap_or("")
                .trim()
                .to_lowercase();
            if range.contains(&day) {
                if let Some(user) = team.emails.get(&email) {
                    self.add(user, day, 0, 1)
                } else {
                    self.unmatched += 1
                }
            }
        } else {
            let merger = if v["merge_user"]["username"].is_string() {
                "merge_user"
            } else {
                "merged_by"
            };
            for (kind, actor, stamp) in [
                (1, "author", "created_at"),
                (2, merger, "merged_at"),
                (3, "closed_by", "closed_at"),
            ] {
                if v[stamp].is_null()
                    || (kind == 3 && (v["state"] != "closed" || !v["merged_at"].is_null()))
                {
                    continue;
                }
                let name = v[actor]["username"]
                    .as_str()
                    .unwrap_or("")
                    .to_ascii_lowercase();
                if team.users.contains(&name) {
                    let day = utc_day(&v[stamp])?;
                    if range.contains(&day) {
                        self.add(&name, day, kind, 1)
                    }
                }
            }
        }
        Ok(())
    }
    fn report(self, project: &Project) -> Value {
        let mut result = project.summary();
        result["days"] = json!(self.days);
        result["unmatched"] = json!(self.unmatched);
        result
    }
}

async fn project(
    client: &Source,
    roster: &Roster,
    f: &Filter,
    info: &Project,
) -> Result<Value, String> {
    let base = client.project_base(info.id);
    let mut series = Series::default();
    for commits in [true, false] {
        let mut seen = HashSet::new();
        scan(client, &base, f, commits, |item| {
            if item["id"].is_null() {
                return Err("Нет ID записи".into());
            }
            if seen.insert(item["id"].to_string()) {
                series.ingest(f, roster, item, commits)?
            }
            Ok(())
        })
        .await?;
    }
    Ok(series.report(info))
}

pub(crate) const DEMO_PROJECTS: [&str; 4] = [
    "orbit/platform-api",
    "orbit/clients/web-client",
    "orbit/clients/mobile",
    "operations/infra",
];
fn demo(f: &Filter) -> Value {
    let users = ["alex", "nina", "sam", "max", "lena", "ilya"];
    let projects = DEMO_PROJECTS
        .into_iter()
        .enumerate()
        .map(|(p, name)| {
            let mut series = Series::default();
            let mut date = f.start;
            loop {
                for (i, user) in users.iter().enumerate() {
                    let n = date
                        .to_string()
                        .bytes()
                        .chain(user.bytes())
                        .chain(name.rsplit('/').next().unwrap().bytes())
                        .fold(5381u32, |a, b| a.wrapping_mul(33) ^ u32::from(b))
                        .wrapping_mul(2654435761);
                    let peak = date.month() as usize == 1 + i * 2;
                    let chance = if date.weekday().to_monday_one_offset() > 5 {
                        2
                    } else if i % 4 == p {
                        67
                    } else {
                        16
                    };
                    if n % 100 < chance {
                        series.add(user, date, 0, 1 + (n >> 7) % if peak { 9 } else { 5 });
                        for k in 1..4 {
                            if (n >> (10 + k * 4)) % 100 < [0, 36, 26, 4][k] {
                                series.add(user, date, k, 1)
                            }
                        }
                    }
                }
                if date == f.end {
                    break;
                }
                date = date.tomorrow().unwrap();
            }
            series.report(&Project::new(p as u64 + 1, name, &Value::Null))
        })
        .collect::<Vec<_>>();
    json!({"demo":true,"members":users,"projects":projects})
}

pub async fn team(source: &Option<Source>, query: &str) -> Result<Value, String> {
    team_from_file(source, query, std::path::Path::new("team.json")).await
}

pub async fn team_from_file(
    source: &Option<Source>,
    query: &str,
    path: &std::path::Path,
) -> Result<Value, String> {
    team_report(source, query, path, None).await
}

pub async fn team_report(
    source: &Option<Source>,
    query: &str,
    path: &std::path::Path,
    config: Option<Value>,
) -> Result<Value, String> {
    let f = Filter::parse(query)?;
    let Some(client) = source else {
        return Ok(demo(&f));
    };
    let config = match config {
        Some(config) => config,
        None => match std::fs::read_to_string(path) {
            Ok(text) => serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(
                |_| "Ошибка JSON в team.json. Исправьте файл или задайте состав в приложении.",
            )?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                return Ok(json!({"demo":false,"needsTeam":true}));
            }
            Err(_) => return Err(
                "Не удалось прочитать team.json. Проверьте доступ или задайте состав в приложении."
                    .into(),
            ),
        },
    };
    let roster = Roster::parse(&config)?;
    let catalog = client.catalog(true).await?;
    let results = stream::iter(catalog)
        .map(|p| {
            let roster = &roster;
            let f = &f;
            async move {
                project(client, roster, f, &p)
                    .await
                    .map_err(|e| format!("{} · {e}", p.name))
            }
        })
        .buffered(3)
        .collect::<Vec<_>>()
        .await;
    let mut projects = Vec::new();
    let mut skipped = Vec::new();
    for result in results {
        match result {
            Ok(p) => projects.push(p),
            Err(e) => skipped.push(e),
        }
    }
    if projects.is_empty() {
        return Err(skipped.join(" / "));
    }
    Ok(json!({"demo":false,"members":roster.users,"projects":projects,"skipped":skipped}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn missing_file_prompts_for_team_and_form_takes_priority() {
        let source = Some(Source::new("https://gitlab.invalid", "test", None).unwrap());
        let path = std::path::Path::new("nonexistent-test-folder/roster.json");
        let run = |config| {
            futures::executor::block_on(team_report(
                &source,
                "from=2025-01-01&to=2025-01-02",
                path,
                config,
            ))
        };
        assert_eq!(run(None).unwrap()["needsTeam"], true);
        assert!(
            run(Some(json!({"members":{}})))
                .unwrap_err()
                .contains("участника")
        );
    }
    #[test]
    fn matches_aliases_and_mr_roles() {
        let team =
            Roster::parse(&json!({"members":{"Ada":["a@b","alias@b"],"sam":["s@b"]}})).unwrap();
        let f = Filter::parse("from=2024-01-01&to=2024-12-31").unwrap();
        let mut s = Series::default();
        let stamp = "2024-01-01T10:00:00Z";
        for email in ["A@b", "alias@b", "bot@b"] {
            s.ingest(
                &f,
                &team,
                &json!({"author_email":email,"committed_date":stamp}),
                true,
            )
            .unwrap();
        }
        s.ingest(&f,&team,&json!({"author":{"username":"Ada"},"created_at":stamp,"merge_user":{"username":"sam"},"merged_at":stamp}),false).unwrap();
        assert_eq!(s.days["ada"]["2024-01-01"], [2, 1, 0, 0]);
        assert_eq!(s.days["sam"]["2024-01-01"], [0, 0, 1, 0]);
        assert_eq!(s.unmatched, 1);
    }
    #[test]
    fn rejects_ambiguous_author() {
        assert!(Roster::parse(&json!({"members":{"a":["foo@b"],"b":["FOO@b"]}})).is_err());
    }
}
