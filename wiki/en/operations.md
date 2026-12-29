# Operating GitPulse

## First run

1. Install the [package for your OS](install.md) or [start a local server](start.md). Check the [demo report](home.md#demo-check).
2. Enter a trusted URL and token in the [GitLab form](gitlab.md). Open **Project**, refresh the catalog and compare open MRs with GitLab.
3. [Set up the team](gitlab.md#2-set-up-the-team). Check a short monitoring period, skipped projects, commits outside the team and a trial [export](export.md).

## Data locations

| Data | Location and lifetime |
|---|---|
| Tauri form connection | Process memory until disconnection or exit by default. [Remembered credentials](gitlab.md) persist in the system password manager. Pending requests can finish with the previous source |
| Browser form connection | `gitpulse-connection` in tab `sessionStorage`, including the token. Browsers can restore tabs. Click **Disconnect** before closing |
| Startup connection | Process environment. Restart to change |
| Form URL and proxy | `gitpulse-connection-defaults` in `localStorage` without a plaintext token. Remembered web credentials are stored here in encrypted form. **Forget URL and proxy** removes it |
| Form roster | `gitpulse-roster:<GitLab URL>` in `localStorage`. **Reset team** removes only the selected team for this URL |
| Team file | Tauri [settings directory](install.md#team-settings), then working directory if missing. The web server checks only the working directory |
| Language, theme and project | App or site `localStorage` keys `gitpulse-language`, `gitpulse-theme`, `gitpulse-layout`, `gitpulse-project-true` and `gitpulse-project:<GitLab URL>`. Without a new layout, GitPulse reads the active dashboard from `gitpulse-v1`. The old key remains for rollback. Each server has its own last project |
| Reports | Recalculated on request from cached and fresh history. Saved CSV files remain on disk |

There is no server database or migration step. Keep the web port off the network. With environment credentials, local processes with port access can read results as the token owner. Avoid running this as a shared service.

## Report cache

Profile and Team share project history. Cargo builds use `.gitpulse-cache` at the project root. Installed builds use it beside the executable. For a macOS `.app` bundle or if the directory cannot be created, GitPulse tries `%LOCALAPPDATA%\GitPulse` on Windows, `$HOME/Library/Caches/GitPulse` on macOS or `$XDG_CACHE_HOME/GitPulse` (usually `$HOME/.cache/GitPulse`) on Linux. Reports remain usable without disk writes.

After loading February 2024, a full-year request fetches January and March through December. All 366 days including February 29 count. Today in UTC refreshes every time. Yesterday is reused for one hour and older days for seven days from loading. Late pushes and rewritten history may appear with a delay. GitPulse rechecks the MR list on every request. Demo mode requires no cache.

The unencrypted cache includes author names, emails, dates, SHAs, MR numbers and line stats. Different GitLab URLs and tokens use separate directories. The token itself is never written. Confirming disconnection removes history and stats for the current URL and token from both cache locations. Other sessions may fetch data again. To force a historical reload or remove data before handing over a computer, close both versions and delete the cache directory. In the fallback directory, delete only the `v1-…` cache subdirectories.

## Maintenance

- Before rotating tokens check that the new token can access the required projects. Reconnect, refresh the report and revoke the old token in GitLab. **Disconnect** does not revoke a token.
- Back up `team.json` and necessary CSV files securely before upgrading. The desktop app creates `team.example.json` at first launch if absent. Existing examples remain unchanged.
- Close the app, update using the same installation method and repeat the first-run checks. For web, stop the process, replace the binary and restart from the previous working directory.
- If the upgrade fails, close it and restore the last verified package. Uninstall first if the installer prevents downgrades. Compare the roster format with the previous example and restore the backup if needed.

## Removal

Disconnect all GitLab servers and close the app. On Windows choose **GitPulse → Uninstall** in Installed apps. On macOS move GitPulse from Applications to Trash. On Linux use the same package manager you used to install it.

Check for copies of `team.json`, exports, caches, app settings and site data for each address and port. Clearing site data removes local rosters, URLs, proxies and layouts. Remove unused environment variables where you defined them.

[Troubleshooting](troubleshooting.md) · [Home](home.md)

[Wiki](home.md) · [Русский](../operations.md)
