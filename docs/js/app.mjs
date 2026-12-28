import { createCompanySearch } from './company-search.mjs';
import { createResultView } from './result-view.mjs';

const form = document.querySelector('#search-form');
const input = document.querySelector('#company-query');
const filters = document.querySelector('#filters');
const state = document.querySelector('#state-filter');
const status = document.querySelector('#status-filter');
const clearButton = document.querySelector('#clear-filters');
const output = document.querySelector('#search-output');
const feedback = document.querySelector('#query-feedback');
const view = createResultView(output, document.querySelector('#search-announcement'), document.querySelector('#company-template'));
const dataUrl = new URL('../data/companies.json', import.meta.url);

let search;
let confirmedCin = null;
const copyTimers = new WeakMap();

function fillFilter(select, records, field) {
  const values = [...new Set(records.map((record) => record[field]))].sort();
  for (const value of values) select.add(new Option(value, value));
}

function runSearch() {
  if (!search) return;
  const selectedFilters = { state: state.value, status: status.value };
  const query = confirmedCin ?? input.value;
  const result = search(query, selectedFilters);
  clearButton.hidden = !state.value && !status.value;
  if (result.status === 'invalid') {
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-details', 'query-feedback');
  } else {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-details');
  }
  feedback.style.minBlockSize = '';
  view.renderResults(result, { query, confirmedCin, ...selectedFilters });
}

function clearFilters() {
  state.value = '';
  status.value = '';
  runSearch();
  input.focus();
}

async function loadCompanies(retry = false) {
  filters.disabled = true;
  view.renderLoading();
  try {
    const response = await fetch(dataUrl, retry ? { cache: 'reload' } : undefined);
    if (!response.ok) throw new Error(`Dataset request returned ${response.status}`);
    const rows = await response.json();
    if (!Array.isArray(rows) || !rows.length) throw new Error('Company snapshot is empty');
    search = createCompanySearch(rows);
    fillFilter(state, rows, 'state');
    fillFilter(status, rows, 'status');
  } catch (error) {
    console.error('Company dataset unavailable', error);
    view.renderLoading(true);
    if (retry) output.querySelector('[data-action="retry"]').focus();
    return;
  }
  filters.disabled = false;
  runSearch();
  if (retry) input.focus();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  confirmedCin = null;
  runSearch();
});

input.addEventListener('input', () => {
  confirmedCin = null;
  // Keep the current results and reserved feedback height stable until submission.
  feedback.style.minBlockSize = `${feedback.getBoundingClientRect().height}px`;
  feedback.textContent = '';
  input.removeAttribute('aria-invalid');
  input.removeAttribute('aria-details');
});
filters.addEventListener('change', runSearch);
clearButton.addEventListener('click', clearFilters);

for (const example of document.querySelectorAll('[data-example]')) {
  example.addEventListener('click', () => {
    input.value = example.dataset.example;
    confirmedCin = null;
    runSearch();
    input.focus();
  });
}

output.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  switch (button.dataset.action) {
    case 'clear-filters': clearFilters(); break;
    case 'edit-query': input.focus(); break;
    case 'retry': loadCompanies(true); break;
    case 'show-more': view.showMore(true); break;
    case 'copy-cin': copyCompanyCin(button); break;
    case 'confirm-cin': {
      confirmedCin = button.dataset.cin;
      runSearch();
      output.querySelector('.company-identity h3')?.focus();
      break;
    }
  }
});

async function copyCompanyCin(button) {
  const row = button.closest('.company-row');
  const cin = row?.dataset.cin;
  if (!cin || !navigator.clipboard?.writeText) return;
  try {
    await navigator.clipboard.writeText(cin);
  } catch (error) {
    console.warn('CIN copy was not permitted', error);
    return;
  }
  const feedback = row.querySelector('.copy-feedback');
  feedback.textContent = 'Copied';
  view.announceCopy(`Copied CIN ${cin}.`);
  clearTimeout(copyTimers.get(button));
  copyTimers.set(button, setTimeout(() => {
    feedback.textContent = '';
    copyTimers.delete(button);
  }, 2000));
}

loadCompanies();
