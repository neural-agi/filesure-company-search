# FileSure

**Static company search for Indian registrations.**

Search a fictional dataset of registered companies by name or CIN. Deterministic ranking, state/status filters, and browser-validated result accuracy.

---

## Quick Start

### Prerequisites

- Python 3.9+
- Node.js 22+
- No package installation required

### Build & validate

```bash
python scripts/build_companies.py --check
node --test
```

This converts `companies.csv` → `docs/data/companies.json`, validates CIN structure/uniqueness, incorporation dates, and required fields, then runs the Node test suite.

### Preview locally

```bash
python -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Open `http://localhost:8000/` in a browser.

### Browser smoke test

```bash
python -m pip install playwright==1.60.0
python -m playwright install chromium
python -B tests/browser_smoke.py --evidence-dir tests/evidence/phase-4
```

Exercises search, filters, keyboard navigation, zoom, responsive layout, and aria-live announcements. Compares against baseline captures (1440×960 desktop, 390×844 mobile, 200% zoom).

---

## What It Does

**Input:** Company name, CIN, or empty query with filters.

**Filters:** State (dropdown) + Status (Active/Inactive). Combined with AND.

**Output:** Ranked matches with company identity, incorporation date, authorized capital, CIN, and copy-to-clipboard action.

**Validation:** 
- Exact CIN match (case/space/hyphen tolerant)
- One-edit CIN typo with unique candidate suggestion
- Multi-tier name ranking (exact → normalized → partial → typo → prefix)
- Exhaustive search results or "no matches" with recovery actions
- Filtered strong matches excluded by state/status appear in a disclosure

---

## How Search Works

### Ranking tiers (strongest to weakest)

1. **Exact name** (current, then former; case/whitespace folded)
2. **Normalized name** (punctuation as word boundary; `Pvt Ltd` = `Private Limited`)
3. **Full name without legal suffix** (omit `Limited`/`Private Limited`)
4. **Full-name typo** (one edit on one word ≥5 chars; other words must match in order)
5. **Partial name** (all query words in order; last word matches ≥3-char prefix)
6. **Leading-name typo** (one edit on first word, candidate continues with more words)

Tiers 1–3 are **strong**. If any strong match exists in the snapshot, typo candidates are suppressed. An explicitly typed legal suffix limits results to strong tiers only (prevents partial matches from overshadowing exact legal names).

### CIN handling

- **Exact CIN:** returns the company as a regular result
- **Near-CIN typo:** one insertion, deletion, substitution, or adjacent transposition away → suggests the unique candidate
- **Ambiguous typo:** multiple candidates → shows "ambiguous-cin" with recovery action to disambiguate
- **Invalid CIN format:** rejects with recovery guidance

### Filtering logic

Filters apply after ranking. A strong match excluded by state/status appears in `excludedStrongMatches` with a "clear filters" recovery action. This also appears if other matches are visible.

---

## API

```js
import { createCompanySearch } from './docs/js/company-search.mjs';

const search = createCompanySearch(companies);
const result = search('Manthan Logistics Private Limited', {
  state: 'Telangana',
  status: 'Active',
});
```

### Result shape

```js
{
  status: 'results' | 'no-results' | 'idle' | 'browse' | 'invalid',
  matches: [ { company, reason: { tier, field, text } }, ... ],
  excludedStrongMatches: [ { company, reason, excludedBy: ['state'] }, ... ],
  cinSuggestion: { company, reason } | null,
  issue: 'blank-query' | 'invalid-cin' | 'ambiguous-cin' | null,
  recovery: ['clear-filters'] | ['refine-query'] | ['select-suggestion'] | [],
}
```

**Statuses:**
- `idle` — blank query, no filters
- `browse` — blank query with filters applied
- `results` — matches found
- `no-results` — query submitted, no matches
- `invalid` — query invalid (blank after punctuation, <3 searchable chars, >100 code points)

**Reason tiers:** `exact-current` > `exact-former` > `normalized-current` > `normalized-former` > `suffix-omitted-current` > `suffix-omitted-former` > `full-name-typo` > `partial-name` > `leading-name-typo`

---

## Design

### CSS & theming

FileSure's CSS is hand-written, using semantic theme tokens inspired by **Preline's** palette and hierarchy (Container, Typography, Navbar, Input Group, Select, List Group, Badge, Alerts).

**Record presentation** adapts **Coss UI Frame**, Card, and Badge patterns for grouped identity/metadata hierarchy and transient copy feedback. The implementation is native HTML/CSS with no Coss runtime dependencies.

**Interactions** reference **Uiverse**: color feedback on button press, decorative copy checkmark, and loader states adapted to native controls.

**Visual effects** use **Magic UI's** Dot Pattern (navy search header) and Glare Hover (Search button). Both are native CSS; no external assets or runtime packages.

### Accessibility

- Input validation uses one inline polite `<div role="status" aria-details="…">` for inline errors
- Results announcements use a separate `aria-live` region
- Keyboard navigation: Enter to submit, arrow keys through results, Tab for buttons and filters
- Label associations: `<label for="…">` for input, `aria-label` for buttons
- Focus management: search input focused on page load, results focused after announcement
- Browser suite records actual `aria-live` mutations in `aria-live-trace.json` and validates exhaustion/focus/zoom

### Design references & licenses

- **Preline** (semantic tokens, component patterns) — [MIT license](https://preline.co/docs/license.html)
- **Coss UI** (Frame, Card, Badge hierarchy, clipboard hook) — [MIT license](https://github.com/coss-dev/coss-ui/blob/main/LICENSE.md)
- **Uiverse** (button feedback, loader, clipboard checkmark) — [MIT license](https://uiverse.io/settings/)
- **Magic UI** (Dot Pattern, Glare Hover) — [MIT license](https://github.com/magicuidesign/magicui/blob/main/LICENSE.md)

All design sources retain their original notices in the code.

---

## Browser Validation

**Desktop (1440×960):** Search, filter disclosures, recovery patterns, keyboard navigation, control heights, viewport overflow.

**Mobile (390×844):** Same query and filters, responsive layout, touch targets.

**Zoom (200% native):** Page layout, text overflow, control usability, aria-live mutations.

**Load failure:** Simulated data-load error and recovery behavior.

The test uses Python Playwright with Chromium. Baseline captures are stored in `tests/evidence/pre-deployment/` and compared against Phase 4 runs in `tests/evidence/phase-4/`.

---

## Data Integrity

**Source:** `companies.csv` is authoritative.

**Converter validation:**
- CIN structure: format and uniqueness
- Incorporation date & year: valid date range
- Required text fields: non-empty names, states
- Rupee amounts: valid integers
- Original display names and row order: preserved

**Output:** `docs/data/companies.json` regenerates on `--check` or explicit rebuild.

```bash
python scripts/build_companies.py --check    # Validate only
python scripts/build_companies.py            # Rebuild snapshot
```

---

## Evaluation

The [evaluation fixture](tests/fixtures/search-eval.json) was frozen before implementing the matcher. Its Git blob is `11350f3f59e326a6012172d044e7b0de441004da`.

**Coverage:**
- Acceptable CINs per ambiguous typo query (not assumed single correct answer)
- Rank-one hits and top-five hits reported separately
- Identity, ambiguity, rejection, and filter checks
- Common-word searches and single-token typos return several companies (expected)
- Typo recovery is single-edit only; CIN prefixes and phonetic variants have no dedicated path

**Limitations:**
- Multi-edit queries and phonetic spellings return no results (by design)
- CIN prefix matching not supported
- Strong matches can suppress partial/typo matches; filtering can exclude strong matches

See [Phase 1 evaluation history](tests/evidence/phase-1.md) for the initial ambiguity failure that exposed the ranking rule.

---

## Repository Structure

```
filesure-company-search/
├── docs/
│   ├── index.html              # Static app entry
│   ├── js/
│   │   ├── company-search.mjs  # Search engine (Node & browser)
│   │   └── ui.js              # UI controller and event handling
│   ├── css/                    # Hand-written styles
│   ├── data/
│   │   └── companies.json      # Generated from companies.csv
│   └── img/                    # Favicon and assets
├── companies.csv              # Source data: CIN, names, state, status, capital, incorporation
├── scripts/
│   └── build_companies.py     # CSV → JSON converter with validation
├── tests/
│   ├── company-search.test.js # Node test suite
│   ├── browser_smoke.py       # Playwright validation
│   ├── fixtures/
│   │   └── search-eval.json   # Frozen evaluation cases
│   └── evidence/              # Baseline and Phase 4 captures
└── README.md
```

---

## Development

### Running tests

**Unit tests (Node):**
```bash
node --test
```

**Browser validation (Playwright):**
```bash
python -B tests/browser_smoke.py --evidence-dir tests/evidence/phase-4
```

### Adding companies

1. Edit `companies.csv` (CIN, current name, former name, state, status, incorporation date, authorized capital)
2. Run `python scripts/build_companies.py --check` to validate
3. Regenerate snapshot with `python scripts/build_companies.py`
4. Test locally with `python -m http.server 8000 --bind 127.0.0.1 --directory docs`
5. Run browser suite to confirm UI behavior is unchanged

### Modifying search logic

The search algorithm is in `docs/js/company-search.mjs`. Changes to ranking tiers or CIN handling should be:

1. Reflected in the evaluation fixture (if the change affects expected results)
2. Validated against the Node test suite
3. Verified with browser smoke tests
4. Captured in Phase 4 baseline evidence

---

## Why This Matters

Searching Indian company registrations is deceptively hard:

- **Name variations:** `Pvt Ltd` vs. `Private Limited`, abbreviated subsidiary prefixes, historical name changes
- **CIN typos:** one keystroke away from a different company
- **State & status:** filters must exclude valid matches, not silently fail
- **Determinism:** the same query must always return the same rank order

FileSure solves this with **explicit ranking rules**, **exhaustive testing**, and **honest error messages**. If a query is ambiguous, the UI says so and offers recovery actions. If filters hide a strong match, it appears in a disclosure. If the data fails to load, the browser test captures it.

---

## License

MIT — see [LICENSE](LICENSE).

---

Built by [@neural-agi](https://github.com/neural-agi)
