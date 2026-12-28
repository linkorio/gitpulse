# Profile and activity calendar

Open **Profile**. By default it covers all projects in the token owner’s catalog. Leave the username blank for the token owner or `alex` in the demo.

![Alex’s 2025 calendar and December 31 details](../images/profile.png)

## Select projects, period and author

Keep **All groups → All projects** for a combined report. Choose a group including its subgroups or one repository to narrow the results. Changing the group selects all projects in it. Enter another username to view their activity. Profile filters are independent of **Project**, **Team** and `GITLAB_PROJECT_ID`.

1. Choose the last 365, 90 or 30 days, year to date, last year or custom dates. The range can span 1 to 366 days inclusive.
2. Expand **Commit author email** if needed. Enter up to ten comma-separated addresses to replace profile addresses. Changing the username clears this field.
3. Click **Show**. If commits show a dash, [check email availability](troubleshooting.md).

The report scope appears beside the heading. Combined reports show how many projects were processed successfully. A partial report lists excluded projects above the cards. If loading takes too long, shorten the period or choose a group and click **Show** again.

Select a day while line statistics load. The selection persists when loading finishes.

Below the cards, check total lines added and deleted for the period. Select a calendar date or see the monthly table. See [partial data](metrics.md#line-changes).

## Read the calendar

Each column covers Monday through Sunday. Color represents actions per day in five levels of 0, 1–2, 3–5, 6–9 and 10 or more.

Select a day for four counters below the calendar. In the screenshot alex has two commits and one merge on December 31. The year totals 887 + 95 + 58 + 12 = 1,052 actions across 182 active days.

The top-right calendar filter changes cell colors and the total above the grid. Cards, date details and monthly tables retain all four metrics. Partial months include only selected dates.

## Differences from GitLab

GitPulse covers selected repositories and four actions. GitLab’s overall calendar may include other projects and events. Demo team and profile datasets are independent. See [metrics](metrics.md) for action definitions and author matching.

[Wiki](home.md) · [Русский](../profile.md)
