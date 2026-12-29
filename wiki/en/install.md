# Install GitPulse

[Download the installer](download.md) for your system. Extract ZIP files from GitHub Actions before use.

If no macOS or Linux package is available, install the [source build prerequisites](../../installer/unix/INSTALL.en.md) and run `bash installer/unix/install.command` at the repository root.

To create source archives, run `bash installer/unix/package.sh` at the root. Extract the two archives from `target/`. Run `bash Install.command` in `GitPulse-macOS` or `bash install.sh` in `GitPulse-Linux`.

| Platform | Package | Installation |
|---|---|---|
| Windows x64 | `.exe` | Choose a language and follow the wizard for the current user. |
| macOS Intel and Apple Silicon | `.dmg` | Drag GitPulse to Applications and eject the image. |
| Ubuntu and Debian x64 | `.deb` | Run `sudo apt install ./filename.deb` in the download directory with the actual filename. |
| Fedora x64 | `.rpm` | Run `sudo dnf install ./filename.rpm` with the actual filename. |

Packages lack publisher certificates and Apple notarization. The system may warn about an unknown publisher or block launch. For public distribution, configure signing for [Windows](https://v2.tauri.app/distribute/sign/windows/) and [macOS](https://v2.tauri.app/distribute/sign/macos/).

### Windows setup wizard

Installers built from current sources place the [Apache License 2.0](../../LICENSE) and [attribution notice](../../NOTICE) in the application folder as `GitPulse-LICENSE.txt` and `GitPulse-NOTICE.txt`. For older builds, check the license in the installer.

GitPulse needs WebView2 Runtime. Close GitPulse before updating. If migrating from the previous NSIS package, remove it first using Windows Installed apps.

1. Choose Russian or English and click **Next**. Read the bundled license. Accept it to continue or choose **Cancel** to exit.
2. Select a writable folder. The default is `%LOCALAPPDATA%\Programs\GitPulse`. The wizard creates a Start menu entry. The desktop shortcut is optional.
3. Review the choices, use **Back** to edit them and click **Install**.
4. The final screen thanks you and offers to launch GitPulse. Clear **Launch GitPulse** to finish without starting the app. **Documentation on GitHub** opens the guide in your browser.

Rerun the wizard for updates. Uninstall from Windows Installed apps. User settings and cached data remain on disk.

## Team settings

Open [Team → Team members](gitlab.md#2-set-up-the-team). The roster is stored locally per GitLab URL. To use a file, copy `team.example.json` created at first launch to `team.json` in the same folder and enter usernames and emails.

| System | Settings directory |
|---|---|
| Windows | `%APPDATA%\dev.gitpulse.desktop` |
| macOS | `$HOME/Library/Application Support/dev.gitpulse.desktop` |
| Linux | `$XDG_CONFIG_HOME/dev.gitpulse.desktop`, usually `$HOME/.config/dev.gitpulse.desktop` |

[Connect to GitLab](gitlab.md) from the header. Installers include only the sample roster, without a token or server URL.

## Build

In GitHub Actions choose **GitPulse installers → Run workflow**. Pushing a tag like `v0.1.0` also starts a build. Find packages under **Artifacts**. This workflow does not publish releases.

**Windows x64** requires Rust stable, [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) and [Inno Setup 7](https://jrsoftware.org/isdl.php). For a portable compiler set `ISCC` to the full `ISCC.exe` path. Close any running EXE and run from the project root.

```powershell
cargo build --release --locked --manifest-path desktop/Cargo.toml
.\installer\windows\build.cmd
```

Find the setup wizard at `desktop\target\GitPulse-Setup-x64.exe`. For an offline build with cached dependencies add `--offline` after `cargo build`.

For macOS and Linux install [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/), Rust stable and Node.js with npm. Run from `desktop`.

**macOS**

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npx --yes "@tauri-apps/cli@2" build --target universal-apple-darwin --bundles dmg -- --locked
```

**Linux**

```sh
npx --yes "@tauri-apps/cli@2" build --bundles deb,rpm -- --locked
```

Packages appear in `desktop/target/release/bundle/` or `desktop/target/universal-apple-darwin/release/bundle/` for universal macOS builds.

[Updates and removal](operations.md) · [Release checks](release.md)

[Wiki](home.md) · [Русский](../install.md)
