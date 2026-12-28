# Export a CSV report

1. In **Team** choose Year in review or Monitoring, period, group and project. Wait for loading to finish.
2. Check warnings about missing projects and incomplete MR history, plus commits outside the team. Click **CSV**.
3. Read the status and open `gitpulse-YYYY-MM-DD-YYYY-MM-DD.csv`. The filename uses current period boundaries. Filters and previous dates are inside the file.

| Mode | File location |
|---|---|
| Windows, Tauri | Folder selected in the save dialog. Check the name before confirming replacement |
| macOS and Linux, Tauri | System Downloads folder. If the filename exists, move or rename the old export and retry |
| Browser | Browser downloads. Sending a file to the browser does not guarantee a completed disk write |

The CSV includes data mode, period, filters, member table, commit matrix, trends for all four metrics and a completeness note. Monitoring adds the previous period. Partial results list excluded projects. The chart metric never limits the export.

**CSV** is disabled while line stats load. After all requests finish you can save a partial report.

The member table includes [lines added and deleted](metrics.md#line-changes) for the current period. If stats are incomplete, an extra column counts affected commits per person.

The CSV counts MRs with incomplete commit history. The final row of a GitLab report counts team commits found only through MRs.

## If Excel shows a single column

Import from text or CSV using UTF-8 and a semicolon delimiter. The file includes a BOM and double-quoted values. Values starting with `+`, `-`, `=` or `@` receive a leading apostrophe. Check the change column type on reimport.

Review usernames, private project names and error messages before sharing. Uninstalling leaves exports in place.

[Metrics](metrics.md) · [Troubleshooting](troubleshooting.md)

[Wiki](home.md) · [Русский](../export.md)
