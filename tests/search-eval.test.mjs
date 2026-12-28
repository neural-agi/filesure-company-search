import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createCompanySearch } from '../docs/js/company-search.mjs';

const bytes = readFileSync(new URL('./fixtures/search-eval.json', import.meta.url));
const fixture = JSON.parse(bytes);
const companies = JSON.parse(readFileSync(new URL('../docs/data/companies.json', import.meta.url), 'utf8'));
const search = createCompanySearch(companies);

test('evaluation fixture matches the pre-implementation Git blob fingerprint', () => {
  const fingerprint = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  assert.equal(fingerprint, '11350f3f59e326a6012172d044e7b0de441004da');
});

test('frozen name typos recover the predeclared acceptable CINs', (t) => {
  let topOne = 0;
  let topFive = 0;
  let allAcceptableInTopFive = 0;
  for (const { query, acceptableCins } of fixture.nameTypos) {
    const top = search(query).matches.slice(0, 5).map(({ company }) => company.cin);
    if (acceptableCins.includes(top[0])) topOne += 1;
    if (top.some((cin) => acceptableCins.includes(cin))) topFive += 1;
    const missing = acceptableCins.filter((cin) => !top.includes(cin));
    if (missing.length) t.diagnostic(`${query} | acceptable CINs absent from top five: ${missing.join(', ')}`);
    else allAcceptableInTopFive += 1;
  }
  const total = fixture.nameTypos.length;
  t.diagnostic(`Name typo queries | acceptable at #1 ${topOne}/${total} | any acceptable in top five ${topFive}/${total} | all acceptable in top five ${allAcceptableInTopFive}/${total}`);
  assert.equal(total, 20);
  assert.ok(topFive >= 18, 'Expected an acceptable top-five result for at least 18 of 20 queries');
  assert.equal(allAcceptableInTopFive, total, 'Review missing acceptable CINs, including ambiguous targets');
});

test('frozen CIN typos offer a suggestion only', (t) => {
  for (const { query, edit, acceptableCins } of fixture.cinTypos) {
    const result = search(query);
    assert.equal(result.status, 'no-results', edit);
    assert.deepEqual(result.matches, [], edit);
    assert.ok(acceptableCins.includes(result.cinSuggestion?.company.cin), edit);
    assert.equal(result.cinSuggestion.reason.type, 'cin-typo', edit);
  }
  t.diagnostic(`${fixture.cinTypos.length}/${fixture.cinTypos.length} CIN edit cases returned the intended suggestion only`);
});

test('frozen negative queries return neither company matches nor CIN suggestions', (t) => {
  for (const query of fixture.noResults) {
    const result = search(query);
    assert.ok(['invalid', 'no-results'].includes(result.status), query);
    assert.deepEqual(result.matches, [], query);
    assert.equal(result.cinSuggestion, null, query);
    assert.ok(result.recovery.length, query);
  }
  t.diagnostic(`${fixture.noResults.length}/${fixture.noResults.length} negative cases returned no company or suggestion`);
});

test('frozen ambiguity queries return the expected companies and order', (t) => {
  for (const { query, filters, orderedCins } of fixture.ambiguity) {
    assert.deepEqual(search(query, filters).matches.map(({ company }) => company.cin), orderedCins, query);
  }
  t.diagnostic(`${fixture.ambiguity.length}/${fixture.ambiguity.length} ambiguity cases returned the exact ordered CIN list`);
});
