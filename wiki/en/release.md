# Verify and release a version

## Preparation

1. Align versions in [desktop/tauri.conf.json](../../desktop/tauri.conf.json) and [desktop/Cargo.toml](../../desktop/Cargo.toml). For a library version change update the [root manifest](../../Cargo.toml). Check both `Cargo.lock` files. Tag names do not override configured versions.
2. Run [tests and manual checks](development.md). Verify that `ui/` and `team.example.json` contain only public assets and fictional data. Inspect the packaged file list.
3. Document user-visible changes, settings compatibility and rollback. Keep the previous verified packages.

## Build and acceptance

Run the [GitHub Actions workflow](../../.github/workflows/installers.yml) manually or push a `v*` tag to GitHub. See [local build commands](install.md#build). There is no separate GitLab CI pipeline.

| Artifact | Checks before distribution |
|---|---|
| Windows x64 Inno Setup | Check both languages, license acceptance, Cancel, Back, folder selection, optional shortcut, documentation link, launch checkbox, CSV and uninstall. Set `ISCC` to the compiler path and run [test.ps1](../../installer/windows/test.ps1) after the release build for an isolated silent installation test. |
| macOS DMG | Both Intel and arm64 in the universal build, image opening, copying and launching on both architectures |
| Linux x64 DEB and RPM | Dependency resolution, menu launch, CSV saving and removal on each distribution |

For every package, test clean installation and upgrade from the previous release. Check preservation of `team.json`, demo mode, connection, export and disconnection. Test rollback separately using [maintenance instructions](operations.md#maintenance).

## Status and publication

Windows tests and a standalone EXE build have been checked for this project. The full install, upgrade and removal cycle still needs testing on target systems. A CI job alone does not establish that a package shipped.

The workflow saves artifacts without publishing. Publisher signing and Apple notarization are unconfigured. Check signatures and platform requirements before public release. Record the version, source revision, test results and checksums of final files. Use `Get-FileHash -Algorithm SHA256` in PowerShell, `shasum -a 256` on macOS or `sha256sum` on Linux.

## Update the Windows download

[Build the installer locally](install.md) and test it. Copy `desktop/target/GitPulse-Setup-x64.exe` to `downloads/GitPulse-Windows-x64-setup.exe`. Update the version and SHA-256 on both download pages in the same commit. The direct link follows `main`.

## Optional publication through GitHub Releases

The [download page](download.md) works in the repository using GitHub Releases. No GitHub Pages site or binaries in Git are required.

1. In [GitPulse installers](https://github.com/linkorio/gitpulse/actions/workflows/installers.yml), select **Run workflow** for the desired revision or open a release tag run. Wait for completion.
2. Download and extract **Artifacts**. Test packages using the table above. Rename files exactly, preserving case.

   | Actions archive | File inside | Release filename |
   |---|---|---|
   | GitPulse-Windows-x64 | `GitPulse-Setup-x64.exe` | `GitPulse-Windows-x64-setup.exe` |
   | GitPulse-macOS-universal | `*.dmg` | `GitPulse-macOS-universal.dmg` |
   | GitPulse-Linux-x64 | `*.deb` | `GitPulse-Linux-amd64.deb` |
   | GitPulse-Linux-x64 | `*.rpm` | `GitPulse-Linux-x86_64.rpm` |

3. In [Releases](https://github.com/linkorio/gitpulse/releases) choose **Edit** or **Draft a new release**. Verify that the tag points to the exact build commit.
4. Attach the actual installers and checksums. Keep a draft until checks finish. For a stable release choose **Set as the latest release** and **Publish release**. Use **Update release** for an existing release.
5. For a public repository test each download while signed out. Verify filenames and SHA-256 values.

[Direct GitHub links](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases) use `releases/latest/download/filename`. Attach packages with the same names to each stable release. Missing assets return 404 without falling back to earlier versions. Remove unavailable links or point to a specific verified version when publishing a partial set.

[Development](development.md)

[Wiki](home.md) · [Русский](../release.md)
