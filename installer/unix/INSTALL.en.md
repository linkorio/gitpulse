# GitPulse · Install from source

The first build needs internet access, Rust stable with Cargo, Node.js 22 with npm and [Tauri system dependencies](https://v2.tauri.app/start/prerequisites/). The installer downloads Tauri CLI 2 via npx. No GitLab token is needed.

Install Xcode Command Line Tools on macOS or Tauri development dependencies including WebKitGTK 4.1 on Linux. Run as a regular user.

## From the repository on macOS or Linux

If you cloned the repository or extracted a GitHub ZIP, open a terminal at the project root containing `Cargo.toml` and `installer`. Run both commands. The filename starts with a lowercase i.

```sh
cd installer/unix
bash install.command
```

If already in `installer/unix`, run just the second command.

## From a platform archive

Extract your archive and open a terminal in the folder below. The archives include extra launch scripts.

| Archive | Directory | Command |
|---|---|---|
| `GitPulse-macOS-source.tar.gz` | `GitPulse-macOS` | `bash Install.command` |
| `GitPulse-Linux-source.tar.gz` | `GitPulse-Linux` | `bash install.sh` |

## macOS

The script builds and opens a [DMG](https://v2.tauri.app/distribute/dmg/) for your Mac’s architecture. Drag GitPulse to Applications. Publisher signing and Apple notarization are not configured.

## Linux

The script builds a [DEB](https://v2.tauri.app/distribute/debian/) for apt or [RPM](https://v2.tauri.app/distribute/rpm/) for dnf. Press Y and Enter to install or Enter alone to save the package.

The script prints the package path under `desktop/target/release/bundle/`. After installation, launch GitPulse and click **Connect to GitLab**.

[Русский](INSTALL.md)
