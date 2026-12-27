use crate::{Source, projects::Project, team::DEMO_PROJECTS};
use futures::{StreamExt, stream};
use jiff::{Timestamp, civil::Date, tz::TimeZone};
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashSet};

pub(crate) struct Filter {
    user: String,
    pub(crate) start: Date,
    pub(crate) end: Date,
    emails: Vec<String>,
    project: Option<u64>,
    group: String,
}
impl Filter {
    pub(crate) fn parse(query: &str) -> Result<Self, String> {
        let url = reqwest::Url::parse(&format!("https://local/?{query}"))
            .map_err(|_| "Неверный фильтр")?;
        let params = url.query_pairs().collect::<BTreeMap<_, _>>();
        let field = |key: &str| params.get(key).map(|s| s.trim()).unwrap_or("");
        let user = field("user").trim_start_matches('@').to_owned();
        if user.len() > 255
            || !user
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
        {
            return Err("Укажите логин GitLab".into());
        }
        let date = |key| field(key).parse::<Date>().map_err(|_| "Проверьте даты");
        let (start, end) = (date("from")?, date("to")?);
        if start > end
            || start.year() < 1970
            || start.until(end).map_err(|_| "Проверьте даты")?.get_days() > 365
        {
            return Err("Выберите от 1 до 366 дней начиная с 1970 года".into());
        }
        let emails = field("email")
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_lowercase)
            .collect::<Vec<_>>();
        if emails.iter().any(|e| !e.contains('@') || e.len() > 320) || emails.len() > 10 {
            return Err("Укажите до 10 email через запятую".into());
        }
        Ok(Self {
            project: match field("project") {
                "" => None,
                id => Some(
                    id.parse::<u64>()
                        .ok()
                        .filter(|v| *v > 0)
                        .ok_or("Проверьте ID проекта.")?,
                ),
            },
            group: field("group").to_owned(),
            user,
            start,
            end,
            emails,
        })
    }

    fn includes(&self, p: &Project) -> bool {
        self.project.is_none_or(|id| id == p.id)
            && match self.group.as_str() {
                "" => true,
                "/" => p.group.is_none(),
                group => p.group.as_deref().is_some_and(|path| {
                    path == group
                        || path
                            .strip_prefix(group)
                            .is_some_and(|rest| rest.starts_with('/'))
                }),
            }
    }

    fn label(&self, projects: &[Project]) -> String {
        match self.group.as_str() {
            _ if self.project.is_some() => projects[0].name.clone(),
            "" => "Все проекты".into(),
            "/" => "Личные проекты".into(),
            group => group.to_owned(),
        }
    }
}

#[derive(Default)]
struct Activity {
    // Commits, MR opened, merged, closed without merge.
    days: BTreeMap<String, [u32; 4]>,
    seen: HashSet<String>,
}
impl Activity {
    fn accumulate(&mut self, other: Self) {
        for (day, counts) in other.days {
            for (sum, n) in self.days.entry(day).or_default().iter_mut().zip(counts) {
                *sum += n;
            }
        }
    }
    fn add(&mut self, filter: &Filter, stamp: &Value, kind: usize) -> Result<(), String> {
        let day = utc_day(stamp)?;
        if (filter.start..=filter.end).contains(&day) {
            self.days.entry(day.to_string()).or_default()[kind] += 1;
        }
        Ok(())
    }
    fn ingest(
        &mut self,
        filter: &Filter,
        uid: u64,
        entry: &Value,
        commits: bool,
    ) -> Result<(), String> {
        if entry["id"].is_null() {
            return Err("Нет ID записи".into());
        }
        if !self.seen.insert(entry["id"].to_string()) {
            return Ok(());
        }
        if commits {
            if let Some(email) = entry["author_email"].as_str()
                && filter.emails.iter().any(|e| email.eq_ignore_ascii_case(e))
            {
                self.add(filter, &entry["committed_date"], 0)?;
            }
        } else {
            let actor = |key: &str| entry[key]["id"].as_u64();
            if actor("author") == Some(uid) {
                self.add(filter, &entry["created_at"], 1)?
            }
            if actor("merge_user").or_else(|| actor("merged_by")) == Some(uid)
                && !entry["merged_at"].is_null()
            {
                self.add(filter, &entry["merged_at"], 2)?;
            }
            if entry["state"] == "closed"
                && entry["merged_at"].is_null()
                && actor("closed_by") == Some(uid)
            {
                self.add(filter, &entry["closed_at"], 3)?;
            }
        }
        Ok(())
    }
}

pub(crate) fn utc_day(stamp: &Value) -> Result<Date, String> {
    Ok(stamp
        .as_str()
        .unwrap_or("")
        .parse::<Timestamp>()
        .map_err(|_| "Некорректная дата в GitLab")?
        .to_zoned(TimeZone::UTC)
        .date())
}

async fn collect(
    source: &Source,
    base: &str,
    filter: &Filter,
    uid: u64,
    commits: bool,
) -> Result<Activity, String> {
    let mut result = Activity::default();
    if commits && filter.emails.is_empty() {
        return Ok(result);
    }
    scan(source, base, filter, commits, |entry| {
        result.ingest(filter, uid, entry, commits)
    })
    .await?;
    Ok(result)
}

pub(crate) async fn scan(
    source: &Source,
    base: &str,
    filter: &Filter,
    commits: bool,
    mut ingest: impl FnMut(&Value) -> Result<(), String>,
) -> Result<(), String> {
    let start = format!("{}T00:00:00Z", filter.start);
    let path = if commits {
        format!(
            "repository/commits?all=true&since={start}&until={}T23:59:59Z",
            filter.end
        )
    } else {
        format!(
            "merge_requests?scope=all&state=all&updated_after={start}&created_before={}T23:59:59.999Z&order_by=created_at&sort=asc",
            filter.end
        )
    };
    for page in 1..=200 {
        let list = source
            .fetch(format!("{base}/{path}&per_page=100&page={page}"))
            .await?;
        let records = list.as_array().ok_or("Ожидался список GitLab")?;
        for entry in records {
            ingest(entry)?
        }
        if records.len() < 100 {
            return Ok(());
        }
    }
    Err("Слишком много записей. Сократите период.".into())
}

fn demo(filter: &Filter, projects: &[Project]) -> Activity {
    let mut out = Activity::default();
    let mut day = filter.start;
    loop {
        let seed = day
            .to_string()
            .bytes()
            .chain(filter.user.bytes())
            .fold(2166136261u32, |n, b| {
                (n ^ u32::from(b)).wrapping_mul(16777619)
            });
        let n = seed.wrapping_mul(2654435761) ^ (seed >> 11);
        let weekend = day.weekday().to_monday_one_offset() > 5;
        // Partition the original demo calendar without changing its totals.
        let project_id = 1 + (n >> 9) as u64 % DEMO_PROJECTS.len() as u64;
        if projects.iter().any(|p| p.id == project_id) && n % 10 > if weekend { 8 } else { 2 } {
            out.days.insert(
                day.to_string(),
                [
                    1 + (n >> 5) % 9,
                    (n >> 12) % 4 / 2,
                    (n >> 16) % 6 / 4,
                    u32::from((n >> 22) % 17 == 0),
                ],
            );
        }
        if day == filter.end {
            break;
        }
        day = day.tomorrow().unwrap();
    }
    out
}

pub async fn activity(source: &Option<Source>, query: &str) -> Result<Value, String> {
    let mut f = Filter::parse(query)?;
    let mut projects = match source {
        Some(client) => client.catalog(false).await?,
        None => DEMO_PROJECTS
            .iter()
            .enumerate()
            .map(|(i, name)| Project::new(i as u64 + 1, name, &Value::Null))
            .collect(),
    };
    projects.retain(|p| f.includes(p));
    if projects.is_empty() {
        return Err("Нет доступных проектов. Обновите страницу профиля.".into());
    }
    let label = f.label(&projects);
    let Some(source) = source else {
        if f.user.is_empty() {
            f.user = "alex".into()
        }
        return Ok(
            json!({"project":label,"projectCount":projects.len(),"skipped":[],"user":f.user,"demo":true,"days":demo(&f,&projects).days,"hasEmail":true}),
        );
    };
    let api = &source.api;
    let profile = async {
        if f.user.is_empty() {
            return source.fetch(format!("{api}/user")).await;
        }
        let users = source
            .fetch(format!("{api}/users?username={}", f.user))
            .await?;
        let id = users[0]["id"].as_u64().ok_or("Пользователь не найден")?;
        source.fetch(format!("{api}/users/{id}")).await
    };
    let user = profile.await?;
    let uid = user["id"].as_u64().ok_or("Нет ID пользователя")?;
    if f.emails.is_empty() {
        for key in ["commit_email", "public_email", "email"] {
            if let Some(s) = user[key].as_str()
                && s.contains('@')
            {
                f.emails.push(s.to_lowercase())
            }
        }
    }
    let project_count = projects.len();
    let mut results = stream::iter(projects)
        .map(|project| {
            let filter = &f;
            async move {
                let base = source.project_base(project.id);
                let result = futures::try_join!(
                    collect(source, &base, filter, uid, true),
                    collect(source, &base, filter, uid, false)
                );
                (project, result)
            }
        })
        .buffered(3);
    let mut total = Activity::default();
    let mut skipped = Vec::new();
    while let Some((project, result)) = results.next().await {
        match result {
            Ok((commits, mrs)) => {
                total.accumulate(commits);
                total.accumulate(mrs);
            }
            Err(error) => skipped.push(format!("{} · {error}", project.name)),
        }
    }
    if skipped.len() == project_count {
        return Err(skipped.join(" / "));
    }
    Ok(
        json!({"project":label,"projectCount":project_count-skipped.len(),"skipped":skipped,"user":user["username"],"demo":false,"days":total.days,"hasEmail":!f.emails.is_empty()}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    fn filter() -> Filter {
        Filter::parse("from=2024-01-01&to=2024-12-31&user=alex&email=a%40b.com").unwrap()
    }
    #[test]
    fn dates_and_validation() {
        assert_eq!(filter().emails, ["a@b.com"]);
        for bad in [
            "from=2024-01-01&to=2025-01-01",
            "from=2025-02-29&to=2025-03-01",
            "from=2024-04-04&to=2024-04-01",
            "from=2024-01-01&to=2024-01-02&user=x%26admin",
            "from=2024-01-01&to=2024-01-02&project=0",
        ] {
            assert!(Filter::parse(bad).is_err());
        }
    }

    #[test]
    fn profile_scopes_sum_each_counter_and_each_day() {
        let load = |scope: &str| {
            futures::executor::block_on(activity(
                &None,
                &format!("from=2024-01-01&to=2024-12-31{scope}"),
            ))
        };
        let all = load("").unwrap();
        assert_eq!(all["projectCount"], 4);
        assert_eq!(all["project"], "Все проекты");
        assert_eq!(load("&group=orbit").unwrap()["projectCount"], 3);
        assert!(load("&group=orb").is_err());
        assert!(load("&group=orbit&project=4").is_err());
        let mut sum = Activity::default();
        for scope in ["&project=1", "&group=orbit%2Fclients", "&project=4"] {
            let part = load(scope).unwrap();
            assert_ne!(part["days"], all["days"]);
            sum.accumulate(Activity {
                days: serde_json::from_value(part["days"].clone()).unwrap(),
                ..Default::default()
            });
        }
        assert_eq!(json!(sum.days), all["days"]);
        let same = Activity {
            days: sum.days.clone(),
            ..Default::default()
        };
        sum.accumulate(same);
        for (date, counts) in sum.days {
            for (index, n) in counts.iter().enumerate() {
                assert_eq!(
                    u64::from(*n),
                    2 * all["days"][&date][index].as_u64().unwrap()
                );
            }
        }
    }
    #[test]
    fn commits_unique_and_utc() {
        let mut a = Activity::default();
        for (id, email, stamp) in [
            (1, "A@B.COM", "2024-01-01T00:00:00Z"),
            (1, "a@b.com", "2024-01-01T00:00:00Z"),
            (2, "other@example.org", "2024-01-01T01:00:00Z"),
            (3, "a@b.com", "2025-01-01T01:00:00+03:00"),
            (4, "a@b.com", "2025-01-01T00:00:00Z"),
        ] {
            a.ingest(
                &filter(),
                1,
                &json!({"id":id,"author_email":email,"committed_date":stamp}),
                true,
            )
            .unwrap();
        }
        assert_eq!(a.days.len(), 2);
        assert_eq!(a.days["2024-01-01"], [1, 0, 0, 0]);
        assert_eq!(a.days["2024-12-31"], [1, 0, 0, 0]);
    }
    #[test]
    fn actions_are_attributed_to_actor() {
        let mut a = Activity::default();
        let stamp = "2024-02-29T11:00:00Z";
        for mr in [
            json!({"id":1,"author":{"id":7},"created_at":stamp,"merge_user":{"id":8},"merged_at":stamp}),
            json!({"id":2,"author":{"id":8},"created_at":stamp,"merge_user":{"id":7},"merged_at":stamp}),
            json!({"id":3,"author":{"id":7},"created_at":"2023-12-01T00:00:00Z","state":"closed","closed_by":{"id":7},"closed_at":stamp}),
            json!({"id":4,"state":"opened","closed_by":{"id":7},"closed_at":stamp}),
            json!({"id":5,"merged_by":{"id":7},"merged_at":stamp}),
        ] {
            a.ingest(&filter(), 7, &mr, false).unwrap()
        }
        assert_eq!(a.days.len(), 1);
        assert_eq!(a.days["2024-02-29"], [0, 1, 2, 1]);
    }
}
