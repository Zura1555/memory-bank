# Replace the evidence inspector with Base UI Dialog

Labels: enhancement, needs-triage
Type: task
Mode: implementation
Status: needs-triage
Assignee: unassigned
Parent: ../map.md
Blocked by: none
GitHub: pending

## Context

The React 19/Vite app currently implements `EvidenceDialog` with the native `<dialog>` element in `web/main.tsx`. The user chose Base UI for customizable interactive components. The existing visual tokens and CSS are in `web/styles.css`; do not add Astryx, Tailwind, or a second visual theme as part of this change.

## Change

Add `@base-ui/react` and migrate the evidence inspector to Base UI's Dialog components. Keep the existing request/response validation, cancellation, loading/error states, passage details, and exact-original download behavior. Style it with the app's existing CSS tokens and responsive styles.

## Acceptance

- Activating any evidence link opens the corresponding exact passage; switching/closing evidence cannot show stale content.
- Escape and the close button dismiss the dialog; focus is managed accessibly and returns to the invoking control.
- The dialog has an accessible name, modal semantics, and visible keyboard focus.
- Loading, retrieval failure, verified passage, and original-download states remain intact.
- Existing native text inputs, checkboxes, and buttons are not migrated without a demonstrated need.
- Smoke the real browser surface with keyboard and pointer, including a passage-fetch failure and a narrow viewport.


