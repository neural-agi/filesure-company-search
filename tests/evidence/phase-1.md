# Frozen evaluation history

The Phase 1 conversation records fingerprint `11350f3f59e326a6012172d044e7b0de441004da` for `tests/fixtures/search-eval.json` before implementation. Git initialization succeeded, but Git could not create `.git/index.lock`, so there was no baseline commit.

The first `node --test tests/search-eval.test.mjs` run exited with one failure. The assertion for `Harbourly Electricals Private Limited` reported the following ordered list.

```diff
  [
    'U78609RJ2019PTC145210',
    'U16488TG1997PTC100685',
    'U80635KL2019PTC169733',
+   'U35672MH2006PTC114659'
  ]
```

`U35672MH2006PTC114659` was a partial match for `Harbourly Electricals India Private Limited`. The ranking policy was amended so a query with an explicit legal suffix and a strong match returns the strong tiers. A separate regression test checks the full legal-name lookup and its suffix-free counterpart. The fixture and typo thresholds stayed unchanged. The subsequent `node --test` run reported 19 passes and zero failures.
