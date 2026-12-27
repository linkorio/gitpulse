use crate::Source;
use jiff::{Timestamp, civil::Date, tz::TimeZone};
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashSet};

pub(crate) struct Filter {
    user: String,
    pub(crate) start: Date,
    pub(crate) end: Date,
    emails: Vec<String>,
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
            user,
            start,
            end,
            emails,
        })
    }
}

#[derive(Default)]
struct Activity {
    // Commits, MR opened, merged, closed without merge.
    days: BTreeMap<String, [u32; 4]>,
    seen: HashSet<String>,
}
impl Activity {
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

fn demo(filter: &Filter) -> Activity {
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
        if n % 10 > if weekend { 8 } else { 2 } {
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
    let Some(source) = source else {
        if f.user.is_empty() {
            f.user = "alex".into()
        }
        return Ok(
            json!({"project":"orbit / platform-api","user":f.user,"demo":true,"days":demo(&f).days,"hasEmail":true}),
        );
    };
    let api = &source.api;
    let selected = source.resolve_project(None).await?;
    let base = source.project_base(selected.id);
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
    let (commits, mut mrs) = futures::try_join!(
        collect(source, &base, &f, uid, true),
        collect(source, &base, &f, uid, false)
    )?;
    for (date, counts) in commits.days {
        mrs.days.entry(date).or_default()[0] = counts[0]
    }
    Ok(
        json!({"project":selected.name,"user":user["username"],"demo":false,"days":mrs.days,"hasEmail":!f.emails.is_empty()}),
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
        ] {
            assert!(Filter::parse(bad).is_err());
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
