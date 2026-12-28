# Troubleshooting GitPulse

Identify the launch mode and affected section. Repeat the steps in demo mode without GitLab environment variables to separate startup from access problems. **Disconnect** restores startup settings after a form connection.

## Startup and connection

| Symptom | Checks |
|---|---|
| App exits before opening a window | Set `GITLAB_URL` and `GITLAB_TOKEN` together. Optional `GITLAB_PROJECT_ID` must be a positive integer. Clear all three in the current terminal before using only the form. On Windows check WebView2 |
| Web page unavailable | Check the terminal URL. If 3000 is busy the server tries 3001. If both are occupied, stop your unused server with Ctrl+C |
| Local server returns 403 | Open the printed local address directly. Foreign Host headers and requests from unrelated pages are rejected |
| GitLab unavailable or redirect returned | Check VPN, DNS, certificate trust and the final HTTPS URL. Keep any subpath, remove `/api/v4`, parameters and fragments. Redirects are disabled |
| GitLab only works through a browser SSH proxy | Check the tunnel. Enable SOCKS5 and proxy DNS in [connection settings](gitlab.md#proxy-and-ssh-tunnel). Compare host and port with the browser |
| GitLab HTTP 401 or 403 | Check token expiry, `read_api` and project permissions. Reconnect with a new token |
| Sign-in succeeds but no projects appear | Token verification reads `/user`. Catalog discovery separately requests `membership=true`. Check membership and click **Project → Refresh list** |
| GitLab remains after disconnect | Restart without startup variables for demo mode. Other tabs can have separate sessions |
| HTTP 429 or slow loading | Disable auto-refresh, wait for the limit to reset and shorten the range. Team group filters leave the initial selection unchanged |

## Reports and data

- **Team fails while the overview works.** Verify [team.json location and format](gitlab.md#2-set-up-the-team). Desktop prefers the settings directory. Provide a nonempty `members` object with a nonempty array of unique emails for each username. Save as UTF-8 and refresh.
- **Dash in Profile.** Enter the actual commit `author_email`. Supply up to ten comma-separated addresses. Check the profile’s own group and project filters.
- **Partial report.** Keep the skipped project list for internal checks. Review permissions and period length. Missing data cannot establish inactivity.
- **Incomplete MR history.** Check access, connectivity and API limits, then retry. Previously loaded pages remain in the report. See [commit history](metrics.md#commit-history).
- **Too many records.** Repository history and MR lists each allow 200 pages of 100 records per project per query. A full final page raises an error. For an individual MR the limit generates a warning. Additional MR history requests take time. Shorten the range. The web version waits up to two minutes for Team and Profile.
- **CSV failed to save.** Check disk space, write permissions, naming conflicts and the [destination](export.md). Close Excel before replacing a file on Windows.

## Builds and support

If replacing the EXE fails, close your running GitPulse copy and rebuild. If Cargo cannot find dependencies with `--offline`, allow registry access and omit that flag while keeping `--locked`.

Report your OS and architecture, GitPulse version, launch mode, section, dates, expected result and redacted error. Exclude tokens, request headers, real exports, caches and full `team.json`. If a token reached logs or messages, revoke it in GitLab and create another.

[Connection](gitlab.md) · [Operations](operations.md)

[Wiki](home.md) · [Русский](../troubleshooting.md)
