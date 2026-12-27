use crate::{Source, team::DEMO_PROJECTS};
use serde_json::{Value, json};
use std::time::{Duration, Instant};
use tokio::sync::Mutex;

#[derive(Clone, Debug)]
pub(crate) struct Project {
    pub id: u64,
    pub name: String,
    pub group: Option<String>,
}
impl Project {
    pub(crate) fn new(id: u64, name: &str, namespace: &Value) -> Self {
        let group = if namespace["kind"] == "user" {
            None
        } else {
            namespace["full_path"]
                .as_str()
                .filter(|path| !path.is_empty())
                .or_else(|| name.rsplit_once('/').map(|(path, _)| path))
                .map(str::to_owned)
        };
        Self {
            id,
            name: name.into(),
            group,
        }
    }
    pub(crate) fn summary(&self) -> Value {
        json!({"id":self.id,"name":self.name,"group":self.group})
    }
}
pub(crate) type CatalogCache = Mutex<Option<(Instant, Vec<Project>)>>;

async fn discover<F, Fut>(
    api: &str,
    preferred: Option<u64>,
    mut fetch: F,
) -> Result<Vec<Project>, String>
where
    F: FnMut(String) -> Fut,
    Fut: Future<Output = Result<Value, String>>,
{
    let mut list = Vec::new();
    let mut after = 0;
    loop {
        let mut url =
            format!("{api}/projects?membership=true&simple=true&order_by=id&sort=asc&per_page=100");
        if after > 0 {
            url.push_str(&format!("&id_after={after}"))
        }
        let page = fetch(url).await?;
        let rows = page.as_array().ok_or("GitLab не вернул список проектов")?;
        for row in rows {
            let id = row["id"]
                .as_u64()
                .filter(|id| *id > after)
                .ok_or("Нарушен порядок ID в списке проектов GitLab")?;
            let name = row["path_with_namespace"]
                .as_str()
                .filter(|s| !s.is_empty())
                .ok_or("Нет имени проекта в GitLab")?;
            list.push(Project::new(id, name, &row["namespace"]));
            after = id;
        }
        if rows.len() < 100 {
            break;
        }
    }
    if list.is_empty() {
        return Err("У владельца токена нет доступных проектов с участием в GitLab.".into());
    }
    list.sort_by_cached_key(|p| (Some(p.id) != preferred, p.name.to_lowercase()));
    Ok(list)
}

impl Source {
    pub(crate) async fn catalog(&self, reload: bool) -> Result<Vec<Project>, String> {
        let mut cache = self.catalog.lock().await;
        if !reload
            && let Some((at, list)) = &*cache
            && at.elapsed() < Duration::from_secs(60)
        {
            return Ok(list.clone());
        }
        let list = discover(&self.api, self.preferred, |url| self.fetch(url)).await?;
        *cache = Some((Instant::now(), list.clone()));
        Ok(list)
    }

    pub(crate) async fn resolve_project(&self, id: Option<u64>) -> Result<Project, String> {
        self.catalog(false)
            .await?
            .into_iter()
            .find(|p| id.is_none_or(|id| p.id == id))
            .ok_or_else(|| "Проект недоступен. Обновите список проектов GitLab.".into())
    }
}

pub async fn projects(source: &Option<Source>) -> Result<Value, String> {
    let items = match source {
        Some(client) => client
            .catalog(true)
            .await?
            .into_iter()
            .map(|p| p.summary())
            .collect::<Vec<_>>(),
        None => DEMO_PROJECTS
            .iter()
            .enumerate()
            .map(|(i, name)| Project::new(i as u64 + 1, name, &Value::Null).summary())
            .collect(),
    };
    Ok(json!({"demo":source.is_none(),"projects":items}))
}
pub async fn snapshot(source: &Option<Source>, project: Option<u64>) -> Result<Value, String> {
    if let Some(client) = source {
        let selected = client.resolve_project(project).await?;
        return client.dashboard(selected.id).await;
    }
    let id = project.unwrap_or(1);
    if !(1..=DEMO_PROJECTS.len() as u64).contains(&id) {
        return Err("Нет такого демопроекта".into());
    }
    let mut data: Value =
        serde_json::from_str(include_str!("../ui/demo.json")).map_err(|e| e.to_string())?;
    let offset = id as usize - 1;
    data["projectId"] = json!(id);
    data["project"] = json!(DEMO_PROJECTS[offset]);
    for key in ["mrs", "issues", "pipes"] {
        let rows = data[key].as_array_mut().unwrap();
        rows.rotate_left(offset);
        rows.truncate(rows.len() - offset * 2);
        for (i, row) in rows.iter_mut().enumerate() {
            row["id"] = json!(row["id"].as_u64().unwrap() + 1000 * offset as u64);
            if offset > 0 && key == "pipes" {
                row["status"] = json!(if (i + offset).is_multiple_of(3 + offset) {
                    "failed"
                } else {
                    "success"
                });
            }
        }
    }
    Ok(data)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_use_full_paths_and_keep_personal_namespaces_separate() {
        let nested = Project::new(
            1,
            "org/tools/api",
            &json!({"kind":"group","full_path":"org/tools"}),
        );
        assert_eq!(nested.summary()["group"], "org/tools");
        assert_eq!(
            Project::new(2, "other/tools/api", &Value::Null).summary()["group"],
            "other/tools"
        );
        assert!(
            Project::new(3, "sam/api", &json!({"kind":"user","full_path":"sam"}))
                .group
                .is_none()
        );
    }

    #[test]
    fn reads_multiple_pages_and_prioritizes_preferred() {
        let mut calls = 0;
        let projects = futures::executor::block_on(discover(
            "https://example.org/sub/api/v4",
            Some(500),
            |url| {
                assert!(url.starts_with("https://example.org/sub/api/v4/projects?membership=true"));
                calls += 1;
                let response = if calls == 1 {
                    assert!(!url.contains("id_after"));
                    Value::Array(
                        (1..=100)
                            .map(|id| json!({"id":id*2,"path_with_namespace":format!("org/{id}")}))
                            .collect(),
                    )
                } else {
                    assert_eq!(calls, 2);
                    assert!(url.ends_with("id_after=200"));
                    json!([{"id":500,"path_with_namespace":"z/archive","archived":true}])
                };
                std::future::ready(Ok(response))
            },
        ))
        .unwrap();
        assert_eq!(projects.len(), 101);
        assert_eq!(projects[0].name, "z/archive");
        assert_eq!(projects[1].name, "org/1");
    }

    #[test]
    fn fails_on_empty_or_invalid_results() {
        for value in [
            json!([]),
            json!({}),
            json!([{"id":1}]),
            json!([{"id":1,"path_with_namespace":"a"},{"id":1,"path_with_namespace":"a"}]),
        ] {
            assert!(
                futures::executor::block_on(discover("https://example.org/api/v4", None, |_| {
                    std::future::ready(Ok(value.clone()))
                }))
                .is_err()
            );
        }
    }
    #[test]
    fn switch_projects() {
        futures::executor::block_on(async {
            let list = projects(&None).await.unwrap();
            for entry in list["projects"].as_array().unwrap() {
                let id = entry["id"].as_u64().unwrap();
                let data = snapshot(&None, Some(id)).await.unwrap();
                assert_eq!(data["project"], entry["name"]);
                assert_eq!(data["mrs"].as_array().unwrap().len(), 10 - id as usize * 2);
            }
            assert!(snapshot(&None, Some(99)).await.is_err());
        });
    }
}
