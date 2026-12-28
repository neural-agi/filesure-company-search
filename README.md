# FileSure company search

Search the supplied fictional company dataset by name, former name, or CIN. The static interface uses browser-native JavaScript and the same search module that runs in Node.js.

## Reproduce the snapshot and checks

Use Python 3.9+ and Node.js 22+. The dataset and search engine need no package installation.

```text
python scripts/build_companies.py --check
node --test
```

`companies.csv` is the source of truth. Run `python scripts/build_companies.py` to regenerate `docs/data/companies.json` after a dataset change. The converter checks the CSV shape, CIN structure and uniqueness, incorporation date and year, required text fields, and integer rupee amounts. It preserves original display names and row order. Blank former names become `null`.

## Preview and browser verification

Serve the static files locally and open `http://localhost:8000/`.

```text
python -m http.server 8000 --bind 127.0.0.1 --directory docs
```

The browser smoke test uses Python Playwright as a test-only dependency. Run the first two commands once to set up Chromium, then run the smoke test from the project directory.

```text
python -m pip install playwright==1.60.0
python -m playwright install chromium
python -B tests/browser_smoke.py --evidence-dir tests/evidence/phase-4
```

The test serves the static app under `/filesure-preview/` to exercise repository-relative assets, including the favicon. It covers search, filter disclosures and recovery, a simulated data-load failure, keyboard actions, control heights, and viewport overflow. The Chromium run also exercises 200% native page zoom in an isolated browser profile. The desktop and mobile captures use the same Manthan Logistics query, Telangana and Active filters, and 1440 × 960 and 390 × 844 viewports as the [pre-deployment baseline](tests/evidence/pre-deployment/).

## Design references

Phase 3B adapts HyperUI's [No results with filters and No search results](https://hyperui.dev/components/application/empty-states/) recovery patterns and the explicit count in [Pagination X/Y](https://hyperui.dev/components/application/pagination/). The existing [input with button](https://hyperui.dev/components/application/inputs/) and [native selects](https://hyperui.dev/components/application/selects/) retain their native CSS implementation. HyperUI's form examples assume `@tailwindcss/forms`. FileSure styles the native controls directly with its existing CSS tokens.

Type a query and submit with Enter or Search. Typing clears obsolete validation while keeping the result area and feedback space stable. Submitted input errors use one inline polite status region, associated through `aria-details`. Result announcements use the separate results status region. The browser suite records actual live-region mutations in `aria-live-trace.json` and checks the final partial batch, exhaustion, keyboard focus, and 200% browser zoom.

FileSure's CSS is written in-house. Its design foundation draws on Preline's [semantic theme tokens](https://preline.co/docs/themes.html), [Container](https://preline.co/docs/components/container.html), [Typography](https://preline.co/docs/components/typography.html), and [Navbar](https://preline.co/docs/components/navbar.html) for palette and hierarchy. The [Input Group](https://preline.co/docs/components/input-group.html), [Select](https://preline.co/docs/components/select.html), [List Group](https://preline.co/docs/components/list-group.html), [Badge](https://preline.co/docs/components/badge.html), and [Alerts](https://preline.co/docs/components/alerts.html) informed the search controls and flat record surfaces. See the [Preline licence](https://preline.co/docs/license.html) for its source terms.

Phase 3C record presentation references [Coss UI Frame](https://coss.com/ui/docs/components/frame), [Card](https://coss.com/ui/docs/components/card), [Badge](https://coss.com/ui/docs/components/badge), and [useCopyToClipboard](https://coss.com/ui/docs/hooks/use-copy-to-clipboard). The implementation adapts the grouped identity/metadata hierarchy and transient copy feedback to native HTML and CSS. It does not include Coss runtime code or dependencies. Coss UI is MIT licensed; retain its notice when copying source material.

Phase 3D interaction references include Uiverse's [Galahhad clipboard button](https://uiverse.io/buttons/Galahhad_kind-cheetah-52), [SouravBandyopadhyay light input transition](https://uiverse.io/inputs/SouravBandyopadhyay_modern-rabbit-52), [adilsarfraz02 loader](https://uiverse.io/loaders/adilsarfraz02_tough-seahorse-89), and [barisdogansutcu button anatomy](https://uiverse.io/buttons/barisdogansutcu_rare-owl-43). FileSure adapts brief color feedback and the decorative copy checkmark to its existing controls; it retains its own clipboard result logic and text loading states. Uiverse states that its UI elements are MIT licensed on its [official site](https://uiverse.io/settings/).

Phase 3E final design uses Magic UI's [Dot Pattern](https://magicui.design/docs/components/dot-pattern) idea in the navy search header with the existing restrained [Glare Hover](https://magicui.design/docs/components/glare-hover) effect on Search. The Noise Texture alternative was reviewed and rejected. Both selected effects use native CSS; there are no prototype query parameters, external assets, or Magic UI runtime packages. Magic UI's open-source components are MIT licensed ([upstream license](https://github.com/magicuidesign/magicui/blob/main/LICENSE.md)).

The owner selected the dot-pattern design after independent manual Chrome review. Automated Phase 3E captures and the owner's manual review disagreed about desktop masthead visibility; the cause of that capture discrepancy is undetermined. The owner confirmed the masthead appears in all variants. Fresh default-URL browser validation is recorded in the release review evidence.

## Search API

```js
import { createCompanySearch } from './docs/js/company-search.mjs';

const search = createCompanySearch(companies);
const result = search('Manthan Logistics Private Limited', {
  state: 'Telangana',
  status: 'Active',
});
```

Pass the validated snapshot into `createCompanySearch` once. It indexes names and CINs in memory. `search` returns a `status`, `matches`, `excludedStrongMatches`, an optional `cinSuggestion`, a machine-readable `issue`, and ordered `recovery` action codes. Each match has the company record and a reason with a tier, a matched field, and the original matched text. One company can match multiple paths and appears once in `matches`, with the strongest reason. CIN identifies the record throughout.

| Query | Outcome |
| --- | --- |
| Blank with no filters | `idle` so the UI can prompt for a search |
| Blank with filters | `browse` with the filtered records |
| Punctuation only, a suffix alone, fewer than three searchable characters, or more than 100 Unicode code points | `invalid` with an issue and an appropriate recovery action |
| Exact CIN, allowing case, spaces, and hyphens | The company appears as a regular `results` item |
| Near-complete CIN, one insertion, deletion, substitution, or adjacent transposition away | A unique candidate can appear in `cinSuggestion`. It requires explicit user selection. Multiple candidates produce `ambiguous-cin` and a recovery action. |
| Valid query without a match | `no-results` with actions appropriate to a name query or a CIN query |

State and status filters are combined with AND. An exact CIN or strong name excluded by a filter appears in `excludedStrongMatches`, along with the fields that excluded it and the `clear-filters` recovery action. This also applies when other matches are visible. CIN suggestion uniqueness is determined across the full snapshot before considering filters.

## Name ranking

1. Exact current name, then exact former name. This comparison folds case and whitespace.
2. Normalized current name, then normalized former name. Punctuation becomes a word boundary, and `Pvt Ltd` and `Private Limited` share the same private-company suffix. An explicit `Limited` retains its separate meaning.
3. Full substantive name with the legal suffix omitted, current before former. A suffix-free query can qualify either legal type.
4. Full-name typo with one edit on one query word of at least five characters. All other words must match in order and the candidate must have the same number of substantive words.
5. Partial name with all query words in order. The last word can match a prefix of at least three characters.
6. Leading-name typo under the same one-edit rule when the candidate continues with more words.

The first three tiers are strong. If a strong name exists anywhere in the snapshot, typo candidates are suppressed. With a strong match and an explicitly typed suffix, the search also limits results to the strong tiers. This prevents a complete legal-name query from including companies with additional name words. Without a strong match, partial and typo matches can coexist. A full-name typo ranks above a partial match, and a leading-name typo ranks below it. The policy is evaluated before filters. For equal reason tiers, current-name evidence comes first where applicable, followed by current display name and CIN in a fixed sort order.

## Evaluation scope

The [evaluation fixture](tests/fixtures/search-eval.json) was frozen before implementing the matcher. Its Git blob fingerprint is `11350f3f59e326a6012172d044e7b0de441004da` and is checked in the evaluation test. Each ambiguous typo query declares acceptable CINs rather than assuming one correct company. The suite reports acceptable hits at rank one and within the top five, alongside exact identity, ambiguity, rejection, and filter checks. The curated cases measure this snapshot. Common-word searches and single-token typos can still return several companies, and typo recovery is limited to one edit. CIN prefixes, multi-edit queries, and phonetic spelling variants have no dedicated search path.

The [Phase 1 evaluation history](tests/evidence/phase-1.md) records the initial ambiguity failure and the ranking rule it exposed.
