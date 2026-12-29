# Connect to GitLab and set up a team

GitPulse supports GitLab.com and self-managed GitLab over HTTPS, including subpaths. It reads data as the token owner and leaves repositories and issues unchanged.

## 1. Prepare access

Create a [GitLab access token](https://docs.gitlab.com/user/profile/personal_access_tokens/) with `read_api` scope and an expiration date. Check that the owner can see the team’s projects, commits and MRs.

Click **Connect to GitLab** in any section. Enter a trusted URL such as `https://gitlab.example.com` without `/api/v4`, paste the token and click **Connect**. GitPulse verifies it through `/api/v4/user` and reloads. Click **GitLab** to change the server or token. Failed verification preserves the old connection.

After a successful connection the URL and proxy settings are saved in `localStorage`. Check the prefilled URL before entering a token. Saved settings alone do not connect. Tauri, browser profiles, addresses and ports have separate storage. The `--desktop` window uses a browser profile.

Enable **Remember token and proxy credentials** in the desktop app to save verified credentials in Windows Credential Manager, macOS Keychain or Linux Secret Service. Leave this off on shared devices.

The same checkbox in the browser enables encrypted storage in `localStorage`. Choose a separate GitPulse password of at least 12 characters. You can save it in a password manager. Use the same browser profile, address and port next time. Forgotten passwords cannot be recovered. Enter the token and proxy credentials again to set a new password.

After restarting, select the saved server, leave the token and proxy credentials blank, enter only the GitPulse password in the web version and click **Connect**. Enter all credentials again when changing the token or proxy. **Forget URL and proxy**, confirmed disconnection or a successful reconnection with the option unchecked removes the saved entry. Forget each server before uninstalling.

By default the token stays in Tauri process memory or the tab’s `sessionStorage`. The browser sends it to the local app in API request headers. There is no server database. Browsers can restore sessions with tabs. On shared devices disconnect each server in every tab before leaving.

You can supply environment variables at startup. Form settings take precedence and ignore the project ID from the environment.

| Variable | Value |
|---|---|
| `GITLAB_URL` | Trusted HTTPS URL such as `https://gitlab.com`. GitPulse appends `/api/v4` |
| `GITLAB_TOKEN` | API read token |
| `GITLAB_PROJECT_ID` | Optional numeric default project ID for the overview |

If the default is missing or unavailable, the overview picks the first full project path alphabetically. Previous selections and direct links take precedence. [Profile](profile.md) starts with all projects and has separate filters.

### Multiple servers and teams

1. In **Settings → GitLab connection** choose **+ Connect another GitLab**. Enter a URL, token and optional proxy. Each URL including its subpath has one connection. Signing in again for the same URL replaces the token.
2. Select a connected server under **GitLab servers**. The window reloads and shows the active server in the header. Other servers stay connected. Enter the token again unless it was remembered.
3. In **Team**, open **Settings → Team members**. Name and save your first team. Reopen the form and choose **+ New team** for the next one. Switch teams in report filters. Edit the name and apply to rename a team. Existing single rosters appear as **Default**.
4. **Reset team** removes only the selected team. If none remain, the shared `team.json` file applies when present. Use form rosters to keep separate lists for each server.

### Proxy and SSH tunnel

Both versions support proxy setup without a terminal. Leave **Use proxy** unchecked if unnecessary. GitPulse does not read PAC files or browser extension settings.

1. Start your VPN and SSH tunnel as usual if required.
2. Open **Connect to GitLab**, enter the HTTPS URL and token, then select **Use proxy**.
3. Choose SOCKS5, HTTP or HTTPS. Enter the address without a scheme and the port separately. Local SOCKS5 defaults are `127.0.0.1` and `1080`. Keep **Resolve DNS through the proxy** enabled for internal domains. If authentication is required, enter both **Proxy username** and **Proxy password**. Otherwise leave both blank.
4. Click **Connect** to verify access through the proxy. The previous connection survives a failed check.

GitPulse supports Basic authentication for HTTP and HTTPS and username/password authentication for SOCKS5. HTTP and SOCKS5 do not encrypt the password. Use an HTTPS proxy or a secure tunnel to the proxy. Re-enter credentials unless remembered. Keep them out of the URL and `GITPULSE_PROXY`.

Reopen the form and re-enter your token to change settings. Clear **Use proxy** and reconnect to restore startup defaults. Connecting successfully without a form proxy removes the previously saved proxy.

#### Environment variable

Set `GITPULSE_PROXY` before launch if needed. The form proxy takes precedence. With the box cleared, startup settings including this variable apply. The `socks5h` scheme lets the proxy resolve the GitLab hostname inside the work network.

From the project root on macOS and Linux, run

```sh
GITPULSE_PROXY=socks5h://127.0.0.1:1080 cargo run --locked --manifest-path desktop/Cargo.toml
```

For an installed macOS app, quit GitPulse completely and run

```sh
GITPULSE_PROXY=socks5h://127.0.0.1:1080 /Applications/GitPulse.app/Contents/MacOS/gitpulse-desktop
```

On Windows open PowerShell in the folder containing the updated EXE.

```powershell
$env:GITPULSE_PROXY = 'socks5h://127.0.0.1:1080'
.\gitpulse-desktop.exe
```

For the web version, set the variable before `cargo run --locked` at the project root. The variable alone leaves demo mode enabled.

Other options are `socks5://` with local DNS, `http://` and `https://`. Provide only scheme, host and port without credentials. Start from a fresh terminal without `GITPULSE_PROXY` to restore normal settings.

## 2. Set up the team

**Year in review** and **Monitoring** require a roster. Profiles and project widgets work independently. Open **Team → Team members** or click **Set up team** if there is no list.

1. Enter a GitLab username and commit author email. Separate multiple addresses with commas.
2. Click **Add member** for each additional person. Click × to remove a row.
3. Click **Apply** to update both reports.

The form saves usernames and emails in `localStorage` for the current GitLab URL including its subpath. Accounts on the same server in one profile share a set of teams. On reconnect, even through environment variables, the form takes precedence over the file. Confirming disconnection clears all teams for this URL. Choose **Team members → Reset team** to restore the file. The form neither imports file addresses nor edits the file.

Use [Authors outside the team](team.md#authors-outside-the-team) to find additional addresses in a loaded report. For a file roster, additional addresses are stored separately and applied on each read. To replace the file roster with a local list, clear **Add to the team in team.json** and fill out the form.

### Optional reusable file

After the first desktop launch, open the [settings directory](install.md#team-settings). Copy `team.example.json` to `team.json`. If the file is absent, GitPulse checks the working directory. Fix a damaged file in place.

The web version uses the server working directory. If starting at the project root, run this once.

```powershell
if (-not (Test-Path .\team.json)) {
    Copy-Item .\team.example.json .\team.json
}
```

Save as UTF-8. Here is a two-member example.

```json
{
  "members": {
    "alex": ["alex@example.com", "123-alex@users.noreply.gitlab.com"],
    "nina": ["nina@example.com"]
  }
}
```

Use actual GitLab usernames and Git addresses, including private GitLab commit addresses. Each record requires at least one email. Addresses must be unique. Check the current repository with `git config user.email`. Older commits may use other addresses.

Without a form roster the app rereads the file on each report refresh. The old `projects` field is ignored. Never put a token in `team.json`. Git ignores the file. Keep it outside `ui`, which is bundled with the desktop app.

## 3. Alternative PowerShell launch

Stop the demo and open a separate PowerShell session at the project root without previous GitLab variables. Substitute your GitLab URL. Optionally set `$env:GITLAB_PROJECT_ID = '12345'` before launch.

```powershell
$secret = Read-Host 'GitLab token' -AsSecureString
try {
    $env:GITLAB_URL = 'https://gitlab.com'
    $env:GITLAB_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
    cargo run --locked --manifest-path desktop/Cargo.toml
} finally {
    Remove-Item Env:GITLAB_URL, Env:GITLAB_PROJECT_ID, Env:GITLAB_TOKEN -ErrorAction SilentlyContinue
    $secret.Dispose()
}
```

For the web version, replace the Cargo line with `cargo run --locked`. For an existing Windows build use the following command instead. If the executable is beside team.json, change the path to `.\gitpulse-desktop.exe`.

```powershell
Start-Process -FilePath .\desktop\target\release\gitpulse-desktop.exe -WorkingDirectory $PWD.Path -Wait
```

Open **Project → Refresh list**. Find a known repository and check its open MRs. For missing commits, compare `author_email` with the roster.

## 4. Return to demo data

Choose **GitLab → Disconnect**, check the URL and select **Disconnect and clear**. This clears the session token, saved URL and proxy for the connection, last project and all teams for this server and all cached reports for this URL and token. **Cancel** keeps your data. GitPulse returns to the previous connected server. Startup settings resume after the last disconnection. If using environment variables, close the app, clear them and restart.

```powershell
Remove-Item Env:GITLAB_URL, Env:GITLAB_PROJECT_ID, Env:GITLAB_TOKEN -ErrorAction SilentlyContinue
cargo run --locked --manifest-path desktop/Cargo.toml
```

## Transfer settings

1. Choose **GitLab → Export settings** before disconnecting or in the confirmation dialog. Save a separate JSON file for each server. It includes the URL, form proxy and all teams with usernames and emails entered in the form. It excludes the token, reports and contents of `team.json`. File-based teams export only extra aliases.
2. Check that the file was saved, then confirm disconnection. Closing the app or connecting directly to another server skips cleanup.
3. For a new server, choose **Import settings**. Open your JSON, verify the URL and proxy, enter a token and choose **Connect**. All teams for this server are replaced only after successful verification. An empty roster restores the use of `team.json` if available.

## Data handling

Hidden input keeps the token out of command text. It is present in the process environment while running. GitPulse sends it to the specified server in the [PRIVATE-TOKEN header](https://docs.gitlab.com/api/rest/authentication/). Redirects are disabled. The app does not load .env automatically.

When using an environment token in web mode, any local process with port access can read results without signing in. Consider this on shared machines. Keep the port private and avoid exposing it via proxies or tunnels. Check permissions before sharing CSV files, screenshots or logs.

[Wiki](home.md) · [Русский](../gitlab.md)
