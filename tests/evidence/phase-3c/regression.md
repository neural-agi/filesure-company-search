# Phase 3C pagination test regression

The native browser run failed in `verify_copy_cin` because the test expected a `Show 2 more companies` button after searching `Manthan Logistics Private Limited` with State `Telangana` and Status `Active` selected.

The original snapshot contains 24 records for the combined filters. The active name query narrows that set to 2 matching companies. Both are rendered in the first 12-record page, leaving 0 results and correctly hiding the pagination button. Clipboard interactions do not change query, filters, match list, or pagination state.

The test now asserts that no pagination button is present in that zero-remaining state. It then clears only the search query and checks filtered browsing: 12 of 24 records render, the button is named `Show 12 more companies`, and activating it renders the remaining 12 and hides the button. Ranking expectations are unchanged.

Validation completed in the native PowerShell Chromium 148.0.7778.96 run. The full browser suite exited successfully and verified the zero-remaining state, 24-record filter pagination, simulated successful and rejected clipboard writes, distinct feedback timers across records, exact CIN strings, keyboard activation/focus, normal and mobile rendering, and native 200% zoom. Fresh screenshots were captured and visually inspected in this directory.
