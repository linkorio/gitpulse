# Working on GitPulse

These instructions cover the source tree. Maintain Russian and English UI text, errors and documentation. Before editing, read the [README](README.en.md) and [architecture guide](wiki/en/development.md). Inspect the working tree and preserve other changes.

## Where to make changes

- The root Cargo package contains the library and local HTTP server. `desktop/` is a separate Tauri package with its own `Cargo.lock`. Run commands from the root. Update the relevant lockfiles when dependencies change.
- Shared calculations and GitLab access live in `src/`. For new methods check both transports in `src/main.rs` and `desktop/src/main.rs`, command registration and calls from `ui/`. Register new static files with the correct MIME type.
- `ui/` contains plain HTML, CSS and JavaScript without a Node build step. Rebuild after changes. Leave `target/`, `desktop/target/` and `desktop/gen/` untouched.
- Preserve offline demo mode and environment variables. Keep the four counters in sync across aggregation, charts, exports and tests. See [metrics](wiki/en/metrics.md).

## Data and access

Use demo data and fictional addresses. Keep real tokens, `team.json`, caches, exports and request logs out of source, screenshots and packages. All of `ui/` is embedded. Never put tokens in URLs, logs, errors or persistent storage. Preserve session boundaries, HTTPS checks, blocked redirects and loopback binding. Escape GitLab data before inserting it into HTML.

## Checks

```sh
cargo fmt --all -- --check
cargo fmt --manifest-path desktop/Cargo.toml -- --check
cargo test --locked
cargo test --locked --manifest-path desktop/Cargo.toml
```

Add regression tests near changed logic. After UI changes check affected scenarios in both versions using the [manual checklist](wiki/en/development.md#manual-checks). For packaging changes run [release checks](wiki/en/release.md) on available platforms. Never close a user’s running app to replace the EXE.

Update README and Wiki alongside behavior. Verify relative links and commands. Report checks, errors and untested platforms. Publish releases and tags only when requested.

Write commit subjects and bodies in English.

[Русский](AGENTS.md)
