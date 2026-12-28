# Phase 3B live-region locator regression

The owner reported a native PowerShell browser run that exited with status 1 in `verify_keyboard`. Functional checks before that function passed. The assertion `page.get_by_role("status")` matched both `#query-feedback` and `#search-announcement`, which caused a Playwright strict-locator failure. The results region contained the expected selected-CIN announcement.

`#query-feedback` announces submitted input validation beside the search field. `#search-announcement` announces completed results, filter exclusions, loading, CIN suggestions, confirmation, and additional batches. Both remain polite, atomic status regions. Valid searches clear inline feedback, and invalid submissions clear the result announcement before updating the feedback region. Editing clears obsolete validation and its input association.

The keyboard assertion now targets `#search-announcement`. The audit found one additional role-based assertion in the final-batch check. It now asserts the exact text `42 companies.` in that same region. Both checks also assert that inline feedback is empty. The browser suite additionally records region-specific mutation events during correction, a subsequent invalid submission, CIN suggestion, and explicit confirmation, and checks that validation attributes are cleared.

Phase 3B remains open until the complete browser suite, including native 200% zoom, passes. The initial browser failure is retained here as owner-reported evidence. Subsequent executed results are reported separately.

## Validation after the fix

`node --test` completed with 21 passes and zero failures. The audit found no remaining generic status-role assertions in `tests/browser_smoke.py`.

A separate Chromium scenario executed the application at 390px and 1440px. The actual mutation traces are saved as `live-region-regression-390.json` and `live-region-regression-1440.json`. Each invalid submission, corrected query, subsequent invalid submission, CIN suggestion, and explicit confirmation produced exactly one event in its intended live region. Editing produced zero nonempty live-region events. The scenarios also checked that the other live region was empty, and that successful actions removed validation attributes. The final accessibility trees showed empty inline feedback and the selected-CIN result announcement.

The complete Python browser suite was rerun in the agent session and exited with status 1 at `browser.new_page()` with `TargetClosedError`, before executing browser assertions. This environment failure does not validate the corrected Python assertions or native zoom. A successful normal-PowerShell run is still required to close Phase 3B.
