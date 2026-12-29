# FileSure — Company Search

**Finding the right company, even when the name isn't quite right.**

An intelligent, typo-tolerant company search engine built as part of the
FileSure AI Builder internship challenge.

[🚀 Live Demo](https://neural-agi.github.io/filesure-company-search/)
· [🤖 AI Development Logs](./ai-chats/)
· [🧪 Test Evidence](./tests/evidence/)

![Desktop Preview](./tests/evidence/phase-4/desktop.png)

[View Mobile Preview](./tests/evidence/phase-4/mobile.png)

## By the Numbers

| Metric | Result |
|---|---:|
| Company records indexed | 600 |
| Exact CIN retrieval | 600/600 |
| Name typo evaluation | 20/20 |
| State/status filter combinations | 40/40 |
| Automated tests passed | 22/22 |
| Search latency (p95) | 0.2 ms |
| Runtime dependencies | 0 |

*Search latency measured across 500 warmed browser searches.
Retrieval results reflect the tested dataset and evaluation cases.*

## The Challenge

Searching for a company sounds simple — until you discover that
308 of the 600 supplied records share their names with other companies.

Some even have identical states and statuses.

The solution needed to identify the right company, not just
find a matching string.

## What It Can Do

- 🔍 Search by current name, former name or CIN.
- ✏️ Recover from spelling mistakes and name abbreviations.
- 🎯 Rank exact matches above weaker alternatives.
- 🏢 Distinguish identical company names using CINs and metadata.
- ⚡ Filter by state and company status.
- 📋 Copy CINs with instant confirmation.
- 📱 Work across desktop and mobile devices.
- ♿ Support keyboard navigation, reduced motion and accessible feedback.

## Under the Hood

```mermaid
flowchart LR
    A[600 CSV Records] --> B[Python Validation]
    B --> C[JSON Dataset]
    C --> D[JavaScript Search Engine]
    E[User Query] --> D
    D --> F[Ranked Results]
```

Built with **HTML, CSS, JavaScript and Python**.

No React. No backend. No database. No external search API.

For a dataset of this size, browser-side processing was the
simplest and most efficient architecture.

The search engine uses explicit ranking rules, text normalization
and conservative single-edit typo matching. Ambiguous CIN corrections
require user confirmation.

## Built With AI, Verified With Tests

Developed using Codex CLI and ChatGPT through staged implementation,
architectural reviews, frozen evaluation cases and browser testing.

One early search-ranking regression incorrectly included a company
with an additional word in its registered name. The evaluation suite
caught it, the ranking rules were corrected, and the original test
expectations remained unchanged.

[Read the regression evidence](./tests/evidence/phase-1.md)

The complete AI development conversations are available in
[`ai-chats/`](./ai-chats/).

## Designed for Real Users

Inspired by Preline, HyperUI, Coss UI, Uiverse and Magic UI.
All selected design patterns were adapted using native CSS,
without importing runtime dependencies.

Verified with Playwright across mobile and desktop layouts,
including native 200% browser zoom.

## Run Locally

```bash
git clone https://github.com/neural-agi/filesure-company-search.git
cd filesure-company-search
python -m http.server 8000 --directory docs
```

Open `http://localhost:8000`.

### Verify the implementation

```bash
python scripts/build_companies.py --check
node --test
```

Requires Python 3.9+ and Node.js 22+.

## Limitations

Typo recovery is intentionally conservative. Multi-edit spellings,
phonetic matching and partial CIN searches have no dedicated
matching strategy.

---

Built by [Paranjay Das](https://github.com/neural-agi)
for the FileSure AI Builder Internship Challenge.
