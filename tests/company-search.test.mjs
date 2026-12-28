import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createCompanySearch, MAX_QUERY_LENGTH } from '../docs/js/company-search.mjs';

const companies = JSON.parse(readFileSync(new URL('../docs/data/companies.json', import.meta.url), 'utf8'));
const search = createCompanySearch(companies);
const cins = (matches) => matches.map(({ company }) => company.cin);

function literalGroups(field) {
  const groups = new Map();
  for (const company of companies) {
    const value = company[field];
    if (!value) continue;
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(company.cin);
  }
  return groups;
}

test('every CIN resolves to exactly its own company', (t) => {
  for (const company of companies) {
    const { status, matches, cinSuggestion } = search(company.cin);
    assert.equal(status, 'results', company.cin);
    assert.deepEqual(cins(matches), [company.cin]);
    assert.equal(matches[0].reason.type, 'exact-cin');
    assert.equal(cinSuggestion, null);
  }
  t.diagnostic(`${companies.length}/${companies.length} exact CIN searches returned exactly the expected company`);
});

test('literal name tiers retain every company in the snapshot, including duplicates', (t) => {
  for (const [field, type] of [['name', 'exact-current-name'], ['formerName', 'exact-former-name']]) {
    const groups = literalGroups(field);
    for (const [query, expected] of groups) {
      const actual = search(query).matches.filter((result) => result.reason.type === type);
      assert.deepEqual(cins(actual).sort(), expected.sort(), query);
    }
    t.diagnostic(`${groups.size}/${groups.size} literal ${field} queries returned every expected CIN in that tier`);
  }
});

test('formatted CINs match exactly and changes in letter/digit structure can be suggested', () => {
  const expected = 'U63241UP2023PTC100000';
  assert.deepEqual(cins(search('  u63241-up 2023 ptc100000  ').matches), [expected]);
  assert.equal(search('Ｕ63241UP2023PTC100000').matches[0].reason.type, 'exact-cin');
  assert.equal(search('U63241UP2023P0C100000').cinSuggestion.company.cin, expected);
  assert.equal(search('U63241UP20X3PTC100000').cinSuggestion.company.cin, expected);
  assert.equal(search('U63241UP2023P#C100000').cinSuggestion.company.cin, expected);
});

test('filtered exact identities and names explain what hid them', () => {
  const cin = 'U63241UP2023PTC100000';
  const blocked = search(cin, { state: 'Karnataka', status: 'Active' });
  assert.equal(blocked.status, 'no-results');
  assert.deepEqual(blocked.matches, []);
  assert.deepEqual(cins(blocked.excludedStrongMatches), [cin]);
  assert.deepEqual(blocked.excludedStrongMatches[0].excludedBy, ['state', 'status']);
  assert.deepEqual(blocked.recovery, ['clear-filters']);

  const withResults = search('Parvatiya Trading Private Limited', { state: 'Karnataka', status: 'Active' });
  assert.deepEqual(cins(withResults.matches), ['U77625KA1992PTC100548']);
  assert.deepEqual(cins(withResults.excludedStrongMatches), [
    'U32060KA1993PTC130414', 'U42326GJ1987PTC107946', 'U77445KL2011PTC134935',
  ]);
  assert.deepEqual(withResults.recovery, ['clear-filters']);

  const outsideSuggestion = search('U63241UP2023PTC1000007', { status: 'Active' });
  assert.deepEqual(outsideSuggestion.matches, []);
  assert.deepEqual(outsideSuggestion.cinSuggestion.excludedBy, ['status']);
  assert.ok(outsideSuggestion.recovery.includes('clear-filters'));
});

test('all 40 state/status combinations agree with a direct snapshot filter', (t) => {
  const states = [...new Set(companies.map((company) => company.state))];
  const statuses = [...new Set(companies.map((company) => company.status))];
  for (const state of states) {
    for (const status of statuses) {
      const expected = companies.filter((company) => company.state === state && company.status === status);
      const result = search('', { state, status });
      assert.equal(result.status, 'browse');
      assert.deepEqual(cins(result.matches).sort(), expected.map((company) => company.cin).sort());
      assert.ok(result.matches.every((match) => match.reason.type === 'browse'));
    }
  }
  t.diagnostic(`${states.length * statuses.length} state/status combinations verified`);
  for (const [field, value] of [['state', 'Karnataka'], ['status', 'Active']]) {
    const expected = companies.filter((company) => company[field] === value).map((company) => company.cin).sort();
    assert.deepEqual(cins(search(' ', { [field]: value }).matches).sort(), expected);
  }
});

test('normalization and query boundaries give actionable states', () => {
  assert.equal(search(' \n ').status, 'idle');
  assert.equal(search(' --- !!! ').issue, 'missing-company-name');
  assert.equal(search('..ab..').issue, 'query-too-short');
  assert.equal(search(null).issue, 'invalid-input');
  assert.equal(search('a'.repeat(MAX_QUERY_LENGTH)).status, 'no-results');
  assert.equal(search('a'.repeat(MAX_QUERY_LENGTH + 1)).issue, 'query-too-long');
  assert.equal(search('😀'.repeat(MAX_QUERY_LENGTH)).issue, 'missing-company-name');
  assert.equal(search('😀'.repeat(MAX_QUERY_LENGTH + 1)).issue, 'query-too-long');
  assert.deepEqual(cins(search('  BLUEPEAK INFRA  (INDIA)  LTD. ').matches), ['U26441RJ1988PLC100137']);
  assert.deepEqual(cins(search('Bluepeak Infra India Pvt. Ltd.').matches), ['U20298TN2003PTC150690']);
  assert.deepEqual(cins(search('Bluepeak Infra India').matches).sort(), ['U20298TN2003PTC150690', 'U26441RJ1988PLC100137']);
  assert.equal(search('Bluepeak Inf').matches[0].reason.type, 'partial-name');
  assert.deepEqual(search('', { state: 'Unknown' }).recovery, ['clear-filters']);
});

function record(cin, name, formerName = null, state = 'Delhi') {
  return { cin, name, formerName, state, status: 'Active' };
}

test('a tighter typo can outrank a weaker partial without hiding either result', () => {
  const tight = record('U00000DL2000PTC000001', 'Northstar Textiles Private Limited');
  const partial = record('U00000DL2000PTC000002', 'Northstar Textile Trading Private Limited');
  const loose = record('U00000DL2000PTC000003', 'Northstar Textils India Private Limited');
  const match = createCompanySearch([partial, loose, tight])('Northstar Textile');
  assert.deepEqual(cins(match.matches), [tight.cin, partial.cin, loose.cin]);
  assert.deepEqual(match.matches.map((result) => result.reason.type), ['full-name-typo', 'partial-name', 'leading-name-typo']);
});

test('strong names suppress fuzzy alternatives even when the strong record is filtered out', () => {
  const exact = record('U00000DL2000PTC000001', 'Northstar Textiles Private Limited');
  const typo = record('U00000KA2000PTC000002', 'Northstarr Textiles Private Limited', null, 'Karnataka');
  const match = createCompanySearch([typo, exact])('Northstar Textiles Private Limited', { state: 'Karnataka' });
  assert.deepEqual(match.matches, []);
  assert.deepEqual(cins(match.excludedStrongMatches), [exact.cin]);
  assert.ok(match.recovery.includes('clear-filters'));
});

test('a full legal name keeps other names out while a suffix-free query supports discovery', () => {
  const exact = record('U00000DL2000PTC000001', 'Northstar Textiles Private Limited');
  const longer = record('U00000DL2000PTC000002', 'Northstar Textiles India Private Limited');
  const find = createCompanySearch([longer, exact]);
  assert.deepEqual(cins(find('Northstar Textiles Pvt. Ltd.').matches), [exact.cin]);
  assert.deepEqual(cins(find('Northstar Textiles').matches), [exact.cin, longer.cin]);
  assert.deepEqual(cins(find('Northstar Textil Private Limited').matches).sort(), [exact.cin, longer.cin]);
});

test('one company matched via both names keeps its strongest reason', () => {
  const former = record('U00000DL2000PTC000001', 'Northstar Foods India Private Limited', 'Northstar Foods Pvt Ltd');
  const current = record('U00000DL2000PTC000002', 'Northstar Foods Pvt Ltd', 'Northstar Foods Trading Private Limited');
  const result = createCompanySearch([former, current])('Northstar Foods Pvt Ltd');
  assert.deepEqual(cins(result.matches), [current.cin, former.cin]);
  assert.deepEqual(result.matches.map(({ reason }) => reason.type), ['exact-current-name', 'exact-former-name']);
  const both = createCompanySearch([record(current.cin, current.name, current.name)])(current.name);
  assert.deepEqual(cins(both.matches), [current.cin]);
  assert.equal(both.matches[0].reason.field, 'current-name');
});

test('an ambiguous CIN typo is never presented as a unique suggestion', () => {
  const first = record('U00000DL2000PTC000001', 'First Private Limited');
  const second = record('U00000KA2000PTC000002', 'Second Private Limited', null, 'Karnataka');
  const result = createCompanySearch([first, second])('U00000DL2000PTC000001');
  assert.deepEqual(cins(result.matches), [first.cin]);
  const nearby = record('U00000DL2000PTC000002', 'Nearby Private Limited', null, 'Karnataka');
  const ambiguous = createCompanySearch([first, nearby])('U00000DL2000PTC000003', { state: 'Delhi' });
  assert.equal(ambiguous.issue, 'ambiguous-cin');
  assert.deepEqual(ambiguous.matches, []);
  assert.equal(ambiguous.cinSuggestion, null);
});

test('rank order and match reasons are independent of input row order', () => {
  const reversed = createCompanySearch([...companies].reverse());
  for (const query of ['Kaveriya Trading', 'Harbourly Electricals Private Limited', 'Yashoddep Agro', 'U91543WB1991PTC100411']) {
    assert.deepEqual(search(query), reversed(query));
    assert.deepEqual(search(query), search(query));
  }
});
