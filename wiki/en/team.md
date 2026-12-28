# Year in review

Open **Team → Year in review** to find the busiest months, each member’s main repositories and how many MRs people opened, merged or closed.

![2025 report with all groups and four projects](../images/annual.png)

## Prepare the report

1. Choose a completed calendar year. For the current year, the last date is today in UTC.
2. Select a group and project. Leave both filters on All for the entire team.
3. Above the chart, select commits, opened MRs, merges or closures. **Peak** and the highlight identify the busiest month. Other cards and tables keep their metrics.
4. Scroll to **Team members** and **Commits by project**. Check warnings and commits outside the team before [exporting CSV](export.md).

You can change groups and projects while counts show ellipses. When line stats finish loading, the table reflects your current filters.

**Lines added** and **Lines deleted** cover selected projects. Monitoring shows these totals for the current period. See [line calculations](metrics.md#line-changes).

## Authors outside the team

1. Select the year, group and project. Monitoring includes both periods. Partial reports include only available commits.
2. Click **Review authors outside the team** below the report or expand **Authors outside the team** in **Team members**. The button appears when addresses are available to match.
3. Search by name or email. Each address shows every name found and its total commits across selected projects, sorted by highest count first. Verify ownership carefully for shared addresses or multiple names.
4. Choose the username beside an address. The email appears in the member’s row. To correct it, remove it from the row and choose someone else. Closing without applying discards edits.
5. Click **Apply**. GitPulse saves mappings for all projects and periods on this server and reloads the report. Candidate names and emails stay out of the CSV.

For a file roster keep **Add to the team in team.json** enabled. The form shows usernames from the file and only additional addresses. **Reset team** removes local additions. If the file changes and creates conflicts, correct or reset additions. See [team setup](gitlab.md#2-set-up-the-team).

## Filter by group

The [GitLab Projects API](https://docs.gitlab.com/api/projects/) returns projects the token owner belongs to, including archived projects. The owning namespace determines the group. Sharing a project with another group creates no duplicate.

| Demo filter | Included |
|---|---|
| All groups | All four repositories with full paths |
| orbit | platform-api and both projects under clients |
| orbit / clients | web-client and mobile |
| operations | infra |

Selecting a group shows short names. IDs distinguish duplicates. Live catalogs put personal repositories under **Personal projects**. Changing group clears the individual project selection. Filters apply after history loads, changing calculations and CSV while leaving the initial request size unchanged.

Click **Project** in the header to pass the selected group and repository to the [project overview](project.md).

## Read the tables

![Members and commit matrix for four projects](../images/matrix.png)

Check **alex** in the 2025 demo.

- **Top project** is orbit/platform-api with 534 commits, more than any other repository.
- **Total** is 534 + 159 + 158 + 165 = 1,016.
- **Peak month** shows both September and October because each has 95 commits.
- **Active days** counts 220 dates with at least one tracked action. Multiple projects on one date count as one day.

Stronger color indicates a larger share of **that member’s** commits. Hover over a nonzero cell to see the percentage. Inactive members remain visible with zero counts.

## Before discussing results

Check the roster, vacation dates, squash policy changes and forks. Reviews without merges and assistance to colleagues are absent from these counters. Discuss task complexity, deadlines and quality as well. See [metrics](metrics.md).

[Wiki](home.md) · [Русский](../team.md)
