# Project overview and widgets

Open **Project** and choose a group and repository. **Refresh list** updates the catalog. **Refresh** in the header updates card data. Available projects depend on [token owner access](gitlab.md).

Returning from another section restores loaded cards. A different project selected in Team opens through its link. Auto-refresh pauses while this view is hidden and restarts on return.

![web-client in the previous tabbed interface](../images/project.png)

The screenshot shows an earlier version. All widgets now share one page. Of 28 runs, 21 succeeded and 7 failed, so **CI success rate** shows 75%.

## Read widgets

| Widget | Contents |
|---|---|
| Open MRs | Up to 100 open MRs including drafts |
| Open issues | Up to 100 open issues |
| CI success rate | Rounded success / (success + failed) × 100%. A dash means the denominator is zero |
| CI failures | Sampled runs with failed status |
| Pipeline history | Up to 30 runs by ID, newest on the right. Hover for details |
| Merge requests | Up to six most recently updated, with author and Draft label |
| Issues | Up to six most recently updated, with author |
| Pipelines | Up to six latest by ID, with branch or tag and status |

Live list entries link to GitLab. A count of 100+ means at least 100. Widgets show the latest sample. Success rate covers sampled runs across all branches, without a specific time window.

## Customize the overview

1. Click **Customize** and select at least one widget.
2. Choose manual refresh, 30 seconds, 1 minute or 5 minutes. Use the arrows on the right to reorder widgets.
3. Click **Save**. Closing with × or Esc discards dialog changes.

To swap cards, drag the six-dot handle at the top right of a card. The card follows the pointer, leaving a dashed outline. Drop it over another highlighted card. Drop outside or press Esc to cancel.

Use Tab to focus the handle. Press ← or ↑ to move back one position and → or ↓ to move forward. The new order is saved immediately.

All repositories share one layout. Upgrades import widgets, order and interval from the last active dashboard. GitPulse remembers the last successfully loaded project separately for demo and GitLab. Links from team reports take precedence.

Settings are local. Browser, Tauri and different ports can have different layouts. See [startup](start.md).

[Wiki](home.md) · [Русский](../project.md)
