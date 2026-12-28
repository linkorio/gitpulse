mod activity;
mod cache;
mod projects;
pub use projects::{projects, snapshot};
mod team;
pub use team::{team, team_from_file, team_report};
mod gitlab;
pub use activity::{activity, lines};
pub use gitlab::Source;
#[test]
fn demo_content() {
    let data = futures::executor::block_on(snapshot(&None, None)).unwrap();
    assert_eq!(data["demo"], true);
    assert_eq!(data["pipes"].as_array().unwrap().len(), 30);
}
