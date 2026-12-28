use crate::{Source, projects::Project, team::DEMO_PROJECTS};
use futures::{StreamExt, stream};
use jiff::{Timestamp, civil::Date, tz::TimeZone};
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashSet, VecDeque};

pub(crate) struct Filter {
    user: String,
    pub(crate) start: Date,
    pub(crate) end: Date,
    emails: Vec<String>,
    project: Option<u64>,
    group: String,
    pub(crate) defer_lines: bool,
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
            defer_lines: field("lines") == "lazy",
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

// За день: добавлено строк, удалено строк, коммитов без статистики.
#[derive(Default)]
pub(crate) struct Lines {
    pub(crate) days: BTreeMap<String, [u64; 3]>,
    pending: Vec<(String, String, Option<u32>)>,
}

fn stats(commit: &Value) -> Option<[u64; 3]> {
    let stats = &commit["stats"];
    Some([
        stats["additions"].as_u64()?,
        stats["deletions"].as_u64()?,
        0,
    ])
}

impl Lines {
    fn add(&mut self, date: String, counts: [u64; 3]) {
        for (sum, n) in self.days.entry(date).or_default().iter_mut().zip(counts) {
            *sum += n;
        }
    }

    pub(crate) fn record(&mut self, date: Date, commit: &Value, origin: Origin) {
        if let Some(counts) = stats(commit) {
            self.add(date.to_string(), counts);
        } else if matches!(origin, Origin::Original | Origin::DeferredPage(_))
            && let Ok(sha) = commit_id(commit)
            && matches!(sha.len(), 40 | 64)
            && sha.bytes().all(|b| b.is_ascii_hexdigit())
        {
            let page = match origin {
                Origin::DeferredPage(n) => Some(n),
                _ => None,
            };
            self.pending.push((date.to_string(), sha.to_owned(), page));
        } else {
            self.add(date.to_string(), [0, 0, 1]);
        }
    }

    pub(crate) fn defer(&mut self, project: u64, user: Option<&str>, jobs: &mut Vec<Value>) {
        for (day, sha, page) in std::mem::take(&mut self.pending) {
            self.add(day.clone(), [0, 0, 1]);
            jobs.push(json!([project, page, sha, day, user]));
        }
    }

    // В списке коммитов MR статистики обычно нет. Запрашиваем только зачтённые SHA.
    pub(crate) async fn resolve<F, Fut>(&mut self, fetch: F)
    where
        F: Fn(String) -> Fut,
        Fut: Future<Output = Result<Value, String>>,
    {
        let mut replies = stream::iter(std::mem::take(&mut self.pending))
            .map(|(date, sha, _)| {
                let request = fetch(format!("repository/commits/{sha}?stats=true"));
                async move {
                    let counts = request.await.ok().and_then(|v| stats(&v));
                    (date, counts.unwrap_or([0, 0, 1]))
                }
            })
            .buffer_unordered(2);
        while let Some((date, counts)) = replies.next().await {
            self.add(date, counts);
        }
    }

    pub(crate) fn demo(&mut self, date: Date, n: u32, commits: u32) {
        self.add(
            date.to_string(),
            [
                u64::from(commits * ((n >> 8) % 83)),
                u64::from(commits * ((n >> 16) % 41)),
                0,
            ],
        );
    }
}

#[derive(Default)]
struct Activity {
    // Commits, MR opened, merged, closed without merge.
    days: BTreeMap<String, [u32; 4]>,
    lines: Lines,
    mr_only: u32,
}
impl Activity {
    fn accumulate(&mut self, other: Self) {
        self.mr_only += other.mr_only;
        for (date, counts) in other.lines.days {
            self.lines.add(date, counts);
        }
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
        origin: Origin,
    ) -> Result<(), String> {
        if origin != Origin::Request {
            if let Some(email) = entry["author_email"].as_str()
                && filter
                    .emails
                    .iter()
                    .any(|e| email.trim().eq_ignore_ascii_case(e))
            {
                let day = utc_day(&entry["committed_date"])?;
                if !(filter.start..=filter.end).contains(&day) {
                    return Ok(());
                }
                self.days.entry(day.to_string()).or_default()[0] += 1;
                self.lines.record(day, entry, origin);
                if origin == Origin::Original {
                    self.mr_only += 1;
                }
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

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Origin {
    Repository,
    DeferredPage(u32),
    Request,
    Original,
}

async fn pages<F, Fut>(
    fetch: &F,
    path: String,
    mut visit: impl FnMut(&Value, u32) -> Result<(), String>,
) -> Result<(), String>
where
    F: Fn(String) -> Fut,
    Fut: Future<Output = Result<Value, String>>,
{
    for page in 1..=200 {
        let list = fetch(format!("{path}&per_page=100&page={page}")).await?;
        let records = list.as_array().ok_or("Ожидался список GitLab")?;
        for entry in records {
            visit(entry, page)?
        }
        if records.len() < 100 {
            return Ok(());
        }
    }
    Err("Слишком много записей. Сократите период.".into())
}

fn history_path(filter: &Filter, with_stats: bool) -> String {
    format!(
        "repository/commits?all=true&with_stats={with_stats}&since={}T00:00:00Z&until={}T23:59:59Z",
        filter.start, filter.end
    )
}

fn line_path(query: &str) -> Result<(u64, String), String> {
    let filter = Filter::parse(query)?;
    let project = filter.project.ok_or("Укажите проект")?;
    let url =
        reqwest::Url::parse(&format!("https://local/?{query}")).map_err(|_| "Неверный фильтр")?;
    let params = url.query_pairs().collect::<BTreeMap<_, _>>();
    let path = match (params.get("page"), params.get("sha")) {
        (Some(page), None) => {
            let n = page
                .parse::<u32>()
                .ok()
                .filter(|n| (1..=200).contains(n))
                .ok_or("Проверьте номер страницы")?;
            format!("{}&per_page=100&page={n}", history_path(&filter, true))
        }
        (None, Some(sha))
            if matches!(sha.len(), 40 | 64) && sha.bytes().all(|b| b.is_ascii_hexdigit()) =>
        {
            format!("repository/commits/{sha}?stats=true")
        }
        _ => return Err("Укажите страницу или SHA коммита".into()),
    };
    Ok((project, path))
}

pub async fn lines(source: &Option<Source>, query: &str) -> Result<Value, String> {
    let client = source.as_ref().ok_or("Нет подключения к GitLab")?;
    let (project, path) = line_path(query)?;
    let reply = client
        .fetch(format!("{}/{path}", client.project_base(project)))
        .await?;
    let commits = reply
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_else(|| std::slice::from_ref(&reply));
    Ok(commits
        .iter()
        .filter_map(|entry| {
            let [added, deleted, _] = stats(entry)?;
            Some((commit_id(entry).ok()?.to_owned(), json!([added, deleted])))
        })
        .collect())
}

// Keep a single SHA set per project. Repository pages take precedence over MR copies.
pub(crate) async fn scan<F, Fut>(
    fetch: F,
    filter: &Filter,
    include_commits: bool,
    mut ingest: impl FnMut(&Value, Origin) -> Result<(), String>,
) -> Result<usize, String>
where
    F: Fn(String) -> Fut,
    Fut: Future<Output = Result<Value, String>>,
{
    let start = format!("{}T00:00:00Z", filter.start);
    let mut seen = HashSet::new();
    let mut requests = HashSet::new();
    let mut pending = VecDeque::new();
    let mut incomplete = 0;
    if include_commits {
        let path = history_path(filter, !filter.defer_lines);
        pages(&fetch, path, |entry, page| {
            let origin = if filter.defer_lines {
                Origin::DeferredPage(page)
            } else {
                Origin::Repository
            };
            let sha = commit_id(entry)?;
            if seen.insert(sha.to_owned()) {
                ingest(entry, origin)?;
            }
            Ok(())
        })
        .await?;
    }
    let path = format!(
        "merge_requests?scope=all&state=all&updated_after={start}&created_before={}T23:59:59.999Z&order_by=created_at&sort=asc",
        filter.end
    );
    pages(&fetch, path, |entry, _| {
        let id = entry["id"].as_u64().ok_or("Нет ID записи")?;
        if requests.insert(id) {
            ingest(entry, Origin::Request)?;
            if include_commits {
                match entry["iid"].as_u64().filter(|n| *n > 0) {
                    Some(iid) => pending.push_back((iid, 1, false)),
                    None => incomplete += 1,
                }
            }
        }
        Ok(())
    })
    .await?;

    // Освободившийся слот сразу занимает следующая страница MR.
    let mut active = stream::FuturesUnordered::new();
    loop {
        while active.len() < 2 {
            let Some((iid, page, invalid)) = pending.pop_front() else {
                break;
            };
            let request = fetch(format!(
                "merge_requests/{iid}/commits?per_page=100&page={page}"
            ));
            active.push(async move { (iid, page, invalid, request.await) });
        }
        let Some((iid, page, mut invalid, reply)) = active.next().await else {
            break;
        };
        let Some(records) = reply.as_ref().ok().and_then(Value::as_array) else {
            incomplete += 1;
            continue;
        };
        for entry in records {
            let Ok(sha) = commit_id(entry) else {
                invalid = true;
                continue;
            };
            if seen.contains(sha) {
                continue;
            }
            let Ok(day) = utc_day(&entry["committed_date"]) else {
                invalid = true;
                continue;
            };
            if (filter.start..=filter.end).contains(&day) {
                ingest(entry, Origin::Original)?;
                seen.insert(sha.to_owned());
            }
        }
        if records.len() >= 100 && page < 200 {
            pending.push_back((iid, page + 1, invalid));
        } else if invalid || records.len() >= 100 {
            incomplete += 1;
        }
    }
    Ok(incomplete)
}

fn commit_id(entry: &Value) -> Result<&str, String> {
    entry["id"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Нет SHA коммита".into())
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
            let commits = 1 + (n >> 5) % 9;
            out.lines.demo(day, n, commits);
            out.days.insert(
                day.to_string(),
                [
                    commits,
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
        let report = demo(&f, &projects);
        return Ok(
            json!({"project":label,"projectCount":projects.len(),"skipped":[],"user":f.user,"demo":true,"days":report.days,"lines":report.lines.days,"hasEmail":true}),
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
                let mut activity = Activity::default();
                let result = scan(
                    |path| source.fetch(format!("{base}/{path}")),
                    filter,
                    !filter.emails.is_empty(),
                    |entry, origin| activity.ingest(filter, uid, entry, origin),
                )
                .await;
                if result.is_ok() && !filter.defer_lines {
                    activity
                        .lines
                        .resolve(|path| source.fetch(format!("{base}/{path}")))
                        .await;
                }
                (project, activity, result)
            }
        })
        .buffered(3);
    let mut total = Activity::default();
    let mut skipped = Vec::new();
    let mut incomplete = 0;
    let mut jobs = Vec::new();
    while let Some((project, mut activity, result)) = results.next().await {
        match result {
            Ok(missing) => {
                incomplete += missing;
                activity.lines.defer(project.id, None, &mut jobs);
                total.accumulate(activity);
            }
            Err(error) => skipped.push(format!("{} · {error}", project.name)),
        }
    }
    if skipped.len() == project_count {
        return Err(skipped.join(" / "));
    }
    Ok(
        json!({"project":label,"projectCount":project_count-skipped.len(),"skipped":skipped,"user":user["username"],"demo":false,"days":total.days,"lineJobs":jobs,"lines":total.lines.days,"hasEmail":!f.emails.is_empty(),"mrOnly":total.mr_only,"incompleteMrs":incomplete}),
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
    fn lazy_scan_defers_only_counted_commits_and_preserves_page() {
        let f = Filter::parse("from=2024-01-01&to=2024-01-31&email=a@b.com&lines=lazy").unwrap();
        let mut activity = Activity::default();
        let commit = |id: char| json!({"id":id.to_string().repeat(40),"author_email":"a@b.com","committed_date":"2024-01-02T00:00:00Z"});
        let fetch = |path: String| {
            let response = if path.starts_with("repository/commits?") {
                assert!(path.contains("with_stats=false"));
                if path.ends_with("page=1") {
                    Value::Array(vec![commit('a'); 100])
                } else {
                    json!([commit('b')])
                }
            } else if path.starts_with("merge_requests?") {
                json!([{"id":1,"iid":2}])
            } else {
                assert!(path.starts_with("merge_requests/2/commits?"));
                json!([commit('a'), commit('c')])
            };
            std::future::ready(Ok(response))
        };
        futures::executor::block_on(scan(fetch, &f, true, |v, o| activity.ingest(&f, 1, v, o)))
            .unwrap();
        let mut jobs = Vec::new();
        activity.lines.defer(7, None, &mut jobs);
        assert_eq!(activity.days["2024-01-02"], [3, 0, 0, 0]);
        assert_eq!(activity.lines.days["2024-01-02"], [0, 0, 3]);
        assert_eq!(
            jobs,
            vec![
                json!([7, 1, "a".repeat(40), "2024-01-02", null]),
                json!([7, 2, "b".repeat(40), "2024-01-02", null]),
                json!([7, null, "c".repeat(40), "2024-01-02", null])
            ]
        );
    }

    #[test]
    fn line_requests_are_scoped_to_one_page_or_sha() {
        let path = |arg: &str| line_path(&format!("from=2024-01-01&to=2024-01-31&project=7&{arg}"));
        let (project, page) = path("page=2").unwrap();
        assert_eq!(project, 7);
        assert!(page.contains("with_stats=true"));
        assert!(page.ends_with("per_page=100&page=2"));
        let sha = "a".repeat(40);
        assert_eq!(
            path(&format!("sha={sha}")).unwrap().1,
            format!("repository/commits/{sha}?stats=true")
        );
        for invalid in [
            "page=0",
            "page=201",
            "sha=../",
            "page=1&sha=a",
            "project=0&page=1",
        ] {
            assert!(path(invalid).is_err());
        }
    }

    #[test]
    fn missing_stats_do_not_erase_known_lines() {
        let day = filter().start;
        let mut a = Activity::default();
        for _ in 0..2 {
            let mut project = Activity::default();
            let lines = &mut project.lines;
            lines.record(
                day,
                &json!({"stats":{"additions":5,"deletions":3}}),
                Origin::Repository,
            );
            lines.record(day, &json!({"stats":{"additions":9}}), Origin::Repository);
            lines.record(day, &json!({"id":"b".repeat(40)}), Origin::Original);
            futures::executor::block_on(
                lines.resolve(|_| std::future::ready(Err("Нет доступа".into()))),
            );
            a.accumulate(project);
        }
        assert_eq!(a.lines.days["2024-01-01"], [10, 6, 4]);
    }

    #[test]
    fn commits_unique_and_utc() {
        let mut a = Activity::default();
        let commits = [
            (1, "A@B.COM", "2024-01-01T00:00:00Z"),
            (1, "a@b.com", "2024-01-01T00:00:00Z"),
            (2, "other@example.org", "2024-01-01T01:00:00Z"),
            (3, "a@b.com", "2025-01-01T01:00:00+03:00"),
            (4, "a@b.com", "2025-01-01T00:00:00Z"),
        ].map(|(id,email,stamp)|json!({"stats":{"additions":id,"deletions":1},"id":id.to_string(),"author_email":email,"committed_date":stamp}));
        let f = filter();
        futures::executor::block_on(scan(
            |path| {
                std::future::ready(Ok(if path.starts_with("repository/commits?all=true") {
                    json!(commits)
                } else {
                    json!([])
                }))
            },
            &f,
            true,
            |entry, origin| a.ingest(&f, 1, entry, origin),
        ))
        .unwrap();
        assert_eq!(a.days.len(), 2);
        assert_eq!(a.lines.days["2024-01-01"], [1, 1, 0]);
        assert_eq!(a.lines.days["2024-12-31"], [3, 1, 0]);
        assert_eq!(a.days["2024-01-01"], [1, 0, 0, 0]);
        assert_eq!(a.days["2024-12-31"], [1, 0, 0, 0]);
    }
    #[test]
    fn merges_mr_pages_once_and_keeps_repository_data_on_partial_failure() {
        let f = filter();
        let mut a = Activity::default();
        let stamp = "2024-02-29T11:00:00Z";
        let commit = |id: &str| json!({"id":id,"author_email":"a@b.com","committed_date":stamp});
        let fetch = |path: String| {
            let result = if path.starts_with("repository/commits?all=true&") {
                Ok(json!([commit("shared"), commit("squash")]))
            } else if path.starts_with("merge_requests?scope=all&state=all&") {
                let mr = json!({"id":301,"iid":7,"author":{"id":9},"created_at":stamp,"merge_user":{"id":1},"merged_at":stamp});
                Ok(json!([mr,mr,{"id":302,"iid":8},{"id":303,"iid":9}]))
            } else {
                match path.as_str() {
                    "merge_requests/7/commits?per_page=100&page=1" => Ok(Value::Array(
                        (0..100).map(|id| commit(&id.to_string())).collect(),
                    )),
                    "merge_requests/7/commits?per_page=100&page=2" => {
                        Ok(json!([commit("shared"), commit("last")]))
                    }
                    "merge_requests/8/commits?per_page=100&page=1" => {
                        Ok(json!([commit("last"),commit("1"),
                    {"id":"outside","author_email":"a@b.com","committed_date":"2025-01-01T00:00:00Z"},
                    {"id":"other","author_email":"other@example.org","committed_date":stamp}]))
                    }
                    "merge_requests/9/commits?per_page=100&page=1" => Err("Нет доступа".into()),
                    _ => panic!("Неожиданный запрос {path}"),
                }
            };
            std::future::ready(result)
        };
        let incomplete = futures::executor::block_on(scan(fetch, &f, true, |entry, origin| {
            a.ingest(&f, 1, entry, origin)
        }))
        .unwrap();
        assert_eq!(incomplete, 1);
        assert_eq!(a.days.len(), 1);
        assert_eq!(a.days["2024-02-29"], [103, 0, 1, 0]);
        assert_eq!(a.mr_only, 101);
    }

    #[test]
    fn no_email_still_counts_mrs_without_commit_queries() {
        let f = Filter::parse("from=2024-01-01&to=2024-12-31").unwrap();
        let mut a = Activity::default();
        let fetch = |path: String| {
            assert!(path.starts_with("merge_requests?"));
            std::future::ready(Ok(
                json!([{"id":123,"iid":1,"author":{"id":7},"created_at":"2024-04-04T00:00:00Z"}]),
            ))
        };
        futures::executor::block_on(scan(fetch, &f, false, |entry, origin| {
            a.ingest(&f, 7, entry, origin)
        }))
        .unwrap();
        assert_eq!(a.days["2024-04-04"], [0, 1, 0, 0]);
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
            a.ingest(&filter(), 7, &mr, Origin::Request).unwrap()
        }
        assert_eq!(a.days.len(), 1);
        assert_eq!(a.days["2024-02-29"], [0, 1, 2, 1]);
    }
}
