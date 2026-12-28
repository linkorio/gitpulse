# Team monitoring

Open **Team → Monitoring**. Choose 7, 30 or 90 days and set the end date. For a weekly meeting, end yesterday to avoid comparing an incomplete day.

![Seven days for two orbit/clients projects in light mode](../images/monitoring.png)

## Read changes

The screenshot compares December 20–26 with December 13–19 for two `orbit/clients` projects. Both intervals include seven days.

| Metric | Previous | Current | Change |
|---|---:|---:|---:|
| Commits | 62 | 40 | −22 (−35%) |
| MRs opened | 9 | 4 | −5 (−56%) |
| MRs merged | 5 | 3 | −2 (−40%) |
| Closed without merging | 0 | 1 | +1 |

A zero baseline has no percentage. The chart shows daily values in the current interval. In the member table **Previous** and **Change** refer to commits. Other metrics cover the current period.

## Choose a date

![End date picker with Today button](../images/dates.png)

Type a date or click the calendar icon. Press **Alt+↓** or **F4** to open it. Arrow keys move between days. **Page Up** and **Page Down** change month. **Enter** selects a day and **Esc** closes the dialog. Future dates are disabled.

## Refresh options

Choose manual, 15 minutes or hourly. The timer runs while Team monitoring is open and restarts when you return. If the end date is today, refreshing after midnight shifts the interval. Historical end dates stay fixed.

Switching between annual and monitoring modes reuses the same period’s report for up to a minute. **Refresh** requests an update immediately. Changing the roster clears both in-memory reports.

Collection stops when you close GitPulse. Browsers may slow timers in background tabs. Before a meeting click **Refresh** and check the time in the header. Save a [CSV](export.md) for a dated snapshot.

[Wiki](home.md) · [Русский](../monitoring.md)
