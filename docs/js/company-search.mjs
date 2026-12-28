import { compactCin, differsByOneEdit, literalText, looksLikeCin, nameParts } from './search-text.mjs';

export const MAX_QUERY_LENGTH = 100;
const MIN_PREFIX_LENGTH = 3;
const MIN_TYPO_WORD_LENGTH = 5;
const FILTER_FIELDS = ['state', 'status'];
const RANK = {
  'exact-current-name': 0,
  'exact-former-name': 1,
  'normalized-current-name': 2,
  'normalized-former-name': 3,
  'core-current-name': 4,
  'core-former-name': 5,
  'full-name-typo': 6,
  'partial-name': 7,
  'leading-name-typo': 8,
};

function compareText(left, right) {
  if (left < right) return -1;
  return left === right ? 0 : 1;
}

function reason(type, field, text) {
  return { type, field, text };
}

function indexName(text, field) {
  const literal = literalText(text);
  return { ...nameParts(literal), literal, text, field };
}

function matchText(query, candidate) {
  const { field, text } = candidate;
  if (query.literal === candidate.literal) return reason(`exact-${field}`, field, text);
  if (query.core === candidate.core) {
    const tier = query.suffix === candidate.suffix ? 'normalized' : 'core';
    return reason(`${tier}-${field}`, field, text);
  }
  if (isPartial(query.words, candidate.words)) return reason('partial-name', field, text);
  return null;
}

function isPartial(queryWords, words) {
  let position = 0;
  for (const word of words) {
    const queryWord = queryWords[position];
    const last = position === queryWords.length - 1;
    if (word === queryWord || (last && queryWord.length >= MIN_PREFIX_LENGTH && word.startsWith(queryWord))) {
      position += 1;
    }
    if (position === queryWords.length) return true;
  }
  return false;
}

function matchTypo(query, candidate) {
  if (query.words.length > candidate.words.length) return null;
  let corrections = 0;
  for (const [index, word] of query.words.entries()) {
    const candidateWord = candidate.words[index];
    if (word === candidateWord) continue;
    if (corrections || word.length < MIN_TYPO_WORD_LENGTH || !differsByOneEdit(word, candidateWord)) return null;
    corrections += 1;
  }
  if (!corrections) return null;
  const type = query.words.length === candidate.words.length ? 'full-name-typo' : 'leading-name-typo';
  return reason(type, candidate.field, candidate.text);
}

function compareReasons(left, right) {
  return RANK[left.type] - RANK[right.type] || compareText(left.field, right.field);
}

function bestReason(reasons) {
  return reasons.reduce((best, next) => (!best || compareReasons(next, best) < 0 ? next : best), null);
}

function isStrong(match) {
  return RANK[match.type] <= RANK['core-former-name'];
}

function excludedBy(company, filters) {
  return FILTER_FIELDS.filter((field) => filters[field] && filters[field] !== company[field]);
}

function response(status, details = {}) {
  return {
    status, matches: [], excludedStrongMatches: [], cinSuggestion: null, issue: null, recovery: [],
    ...details,
  };
}

function scopedResults(candidates, filters, emptyRecovery) {
  const matches = [];
  const excludedStrongMatches = [];
  for (const { company, reason: match } of candidates) {
    const blocked = excludedBy(company, filters);
    if (!blocked.length) matches.push({ company, reason: match });
    else if (match.type === 'exact-cin' || isStrong(match)) {
      excludedStrongMatches.push({ company, reason: match, excludedBy: blocked });
    }
  }
  const recovery = [];
  if (excludedStrongMatches.length || (!matches.length && candidates.length)) recovery.push('clear-filters');
  if (!matches.length) recovery.push(...emptyRecovery);
  return response(matches.length ? 'results' : 'no-results', { matches, excludedStrongMatches, recovery });
}

/** Index a validated snapshot once. The returned function accepts a query and optional state/status filters. */
export function createCompanySearch(companies) {
  const byCin = new Map();
  for (const company of companies) {
    const names = [indexName(company.name, 'current-name')];
    if (company.formerName) names.push(indexName(company.formerName, 'former-name'));
    byCin.set(company.cin, { company, names });
  }
  const entries = [...byCin.values()].sort((left, right) => (
    compareText(left.names[0].literal, right.names[0].literal)
    || compareText(left.company.cin, right.company.cin)
  ));

  return function search(query = '', filters = {}) {
    if (typeof query !== 'string') return response('invalid', { issue: 'invalid-input', recovery: ['edit-query'] });
    if (query.length > MAX_QUERY_LENGTH * 2 || [...query].length > MAX_QUERY_LENGTH) {
      return response('invalid', { issue: 'query-too-long', recovery: ['shorten-query'] });
    }

    const literal = literalText(query);
    if (!literal) {
      if (!FILTER_FIELDS.some((field) => filters[field])) return response('idle');
      const matches = entries
        .filter(({ company }) => !excludedBy(company, filters).length)
        .map(({ company }) => ({ company, reason: reason('browse', null, null) }));
      return response('browse', { matches, recovery: matches.length ? [] : ['clear-filters'] });
    }

    const cin = compactCin(query);
    const exact = byCin.get(cin)?.company;
    if (exact) {
      return scopedResults([{ company: exact, reason: reason('exact-cin', 'cin', exact.cin) }], filters, []);
    }
    if (looksLikeCin(cin)) {
      const close = entries.filter(({ company }) => differsByOneEdit(cin, company.cin));
      if (close.length !== 1) {
        return response('no-results', {
          issue: close.length ? 'ambiguous-cin' : 'cin-not-found', recovery: ['check-cin', 'search-by-name'],
        });
      }
      const { company } = close[0];
      const blocked = excludedBy(company, filters);
      return response('no-results', {
        cinSuggestion: { company, reason: reason('cin-typo', 'cin', company.cin), excludedBy: blocked },
        recovery: blocked.length ? ['clear-filters', 'check-cin'] : ['check-cin'],
      });
    }

    const name = { ...nameParts(literal), literal };
    if (!name.core || [...name.core.replaceAll(' ', '')].length < MIN_PREFIX_LENGTH) {
      const issue = name.core ? 'query-too-short' : 'missing-company-name';
      return response('invalid', { issue, recovery: ['enter-name-or-cin'] });
    }

    const candidates = entries.map(({ company, names }) => {
      const eligible = names.filter((candidate) => !name.suffix || name.suffix === candidate.suffix);
      const match = bestReason(eligible.map((candidate) => matchText(name, candidate)).filter(Boolean));
      return { company, eligible, match };
    });
    const hasStrongMatch = candidates.some(({ match }) => match && isStrong(match));
    const ranked = candidates.flatMap(({ company, eligible, match }) => {
      // An explicit legal suffix signals a full-name lookup when that name exists.
      if (hasStrongMatch && name.suffix && (!match || !isStrong(match))) return [];
      // A partial hit does not prevent typo recovery. Strong names do, even outside filters.
      const possible = match ? [match] : [];
      if (!hasStrongMatch) possible.push(...eligible.map((candidate) => matchTypo(name, candidate)).filter(Boolean));
      const best = bestReason(possible);
      return best ? [{ company, reason: best }] : [];
    });
    // Stable sort preserves the precomputed name/CIN order for equally ranked records.
    ranked.sort((left, right) => compareReasons(left.reason, right.reason));
    return scopedResults(ranked, filters, ['check-spelling', 'try-fewer-words', 'enter-full-cin']);
  };
}
