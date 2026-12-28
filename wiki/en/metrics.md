# How metrics work

All dates use UTC. Both endpoints count, with a maximum of 366 days starting in 1970 or later. The current team year runs through today. A daily `days` entry contains four numbers in the following order. A missing day in a successfully loaded series means zero activity.

| Index | Action | Source and timestamp |
|---|---|---|
| 0 | Commit | `author_email` and `committed_date` from repository or MR history |
| 1 | MR opened | `author` and `created_at` |
| 2 | MR merged | `merge_user`, falling back to `merged_by`, and `merged_at` |
| 3 | Closed without merging | `closed_by` and `closed_at` when the MR is currently closed and `merged_at` is absent |

Opening and merging the same MR can fall in different periods and belong to different people. GitPulse does not reconstruct every close and reopen. Approvals, discussions and issue events are excluded.

## Commit history

1. GitPulse reads [repository history across all branches](https://docs.gitlab.com/api/commits/) with `all=true`, reusing [cached UTC days](operations.md#report-cache).
2. For MRs in any state created by the end of the range and updated since its start, GitPulse reads [MR commits](https://docs.gitlab.com/api/merge_requests/#retrieve-merge-request-commits). Original commits may remain visible after squashing or branch deletion if GitLab returns them. MRs opened after the range are excluded from this extra lookup.
3. Within a project a SHA counts once even across both APIs or several MRs. Original, squash and merge commits can have distinct SHAs. Each counts by its own author and date. The merge action itself adds no commit.

The profile shows commits found only through MRs beside the dates. Team reports show this number below the tables for the roster and selected projects. Monitoring includes both periods. These commits already count toward totals.

If MR history fails partway, loaded data stays in the report. A warning counts incomplete MRs. Even successful requests cannot recover deleted commits absent from both APIs. Counts can differ from GitLab Contributions, which also includes comments, approvals and other events.

## Line changes

GitPulse sums `stats.additions` and `stats.deletions` from the [commit API](https://docs.gitlab.com/api/commits/) by author and date for each counted commit. The UI loads history first and reuses known stats by SHA. Background requests use `with_stats=true` for pages containing relevant commits. MR-only commits and cached commits missing stats use individual SHA requests. Monitoring does not separately fetch stats for the previous period.

A counter shows completed requests. If history changes and a commit moves to another page, or a request fails, its line count remains unknown. Refresh to retry.

Totals measure volume. Adding and later deleting a line increments both columns. Changes can count again in a squash commit with a different SHA. Lines do not increase calendar activity totals.

When stats are partial, totals include known values. Profile marks them with an asterisk. The member table and CSV add **Commits without line stats**. A dash means unavailable. An author with a known email and no commits has two zeros.

## Author matching

**Team** matches MRs by usernames from the form or `team.json` and commits by case-insensitive email. Unmatched commits count separately in `unmatched`. For [manual matching](team.md#authors-outside-the-team), GitPulse groups them by case-insensitive author email. Commits without addresses count but cannot be matched in the list. Duplicate IDs are discarded within each project and record type. The same commit in different repositories may count multiple times.

**Profile** matches MRs by numeric user ID. Manual addresses replace `commit_email`, `public_email` and `email`. With no addresses the commit metric is unavailable. Profile ignores the team roster. The four counts are summed daily across selected projects. Identical commits count in each repository. Activity in several projects on one date counts as one active day.

## Aggregation and completeness

- An active day is a unique date with at least one action in the selection. Top project and peak month use commit counts. Ties display every leader. Zero shows a dash.
- Monitoring loads 2 × N days for an N-day interval. Change equals current minus previous. Percentages round to whole numbers and require a nonzero baseline. Outside-team counts span both periods.
- Team group and project filters apply to loaded data. Check `skipped` before comparing. If all projects fail, the server returns an error.
- CI, open issues and open MRs use a separate limited sample. See [widget formulas and limits](project.md).

[Year in review](team.md) · [Monitoring](monitoring.md) · [Profile](profile.md)

[Wiki](home.md) · [Русский](../metrics.md)
