# Use Base UI Select for retained-version selection

Labels: enhancement, needs-triage
Type: task
Mode: implementation
Status: needs-triage
Assignee: unassigned
Parent: ../map.md
Blocked by: 10
GitHub: pending

## Context

`WorkCard` in `web/main.tsx` uses a native `<select>` to choose a retained version. After the Base UI dependency and styling approach land in [the evidence-dialog ticket](10-base-ui-evidence-dialog.md), use Base UI Select for this custom-styled picker while preserving the app's existing CSS tokens.

## Change

Replace only the retained-version picker with Base UI Select. Keep its value controlled by the existing work draft and preserve the current behavior that changing versions clears selected passage IDs. Do not migrate checkboxes, textareas, or other native controls in this ticket.

## Acceptance

- The selected retained version stays in sync with the work draft.
- Changing versions clears passage selections, and the user can select passages from the newly selected version.
- The picker is operable by keyboard and pointer, exposes its label and selected value to assistive technology, and has visible focus styling.
- The closed and open picker match the current app visual language using the shared CSS tokens; no new theme, Tailwind setup, or redundant form framework is added.
- Smoke the actual selected-work flow, including keyboard navigation and switching between versions.


