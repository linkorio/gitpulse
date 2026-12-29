# Developing GitPulse

Use stable Rust with edition 2024 support, Cargo, rustfmt and Clippy. Desktop builds require [Tauri system dependencies](https://v2.tauri.app/start/prerequisites/). Work from the repository root. See [startup](start.md) for both modes and [AGENTS](../../AGENTS.en.md) for contributor instructions.

## Project map

| Files | Responsibilities |
|---|---|
| [src/lib.rs](../../src/lib.rs), [src/gitlab.rs](../../src/gitlab.rs) | Library API, data source, HTTPS client, user verification and widget data |
| [src/projects.rs](../../src/projects.rs) | Catalog, groups, default project and demo overview |
| [src/activity.rs](../../src/activity.rs), [src/team.rs](../../src/team.rs) | Date ranges, pagination, author matching, profile and team |
| [src/cache.rs](../../src/cache.rs) | Daily repository history, MR commits and line statistics |
| [src/main.rs](../../src/main.rs) | Local Tokio and httparse server, embedded files, header checks and API |
| [desktop/src/main.rs](../../desktop/src/main.rs), [export.rs](../../desktop/src/export.rs) | Tauri commands, in-memory connection, settings directory and CSV |
| [ui/connection.js](../../ui/connection.js) | Shared connection form, transport selection and tab sessions |
| [ui/navigation.js](../../ui/navigation.js) | Views, history and shared in-memory project catalog |
| [team.js](../../ui/team.js), [activity.js](../../ui/activity.js), [app.js](../../ui/app.js) | Team, Profile and Project views, filters and client aggregation |
| [groups.js](../../ui/groups.js), [calendar.js](../../ui/calendar.js), [theme.js](../../ui/theme.js), [i18n.js](../../ui/i18n.js), [style.css](../../ui/style.css) | Shared controls, settings, translations and appearance |

## Local API and Tauri

Browsers preload other sections through local GET requests. Tauri uses `page_templates`. Navigation swaps `main` and `nav` within one document. Each section mounts on first visit. Its own element map routes pending responses to the right section. Profile and Project share catalog requests for up to 60 seconds. **Refresh list** forces discovery. Connecting and disconnecting reload the window.

The web server accepts `GET` at `127.0.0.1:3000` or `3001`. Tauri uses `window.__TAURI__.core.invoke`. Pass `query` as URL parameters without a leading question mark using `URLSearchParams`. Dates are inclusive in `YYYY-MM-DD` format.

| Web route | Tauri command | Result |
|---|---|---|
| `/api/connect` | `connect({host, token, proxy, proxyAuth, storage})` | Optional session proxy URL. Verifies `/api/v4/user`. Web returns `{}`. Tauri changes source after success |
| `/api/projects` | `projects` | `demo` and `projects` with `id`, `name`, `group` |
| `/api/dashboard?project=1` | `dashboard({project})` | Optional numeric ID. Returns `projectId`, `project`, `mrs`, `issues`, `pipes`, `demo` |
| `/api/activity?from=2025-01-01&to=2025-01-31` | `activity({query})` | Optional `user`, `email`, `group` (path or `/` for personal projects), `project` (ID). Defaults to all projects. Returns `user`, `project` (scope), `projectCount`, `skipped`, `days`, `hasEmail`, `demo` |
| `/api/lines?project=1&from=2025-01-01&to=2025-01-31&page=1` | `lines({query})` | Stats by SHA as `{SHA: [added, deleted]}`. Specify `page` from 1 to 200 or `sha` with 40 or 64 hex digits |
| `/api/team-host` | `team_host` | GitLab URL with subpath or `null` in demo, used for roster selection in `localStorage` |
| `/api/team?from=2025-01-01&to=2025-12-31` | `team({query, roster})` | `members`, `projects`, `demo` and live `skipped`. Each project contains `days` by username and `unmatched` |

Profile `lines[date]` and team project `lines[username][date]` contain lines added, lines deleted and commits missing statistics, in that order. Dates without commits are omitted. The `days` format is unchanged.

Team and Profile send `lines=lazy`. Without it the API waits for line stats. Deferred live responses add `lineJobs` entries of `[project ID, page or null for MR or cached SHA, SHA, UTC date, username or null for Profile]`. Pages from a smaller fetched interval append its two date boundaries. A pending commit counts as missing stats. Demo totals are immediate.

[lines.js](../../ui/lines.js) combines jobs for one project and page, making up to four concurrent requests per report. Matching SHAs add counts and decrement missing stats. A new report cancels the queue and ignores late replies. The web server’s 120-second limit applies per request. Main requests include repository and MR history.

Run `node tests/lines.cjs`, `node tests/profile.cjs` and `node tests/roster.cjs` for concurrency, cancellation, partial data and export across transports.

Project `unmatchedAuthors` lists `{email, names, commits}` for addresses outside the team. The UI combines selected projects by email. Keep responses out of logs. To extend a roster file send `{"aliases":{"alex":["extra@example.org"]}}` in place of `members` via the same POST or `roster` argument. Only existing usernames without address conflicts are allowed.

Form rosters use POST to the same route with `application/json` up to 1 MiB in `team.json` format. Tauri receives the object as `roster`. GET or an empty argument uses the file. With no roster or file, live mode returns `{"demo":false,"needsTeam":true}`. Keep request bodies out of logs.

Only Tauri provides `connection_settings` (URLs and proxies without tokens, active first), `switch_connection({host})`, `disconnect({host, remembered})`, `forget_credentials({host})`, `save_settings({text})` for JSON and `save_csv({name, text})`. Browser `POST /api/disconnect` requires form headers and clears the cache for the given URL and token. On success the UI removes only this server from `gitpulse-connection` in `sessionStorage`. Browser export uses Blob. Form sessions send `X-GitLab-Host` and `X-GitLab-Token` together with optional `X-GitLab-Proxy` and `X-GitLab-Proxy-Auth` (`proxyAuth`, an ASCII-escaped JSON pair of username and password, only with an explicit proxy) on API requests. Each request creates its own source. Without headers startup configuration or demo applies. Incomplete pairs, a proxy alone and duplicate headers are rejected. Keep headers out of debug logs.

Web application errors return 400 or 502 with `error`. Rejected HTTP requests can return plain text such as 403. Handle rejected promises in Tauri. Check `skipped` even on 200.

## Checks from the root

The [report cache](operations.md#report-cache) uses SHA-256 of API URL and token for its namespace and project IDs for files. Only fields needed for recalculation are retained, including unmatched authors. Filters and roster apply afresh. Complete days including empty ones are reusable across ranges. MR identifiers, update time and SHA determine reuse. Partial MR lists are discarded from storage. Line stats are separate by SHA.

Team and Profile share `cached_scan` in [activity.rs](../../src/activity.rs). After repository history, it reads MR commits by project-local `iid` with pagination. Up to three projects and two MR histories per project run concurrently. `mrOnly` and `incompleteMrs` count credited MR-only commits and MRs with incomplete history across Profile or per Team project.

Run `node tests/navigation.cjs` to check repeat visits, history and catalog loading in both modes. Switch sections during and after loading. Check filters, Team project links and browser Back.

The browser protects saved credentials with Web Crypto (AES-GCM and PBKDF2-SHA-256 with 600,000 iterations). The GitLab and proxy URLs are authenticated additional data. The separate password stays in the form and is never sent over HTTP.

Only Tauri uses the [system password manager](../../desktop/src/vault.rs). The optional `storage` argument to `connect` accepts `save`, `reuse` or `forget`. Omit it for memory-only use. Test with dummy credentials using `cargo test --locked --manifest-path desktop/Cargo.toml system_vault_round_trip -- --ignored`.

Run `node tests/connection.cjs` for simulated proxy and direct connections across transports without GitLab. Open a new tab or restart Tauri. Verify restored URL and proxy and an empty token field. Check roster restoration for the same server and a separate list for another.

```sh
cargo fmt --all -- --check
cargo fmt --manifest-path desktop/Cargo.toml -- --check
cargo test --locked
cargo test --locked --manifest-path desktop/Cargo.toml
cargo clippy --locked --all-targets -- -D warnings
cargo clippy --locked --manifest-path desktop/Cargo.toml --all-targets -- -D warnings
```

With cached dependencies add `--offline` after `test` or `clippy`. Root tests exclude the separate Tauri package. Rebuild and restart after embedded asset changes.

Run `node tests/project-layout.cjs` using Node built-ins and a simulated DOM. In both versions test six-dot dragging, Esc cancellation, arrow key reordering and restoration after restart.

## Manual checks

1. Without GitLab variables run `cargo run --locked` and open the printed URL in a new tab. Repeat with `cargo run --locked --manifest-path desktop/Cargo.toml` for Tauri.
2. Check the [2025 example](home.md#demo-check), groups, monitoring and [export](export.md). Test one date and a leap year in Profile. Change project and save the layout.
3. Hover over card edges, chart bars, calendar cells and the settings button. Highlights should leave elements and labels stationary. Check theme, language and keyboard navigation. Verify that all sections offer the connection form and reject HTTP.
4. With a test GitLab, check connection, invalid token rejection without losing the previous session, switching sections and disconnecting. Without `team.json`, check setup prompts, roster entry, both reports and reset. With a file check its priority after reset. Simulate offline using `node tests/roster.cjs`. Record live access as untested without a test server.

[Build packages](install.md#build) · [Release guide](release.md)

[Wiki](home.md) · [Русский](../development.md)
