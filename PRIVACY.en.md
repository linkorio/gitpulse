# GitPulse privacy policy

[Русский](PRIVACY.md) · December 29, 2026 · GitPulse 0.1.0

GitPulse builds reports on your computer. **The GitPulse developer does not receive your tokens, GitLab data or reports.** The app sends no telemetry, crash reports or usage statistics to the developer, including anonymous statistics.

This policy covers the desktop app and the local web version.

## When GitPulse uses the network

**Demo mode** works offline with fictional data.

**When you connect to GitLab**, the app uses HTTPS to contact the server you specified in the form or startup settings. If you configure a connection through environment variables, requests may begin at startup. GitPulse sends your token to that server to verify access, along with query parameters such as a username, project ID and report dates. In the web version, the browser sends requests to a local GitPulse server on the same computer.

GitPulse reads information about projects, members, commits, merge requests, issues and CI/CD pipelines within the permissions of your token. It uses this information to display activity and calculate metrics. Requests may pass through a configured proxy. The operators of GitLab and the proxy determine their respective logging practices.

**When you download the app or open documentation on GitHub**, your browser contacts GitHub. The [GitHub privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) applies to these requests.

## What stays on your computer

| Data | Where and why it is stored |
|---|---|
| Token entered in the form | Used for GitLab requests. By default it stays in app memory or the tab’s `sessionStorage`. Browsers can restore sessions. |
| Proxy username and password | Used to authenticate to the selected proxy. Stored like the token. |
| Remembered credentials | If enabled in the desktop app, the system password manager stores the token, GitLab URL, proxy address and proxy credentials. Anyone using your OS account can reconnect. With this option enabled, the browser stores encrypted credentials in `localStorage`. GitPulse neither saves the separate encryption password nor sends it to the server. Page scripts can access credentials in an active session. JSON exports exclude secrets. |
| Settings and team roster | The interface saves the GitLab URL, proxy, language, theme, layout, selected project and team roster in local storage for subsequent sessions. You can also supply a roster in `team.json`. |
| Profile and team history | To speed up repeat reports, GitPulse caches author names and email addresses, including those of nonmembers, dates, commit and merge request identifiers and line statistics on disk. **The cache is unencrypted.** It does not contain the token itself. |
| CSV exports | Created at your request and retained as files. Check for personal data and private project names before sharing. |

## How to disconnect and delete data

1. If needed, choose **Export settings** before disconnecting. The JSON contains the URL, proxy and all teams for the selected server including email addresses. It excludes the token and cache. Keep it private.
2. Choose **GitLab → Disconnect** before closing the tab. Check the URL and choose **Disconnect and clear**. This ends the form session and deletes remembered credentials, the saved URL, proxy, last project and all teams entered for this URL and all cached reports for this URL and token. Other connections and their teams are kept. Repeat for each server you want to disconnect. After the last one, any startup connection becomes active again. To disable it, remove the GitLab settings from the environment and restart the app. Revoke the token itself in GitLab. Clear the local site’s data in your browser to remove remaining web preferences.
3. Other connections retain their caches. Other active sessions may fetch data again. To clear all caches manually, follow these steps. Close both versions of GitPulse and delete the `.gitpulse-cache` folder next to the executable or at the project root. If GitPulse uses a fallback directory, delete only its `v1-…` cache subfolders. See [cache locations by operating system](wiki/en/operations.md#report-cache).
4. Delete unwanted `team.json`, exported JSON settings and CSV files separately. Resetting preferences leaves these files intact.

## Questions

Ask general questions in [GitHub Issues](https://github.com/linkorio/gitpulse/issues). Discussions are public. Keep tokens, team files, caches, exports and screenshots with personal data out of public posts.
