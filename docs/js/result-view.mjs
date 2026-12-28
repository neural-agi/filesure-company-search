const PAGE_SIZE = 12;
const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const SEARCH_ISSUES = {
  'query-too-long': ['Search is too long', 'Use 100 characters or fewer. A company name or the full CIN is usually enough.'],
  'query-too-short': ['Enter a little more of the name', 'Use at least three letters or numbers, or enter the full CIN.'],
  'missing-company-name': ['Enter a company name or CIN', 'Include a distinctive part of the name, such as Manthan, or enter the full CIN.'],
  'invalid-input': ['Check your search', 'Enter a company name or CIN.'],
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function action(text, actionName, style = 'secondary') {
  const button = element('button', `button button-${style}`, text);
  button.type = 'button';
  button.dataset.action = actionName;
  return button;
}

function statePanel(title, description, button = null) {
  const panel = element('div', 'state-panel');
  const message = element('p', '', description);
  panel.append(element('h2', '', title), message);
  if (button) panel.append(button);
  return panel;
}

function exclusionNotice(exclusions) {
  const notice = element('aside', 'notice notice-exclusion');
  const details = element('details', 'exclusion-details');
  const count = exclusions.length;
  const noun = count === 1 ? 'matching company' : 'matching companies';
  const title = `${count} ${noun} outside your filters`;
  const list = element('ul', 'notice-list');
  for (const { company, excludedBy, reason } of exclusions) {
    const item = element('li');
    const values = excludedBy.map((field) => `${field} ${company[field]}`);
    const former = reason.field === 'former-name' ? `, formerly ${reason.text}` : '';
    item.append(`${company.name}${former} (`, element('code', 'company-cin', company.cin), `) has ${values.join(' and ')}.`);
    list.append(item);
  }
  details.append(element('summary', '', title), list);
  notice.append(details, action('Clear filters', 'clear-filters', 'text'));
  return notice;
}

function suggestionNotice({ company, excludedBy }) {
  const notice = element('aside', 'notice');
  const line = element('p');
  line.append(element('strong', '', company.name), ' (', element('code', 'company-cin', company.cin), `), ${company.state}.`);
  notice.append(element('h2', '', 'No exact CIN match'), line);
  if (excludedBy.length) {
    notice.append(element('p', '', 'This possible CIN is outside your selected filters.'), action('Clear filters', 'clear-filters'));
  } else {
    const confirm = action('Show this record', 'confirm-cin', 'primary');
    confirm.dataset.cin = company.cin;
    notice.append(element('p', '', 'This CIN differs by one character or an adjacent swap. Check it before opening the record.'), confirm);
  }
  return notice;
}

function describeReason(note, reason) {
  const typo = reason.type.endsWith('-typo');
  if (reason.field === 'former-name') {
    note.append(element('strong', '', typo ? 'Close former-name match' : 'Former name'), document.createTextNode(` ${reason.text}`));
  } else if (typo) {
    note.append(element('strong', '', 'Close name match'));
  } else {
    return;
  }
  note.hidden = false;
}

export function createResultView(output, announcement, template) {
  const feedback = document.querySelector('#query-feedback');
  let rows = [];
  let shown = 0;
  let list;
  let summary;
  let more;
  let totalLabel;
  let hasDuplicates;

  function announce(message) {
    if (announcement.textContent !== message) announcement.textContent = message;
  }

  function renderCompany({ company, reason }) {
    const row = template.content.cloneNode(true);
    row.querySelector('li').dataset.cin = company.cin;
    row.querySelector('h3').textContent = company.name;
    row.querySelector('.company-cin').textContent = company.cin;
    const copy = row.querySelector('.copy-cin');
    copy.setAttribute('aria-label', `Copy CIN ${company.cin} for ${company.name}`);
    row.querySelector('.company-state').textContent = company.state;
    const statusClass = `status-${company.status.toLowerCase().replace(/\s+/g, '-')}`;
    row.querySelector('.company-status').append(element('span', `status-label ${statusClass}`, company.status));
    const time = row.querySelector('time');
    time.dateTime = company.incorporated;
    time.textContent = dateFormat.format(new Date(`${company.incorporated}T00:00:00Z`));
    row.querySelector('.company-capital').textContent = rupees.format(company.paidUpCapitalInr);
    describeReason(row.querySelector('.match-note'), reason);
    return row;
  }

  function showMore(moveFocus = false) {
    const next = Math.min(rows.length, shown + PAGE_SIZE);
    const fragment = document.createDocumentFragment();
    for (const match of rows.slice(shown, next)) fragment.append(renderCompany(match));
    const firstNewResult = fragment.querySelector('h3');
    list.append(fragment);
    shown = next;
    const count = shown < rows.length ? `Showing ${shown} of ${totalLabel}.` : `${totalLabel}.`;
    const instruction = hasDuplicates ? ' Compare CINs and incorporation dates when names are identical.' : '';
    const typoHint = rows.slice(0, shown).some(({ reason }) => reason.type.endsWith('-typo'))
      ? ' Check the name and CIN for close matches.' : '';
    summary.textContent = count + instruction + typoHint;
    more.hidden = shown === rows.length;
    const batch = Math.min(PAGE_SIZE, rows.length - shown);
    more.textContent = `Show ${batch} more ${batch === 1 ? 'company' : 'companies'}`;
    if (moveFocus && firstNewResult) {
      firstNewResult.focus();
      announce(count);
    }
  }

  function renderResults(result, { query, confirmedCin, state, status: companyStatus }) {
    const { status, matches, excludedStrongMatches, cinSuggestion, issue, recovery } = result;
    if (status === 'invalid') {
      const [title, detail] = SEARCH_ISSUES[issue];
      if (output.getAttribute('aria-busy') === 'true') output.replaceChildren();
      output.setAttribute('aria-busy', 'false');
      announce('');
      feedback.textContent = `${title}. ${detail}`;
      return;
    }
    feedback.textContent = '';
    output.replaceChildren();
    output.setAttribute('aria-busy', 'false');
    if (excludedStrongMatches.length) output.append(exclusionNotice(excludedStrongMatches));
    if (cinSuggestion) output.append(suggestionNotice(cinSuggestion));

    if (matches.length) {
      rows = matches;
      shown = 0;
      const heading = status === 'browse' ? 'Companies by filter' : (confirmedCin ? 'Selected CIN record' : 'Search results');
      const total = matches.length;
      const noun = status === 'browse' ? (total === 1 ? 'company' : 'companies') : (total === 1 ? 'match' : 'matches');
      totalLabel = `${total} ${noun}`;
      hasDuplicates = new Set(matches.map(({ company }) => company.name)).size < total;
      const header = element('div', 'results-header');
      summary = element('p', 'results-summary');
      header.append(element('h2', 'results-heading', heading), summary);
      list = element('ul', 'company-list');
      list.setAttribute('role', 'list');
      more = action('Show more companies', 'show-more');
      more.classList.add('show-more');
      output.append(header, list, more);
      showMore();
      const scope = [query.trim(), state, companyStatus].filter(Boolean).join(', ');
      const exclusion = excludedStrongMatches.length ? ' Some matching companies are outside the selected filters.' : '';
      announce(`${heading}. ${totalLabel}. For ${scope}.${exclusion}`);
      return;
    }

    if (excludedStrongMatches.length) {
      announce('Matching companies are outside the selected filters.');
      return;
    }
    if (cinSuggestion) {
      announce('No exact CIN match. Check the suggested CIN.');
      return;
    }

    let title = 'Start with a company name or CIN';
    let detail = 'Enter part of a name, try one of the examples, or select a state or status to browse.';
    let button = null;
    if (status !== 'idle') {
      title = 'No companies found';
      detail = 'Check the spelling, try fewer words, or enter the full CIN.';
      if (issue === 'ambiguous-cin') detail = 'Several CINs are close to this entry. Check the full CIN or search by company name.';
      if (issue === 'cin-not-found') detail = 'Check the full CIN or try searching by company name.';
      if (state || companyStatus) {
        detail += ` Selected filters${state ? ` include ${state}` : ''}${state && companyStatus ? ' and' : ''}${companyStatus ? ` ${companyStatus}` : ''}.`;
      }
      if (recovery.includes('clear-filters')) detail = 'Matching records are outside these filters. Clear the filters to see them.';
      button = recovery.includes('clear-filters') ? action('Clear filters', 'clear-filters') : action('Edit search', 'edit-query');
    }
    output.append(statePanel(title, detail, button));
    announce(status === 'idle' ? '' : `${title}. ${detail}`);
  }

  function renderLoading(failed = false) {
    const title = failed ? 'Company records could not load' : 'Loading company records';
    const detail = failed ? 'Retry loading the company dataset to continue searching.' : 'The search will be ready when the company dataset loads.';
    const button = failed ? action('Retry loading', 'retry', 'primary') : null;
    output.replaceChildren(statePanel(title, detail, button));
    output.setAttribute('aria-busy', String(!failed));
    announce(title);
  }

  function announceCopy(message) { announce(message); }
  return { renderResults, renderLoading, showMore, announceCopy };
}
