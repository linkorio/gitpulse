# Start and build

[Installation on Windows, macOS and Linux](install.md) · [Build installers](install.md#build)

## If you have an EXE

Open `gitpulse-desktop.exe`. Without GitLab environment variables, the toolbar shows **Demo · Connect to GitLab**. The app displays six members and four projects without contacting GitLab.

Enter the URL and token in the [connection form](gitlab.md). Open **Team → Team members** to add people or put `team.json` in the [settings directory](install.md#team-settings).

## From source

Install [Rust stable and Cargo](https://rustup.rs/). On Windows with MSVC, install Visual Studio Build Tools with C++ and Windows SDK. The native window requires WebView2. See [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for other platforms. The build has been tested on Windows. The first dependency download needs access to crates.io.

In PowerShell at the repository root, check the tools and start the app.

```powershell
rustc --version
cargo --version
cargo run --locked --manifest-path desktop/Cargo.toml
```

This starts Tauri. The embedded UI calls Rust directly. No separate browser or web server is required.

## Web version

```powershell
cargo run --locked
```

Open the address printed in the terminal on [port 3000](http://127.0.0.1:3000/) or [3001](http://127.0.0.1:3001/) if the first is busy. Use `--desktop` to open a separate window in a supported browser.

```powershell
cargo run --locked -- --desktop
```

Closing the browser leaves the HTTP process running. Press **Ctrl+C** in the terminal to stop it. If dependencies are available locally, add `--offline` after `cargo run`.

## Build the Windows app

Close any running copy before Cargo replaces the EXE.

```powershell
cargo build --release --locked --manifest-path desktop/Cargo.toml
.\desktop\target\release\gitpulse-desktop.exe
```

Omit `--release` for a debug build in `desktop\target\debug\`. This produces no installer. At the repository root, `cargo build --release --locked` builds the separate web executable `target\release\gitpulse.exe`.

## Appearance and settings

Use the sliders icon in the header to open **Settings**. Select **English** under **Язык / Language** and choose **Применить**. Changing language reloads the page. The default theme is dark. GitPulse respects reduced motion and transparency where supported. Language, theme, project selection and layouts are stored locally. Tauri, different browsers, ports, localhost and 127.0.0.1 use separate storage. Clearing site data resets preferences.

[Wiki](home.md) · [Русский](../start.md)
