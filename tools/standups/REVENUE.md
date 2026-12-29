# Shared standup revenue

General displays the selected day's month-to-date revenue snapshot. Compliance,
acquisition commissions and nextcard subscriptions are separate revenue sources.
BOFA acquisition commissions include both per-acquisition revenue and the monthly
BOFA payment. Never add a subtotal to its underlying line items.

Amounts are integer cents; counts are whole numbers. Currency amounts of $1,000
or more display in thousands with at most one decimal (5k, 22.2k). Editable
fields retain all cents rather than rounding the stored amount. Inputs accept
either k notation or full dollar amounts, preserving exact cents through
formatting and draft restoration. Blank values remain unknown,
including Bilt revenue, and are excluded from totals. Monthly targets are shared
across snapshots for that month. New dates can begin with the latest earlier
snapshot in the same month; a new month starts blank.

The dashed month-end projection uses the change in variable revenue between
the month's first update and the latest update through the chosen date, divided
by elapsed calendar days. Compliance and BOFA monthly payments count once at
their latest recorded amounts. The projection cannot fall below those amounts.
It needs two distinct report dates and disappears at month end. It is display
only and never included in saved totals, daily changes or Slack exports.

The update form autosaves private recoverable drafts to Convex. Save update
publishes a versioned shared snapshot. Conflicting writes cannot silently replace
another snapshot or draft. A temporary browser recovery copy covers failed saves;
the shared backend remains the primary store. No private values belong in URLs.

Monthly opens on the standup date. Use the period arrows to visit the end of
an earlier month or return to today. The line shows recorded totals up to
the selected report. Selecting a point or daily change opens that date.

Annual reads the latest published report for each month of the selected
calendar year, including the current partial month. The total, average and
best month exclude missing reports, private drafts and forecasts. A saved
zero is a report. Each bar links to that month's last reported day. The
vertical marker shows its monthly target when one is available.

Direct links include

- `?view=general&date=2026-11-11`
- `?view=general&date=2026-11-11&revenue=annual`
- `?view=general&date=2026-11-11&revenue=edit`
- `?view=general&date=2026-11-11&revenue=history`
- `?view=Vivek&date=2026-11-11&tab=comments`

Authentication preserves these destinations. Browser Back/Forward and reload
restore the selected date, person, mobile tab, revenue form/history, Spotlight,
and saved comment threads. Each history row is a real dated link.

`node scripts/standups/deploy-revenue.cjs --functions-only` validates a query
change against the deployed schema. Add `--apply` to publish. Omit
`--functions-only` for an initial table installation. The script preserves unrelated deployed modules, tables,
and authentication and creates a private local backup before changing anything.
`import-revenue.cjs PRIVATE_FILE --apply` imports an authorized initial snapshot
through an internal function and refuses to overwrite an existing date. Keep
actual revenue data out of source control.
