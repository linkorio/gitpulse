use crate::{
    Source,
    activity::{Filter, Lines, Origin, cached_scan, utc_day},
    projects::Project,
};
use futures::{StreamExt, stream};
use jiff::civil::Date;
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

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

    fn extend_from_form(&mut self, aliases: &Value) -> Result<(), String> {
        let extra = Self::parse(&json!({"members": aliases}))?;
        if !extra.users.is_subset(&self.users) {
            return Err(
                "Состав team.json изменился. Сбросьте дополнительные адреса в форме.".into(),
            );
        }
        for (email, login) in extra.emails {
            if self.emails.get(&email).is_some_and(|owner| owner != &login) {
                return Err("В team.json этот адрес принадлежит другому участнику. Проверьте дополнительные адреса.".into());
            }
            self.emails.insert(email, login);
        }
        Ok(())
    }
}

// One sparse series per project and person. Only aggregates leave the server.
#[derive(Default)]
struct Series {
    days: BTreeMap<String, BTreeMap<String, [u32; 4]>>,
    lines: BTreeMap<String, Lines>,
    unmatched: u32,
    authors: BTreeMap<String, (BTreeSet<String>, u32)>,
    mr_only: u32,
    incomplete_mrs: usize,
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
        origin: Origin,
    ) -> Result<(), String> {
        let range = f.start..=f.end;
        if origin != Origin::Request {
            let day = utc_day(&v["committed_date"])?;
            let email = v["author_email"]
                .as_str()
                .unwrap_or("")
                .trim()
                .to_lowercase();
            if range.contains(&day) {
                if let Some(user) = team.emails.get(&email) {
                    self.add(user, day, 0, 1);
                    self.lines
                        .entry(user.clone())
                        .or_default()
                        .record(day, v, origin);
                    if origin == Origin::Original {
                        self.mr_only += 1;
                    }
                } else {
                    self.unmatched += 1;
                    if email.contains('@') && !email.contains([',', '\r', '\n']) {
                        let (names, count) = self.authors.entry(email).or_default();
                        *count += 1;
                        if let Some(name) = v["author_name"]
                            .as_str()
                            .map(str::trim)
                            .filter(|n| !n.is_empty())
                        {
                            names.insert(name.to_owned());
                        }
                    }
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
        result["lines"] = self
            .lines
            .into_iter()
            .map(|(user, lines)| (user, json!(lines.days)))
            .collect();
        result["unmatched"] = json!(self.unmatched);
        result["unmatchedAuthors"] = Value::Array(self.authors.into_iter()
            .map(|(email, (names, commits))| json!({"email":email,"names":names,"commits":commits}))
            .collect());
        result["mrOnly"] = json!(self.mr_only);
        result["incompleteMrs"] = json!(self.incomplete_mrs);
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
    let store = client.history.project(info.id);
    series.incomplete_mrs = cached_scan(
        |path| client.fetch(format!("{base}/{path}")),
        f,
        true,
        |item, origin| series.ingest(f, roster, item, origin),
        &store,
        jiff::Timestamp::now(),
    )
    .await?;
    let mut jobs = Vec::new();
    for (user, lines) in &mut series.lines {
        if f.defer_lines {
            lines.defer(info.id, Some(user), &mut jobs);
            continue;
        }
        lines
            .resolve(|path| client.fetch(format!("{base}/{path}")), &store)
            .await;
    }
    let mut result = series.report(info);
    result["lineJobs"] = Value::Array(jobs);
    Ok(result)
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
                        let commits = 1 + (n >> 7) % if peak { 9 } else { 5 };
                        series.add(user, date, 0, commits);
                        series
                            .lines
                            .entry((*user).into())
                            .or_default()
                            .demo(date, n, commits);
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
    let aliases = config.as_ref().and_then(|v| v.get("aliases"));
    let mut roster = match config.as_ref() {
        Some(config) if aliases.is_none() => Roster::parse(config)?,
        _ => match std::fs::read_to_string(path) {
            Ok(text) => {
                let file = serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(
                    |_| "Ошибка JSON в team.json. Исправьте файл или задайте состав в приложении.",
                )?;
                Roster::parse(&file)?
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                return Ok(json!({"demo":false,"needsTeam":true}));
            }
            Err(_) => return Err(
                "Не удалось прочитать team.json. Проверьте доступ или задайте состав в приложении."
                    .into(),
            ),
        },
    };
    if let Some(extra) = aliases {
        roster.extend_from_form(extra)?;
    }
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
                Origin::Repository,
            )
            .unwrap();
        }
        s.ingest(&f,&team,&json!({"author":{"username":"Ada"},"created_at":stamp,"merge_user":{"username":"sam"},"merged_at":stamp}),Origin::Request).unwrap();
        assert_eq!(s.days["ada"]["2024-01-01"], [2, 1, 0, 0]);
        assert_eq!(s.days["sam"]["2024-01-01"], [0, 0, 1, 0]);
        assert_eq!(s.unmatched, 1);
    }
    #[test]
    fn original_commits_belong_to_their_authors_not_the_mr_owner() {
        let roster =
            Roster::parse(&json!({"members":{"ada":["a@b","alias@b"],"sam":["s@b"]}})).unwrap();
        let f = Filter::parse("from=2024-01-01&to=2024-12-31").unwrap();
        let mut series = Series::default();
        let stamp = "2024-01-02T00:00:00Z";
        let shared = json!({"id":"shared","author_email":"a@b","committed_date":stamp,"stats":{"additions":13,"deletions":2}});
        let fetch = |path: String| {
            std::future::ready(Ok(if path.starts_with("repository/commits?") {
                {
                    assert!(path.contains("with_stats=true"));
                    json!([shared])
                }
            } else if path.starts_with("merge_requests?") {
                json!([{"id":50,"iid":3,"author":{"username":"sam"},"created_at":stamp}])
            } else {
                assert_eq!(path, "merge_requests/3/commits?per_page=100&page=1");
                json!([shared,{"id":"a".repeat(40),"author_email":"alias@b","committed_date":"2024-01-01T01:00:00Z"},
                {"id":"external","author_email":"bot@b","committed_date":stamp}])
            }))
        };
        let missing =
            futures::executor::block_on(crate::activity::scan(fetch, &f, true, |item, origin| {
                series.ingest(&f, &roster, item, origin)
            }))
            .unwrap();
        assert_eq!(missing, 0);
        let lines = series.lines.get_mut("ada").unwrap();
        futures::executor::block_on(lines.resolve(
            |path| {
                assert_eq!(
                    path,
                    format!("repository/commits/{}?stats=true", "a".repeat(40))
                );
                std::future::ready(Ok(json!({"stats":{"additions":4,"deletions":7}})))
            },
            &crate::cache::Store::default(),
        ));
        assert_eq!(lines.days["2024-01-01"], [4, 7, 0]);
        assert_eq!(lines.days["2024-01-02"], [13, 2, 0]);
        assert_eq!(series.lines.len(), 1);
        assert_eq!(series.days["ada"]["2024-01-01"], [1, 0, 0, 0]);
        assert_eq!(series.days["ada"]["2024-01-02"], [1, 0, 0, 0]);
        assert_eq!(series.days["sam"]["2024-01-02"], [0, 1, 0, 0]);
        assert_eq!(series.mr_only, 1);
        assert_eq!(series.unmatched, 1);
    }
    #[test]
    fn unknown_authors_group_by_email_until_confirmed() {
        let mut team = Roster::parse(&json!({"members":{"ada":["a@b"],"sam":["s@b"]}})).unwrap();
        let f = Filter::parse("from=2024-01-01&to=2024-12-31").unwrap();
        let mut series = Series::default();
        for (name, email) in [
            ("Ada", " X@B "),
            ("A.", "x@b"),
            ("Other", ""),
            ("Bad", "a@b,c@d"),
        ] {
            let item = json!({"author_email":email,"author_name":name,"committed_date":"2024-02-01T00:00:00Z"});
            series.ingest(&f, &team, &item, Origin::Original).unwrap();
        }
        let report = series.report(&Project::new(1, "example/repo", &Value::Null));
        assert_eq!(report["unmatched"], 4);
        assert_eq!(
            report["unmatchedAuthors"],
            json!([{"email":"x@b","names":["A.","Ada"],"commits":2}])
        );
        team.extend_from_form(&json!({"ada":["x@b"]})).unwrap();
        assert_eq!(team.emails["x@b"], "ada");
        assert_eq!(team.emails["a@b"], "ada");
        assert!(team.extend_from_form(&json!({"sam":["x@b"]})).is_err());
        assert!(
            team.extend_from_form(&json!({"unknown":["new@b"]}))
                .is_err()
        );
    }
    #[test]
    fn rejects_ambiguous_author() {
        assert!(Roster::parse(&json!({"members":{"a":["foo@b"],"b":["FOO@b"]}})).is_err());
    }
}
