# GitPulse

Track your team’s GitLab activity. Compare two weeks, see which projects each member contributed to or explore a year of commits in the activity calendar. Try the demo offline without a token.

**[Download for Windows x64](https://raw.githubusercontent.com/linkorio/gitpulse/main/downloads/GitPulse-Windows-x64-setup.exe)** · [Installation and other platforms](wiki/en/download.md) · [Run from source](wiki/en/start.md#from-source) · [Help](wiki/en/home.md)

![Year in review with demo data by month and project](wiki/images/annual.png)

## Your first report without GitLab

1. Install and open GitPulse. With no GitLab configuration, you’ll see a demo team of six. Open **Настройки** in the header, select **English** under **Язык / Language** and choose **Применить**.
2. Open **Team → Year in review**, choose **2025** and keep all groups. Find **alex** in the table. Of 1,016 commits, 534 went to `orbit/platform-api`.
3. Choose **orbit/clients**. Only **web-client** and **mobile** remain. Save a [CSV](wiki/en/export.md) to open the table in Excel.

![Members by project using demo data](wiki/images/matrix.png)

## Explore your projects

1. Create a [personal access token](https://docs.gitlab.com/user/profile/personal_access_tokens/) with `read_api` scope.
2. Click **Connect to GitLab**, enter the server URL, such as `https://gitlab.com`, paste the token and click **Connect**. See [proxy settings](wiki/en/gitlab.md#proxy-and-ssh-tunnel) for corporate networks.
3. Choose a repository in **Project** or open **Profile** to see your activity.
4. Open **Team → Team members**. Enter GitLab usernames and commit email addresses. Click **Apply**. Use **Review authors outside the team** to [match other addresses](wiki/en/team.md#authors-outside-the-team).

Commits and merge requests (MRs) appear first. Line additions and deletions load in the background. CSV export becomes available when loading finishes.

The member table and CSV show line counts by author. In the 2025 demo, **alex** added 42,614 lines and deleted 19,593. The profile breaks down [changes by month and day](wiki/en/metrics.md#line-changes).

## Find a report

| Question | View |
|---|---|
| Which projects did the team work on and which month was busiest? | [Team → Year in review](wiki/en/team.md) |
| What changed compared with the previous week or 30 days? | [Team → Monitoring](wiki/en/monitoring.md) |
| When did someone commit to a particular project? | [Profile → Activity calendar](wiki/en/profile.md) |
| Which MRs, issues and CI/CD runs are in the repository? | [Project](wiki/en/project.md) |

Cards and buttons highlight in place on hover. Switching sections preserves reports, filters and scroll position. Click **Refresh** or **Show** in Profile to update data.

## Multiple servers and teams

In **Settings → GitLab connection**, choose **+ Connect another GitLab**. Switch between connected servers without re-entering tokens during the session. Each report uses one server at a time.

In **Team**, open **Team members**, name and save the first roster, then choose **+ New team** to add another. Switch teams in the report filters. [Managing servers and teams](wiki/en/gitlab.md#multiple-servers-and-teams).

## Local data

GitPulse collects no telemetry, including anonymous statistics. The [privacy policy](PRIVACY.en.md) explains what your GitLab server receives and how to delete local data.

Profile and Team share a [daily UTC cache](wiki/en/operations.md#report-cache) in `.gitpulse-cache` beside the executable or at the project root for Cargo builds. Reports load missing days and always refresh today. Keep the cache private. It contains author names and emails.

GitPulse runs locally. The server URL, proxy type, address, port and team list are stored on your device. Credentials last for the session by default. [Remember token and proxy credentials](wiki/en/gitlab.md) uses the system password manager on desktop or password-based encryption in the browser. Confirming disconnection clears the form connection, all teams entered for this server and the entire cache for this URL and token. You can [export settings to JSON](wiki/en/gitlab.md#transfer-settings) without your token or proxy credentials first.

Keep the [web version](wiki/en/start.md#web-version) on loopback. Check who can see names and private project paths before sharing CSV files.

[Connection](wiki/en/gitlab.md) · [Metrics](wiki/en/metrics.md) · [Troubleshooting](wiki/en/troubleshooting.md) · [Updates and removal](wiki/en/operations.md)

## Developers

[Build](wiki/en/start.md) · [Architecture and tests](wiki/en/development.md) · [Release guide](wiki/en/release.md) · [Contributor instructions](AGENTS.en.md)

## License

GitPulse is distributed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for attribution and the original repository. Earlier builds retain the license they shipped with.

[Русский](README.md)
