import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const stylesheet = `\n${readFileSync(new URL('../docs/styles.css', import.meta.url), 'utf8')}`;

function splitTopLevel(value, delimiter) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i += 1) {
    if ('(['.includes(value[i])) depth += 1;
    if (')]'.includes(value[i])) depth -= 1;
    if (value[i] === delimiter && depth === 0) {
      parts.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(value.slice(start).trim());
  return parts.filter(Boolean);
}

function parseRules(css) {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  function parseRange(start, end) {
    let cursor = start;
    while (cursor < end) {
      const open = source.indexOf('{', cursor);
      if (open < 0 || open >= end) break;
      let depth = 1;
      let close = open + 1;
      while (close < end && depth) {
        if (source[close] === '{') depth += 1;
        if (source[close] === '}') depth -= 1;
        close += 1;
      }
      if (depth) throw new Error('Unclosed CSS block');
      const header = source.slice(cursor, open).trim();
      if (header.startsWith('@')) parseRange(open + 1, close - 1);
      else {
        const declarations = {};
        for (const declaration of splitTopLevel(source.slice(open + 1, close - 1), ';')) {
          const colon = declaration.indexOf(':');
          if (colon >= 0) declarations[declaration.slice(0, colon).trim()] = declaration.slice(colon + 1).trim();
        }
        for (const selector of splitTopLevel(header, ',')) rules.push({ selector, declarations });
      }
      cursor = close;
    }
  }
  parseRange(0, source.length);
  return rules;
}

const parsedRules = parseRules(stylesheet);

function stylesFrom(css, selector) {
  const result = {};
  for (const rule of parseRules(css)) if (rule.selector === selector) Object.assign(result, rule.declarations);
  assert.ok(Object.keys(result).length, `Missing rule for ${selector}`);
  return result;
}

function style(selector) {
  const result = {};
  const requested = splitTopLevel(selector, ',');
  for (const rule of parsedRules) if (requested.includes(rule.selector)) Object.assign(result, rule.declarations);
  assert.ok(Object.keys(result).length, `Missing rule for ${selector}`);
  return result;
}

test('CSS parser handles nested media, grouped selectors, custom properties and overrides', () => {
  const fixture = ':root { --ink: #123456; } @media (hover: hover) { @media (min-width: 30rem) { .a:hover, .b:hover { color: var(--ink); background: #fff; } } } .a:hover { background: #eee; }';
  assert.deepEqual(stylesFrom(fixture, '.a:hover'), { color: 'var(--ink)', background: '#eee' });
  assert.deepEqual(stylesFrom(fixture, '.b:hover'), { color: 'var(--ink)', background: '#fff' });
});

const root = style(':root');

function luminance(paint) {
  const reference = paint?.match(/var\((--[\w-]+)\)/);
  if (reference) return luminance(root[reference[1]]);
  const hex = paint?.match(/#([\da-f]{6}|[\da-f]{3})\b/i)?.[1];
  assert.ok(hex, `Expected an opaque CSS color, got ${paint}`);
  const channels = hex.length === 3 ? [...hex].map((digit) => digit.repeat(2)) : hex.match(/../g);
  const linear = channels.map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function audit(t, minimum, pairs) {
  for (const [label, foreground, background] of pairs) {
    const values = [luminance(foreground), luminance(background)];
    const ratio = (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
    t.diagnostic(`${label}: ${ratio.toFixed(2)}:1`);
    assert.ok(ratio >= minimum, `${label} must meet ${minimum}:1`);
  }
}

test('authored text colors meet 4.5:1 across button, input, filter and badge states', (t) => {
  const hero = style('.search-hero');
  const notice = style('.notice');
  const input = style('.query-field input');
  const inputSurface = style('.query-field').background;
  const select = style('.filter-field select');
  const disabledSelect = style('.filter-field select:disabled');
  const pairs = [
    ['Search heading', hero.color, hero.background],
    ['Search help', style('.hero-description').color, hero.background],
    ['Search input, including focused and invalid text', input.color, inputSurface],
    ['Search placeholder', style('.query-field input::placeholder').color, inputSurface],
    ['Filter text, including hover, pressed and focused', select.color, select.background],
    ['Disabled filter text', disabledSelect.color, disabledSelect.background],
    ['Filter label', style('.filter-field label').color, root['--canvas']],
    ['Disclosure text, including hover, pressed and open', style('.exclusion-details summary').color, notice.background],
    ['Notice body text', style('.state-panel p, .notice p, .results-summary').color, notice.background],
    ['CIN text', style('.company-cin').color, style('.company-list').background],
    ['Metadata labels', style('.company-meta dt').color, style('.company-list').background],
    ['Skip link', style('.skip-link').color, style('.skip-link').background],
  ];
  for (const [selector, backdrops] of [
    ['.button-search', [hero.background]], ['.button-primary', [notice.background]],
    ['.button-secondary', [root['--paper']]], ['.button-text', [root['--canvas'], notice.background]],
    ['.examples button', [hero.background]],
  ]) {
    const control = style(selector);
    const active = style(`${selector}:active`);
    const hover = style(`${selector}:hover`);
    for (const backdrop of backdrops) {
      const surface = control.background === 'transparent' ? backdrop : control.background;
      pairs.push([`${selector} default and focused`, control.color, surface]);
    }
    pairs.push([`${selector} pressed`, control.color, active.background]);
    pairs.push([`${selector} hover-capable hover`, control.color, hover.background]);
  }
  for (const [label, selector] of [
    ['Amalgamated', '.status-label'], ['Active', '.status-active'],
    ['Strike Off', '.status-strike-off'], ['Under Liquidation', '.status-under-liquidation'],
  ]) {
    const badge = style(selector);
    pairs.push([label, badge.color, badge.background]);
  }
  audit(t, 4.5, pairs);
});

test('authored control boundaries and focus indicators meet 3:1 against their surroundings', (t) => {
  const hero = style('.search-hero').background;
  const warning = style('.notice').background;
  const paper = root['--paper'];
  const canvas = root['--canvas'];
  const focus = style(':focus-visible').outline;
  const heroFocus = style('.search-hero :focus-visible')['outline-color'];
  const select = style('.filter-field select');
  const selectActive = style('.filter-field select:enabled:active');
  const selectHover = style('.filter-field select:enabled:hover');
  const query = style('.query-field');
  const example = style('.examples button');
  const secondary = style('.button-secondary');
  audit(t, 3, [
    ['Focus on white', focus, paper], ['Focus on canvas', focus, canvas], ['Focus on warning', focus, warning],
    ['Search button and example focus', heroFocus, hero],
    ['Search input focus', style('.query-field:focus-within').outline, hero],
    ['Search field surface', query.background, hero],
    ['Invalid query outline against white', style('.query-field:has(input[aria-invalid="true"])')['box-shadow'], query.background],
    ['Search icon', style('.search-icon').border, query.background],
    ['Search button', style('.button-search').background, hero],
    ['Search button pressed', style('.button-search:active').background, hero],
    ['Search button hover-capable hover', style('.button-search:hover').background, hero],
    ['Example outline', example.border, hero],
    ['Example outline on press', example.border, style('.examples button:active').background],
    ['Example outline on hover-capable hover', example.border, style('.examples button:hover').background],
    ['Filter border outside', select.border, canvas],
    ['Filter border inside', select.border, select.background],
    ['Filter border pressed', selectActive['border-color'], canvas],
    ['Filter border hover-capable hover', selectHover['border-color'], canvas],
    ['Filter border focused', style('.filter-field select:enabled:focus-visible')['border-color'], canvas],
    ['Disabled filter border', select.border, style('.filter-field select:disabled').background],
    ['Secondary button outline on white', secondary['border-color'], paper],
    ['Secondary button outline on canvas', secondary['border-color'], canvas],
    ['Secondary button outline on press', secondary['border-color'], style('.button-secondary:active').background],
    ['Secondary button outline on hover-capable hover', secondary['border-color'], style('.button-secondary:hover').background],
    ['Primary button on a notice', style('.button-primary').background, warning],
    ['Primary button on a notice pressed', style('.button-primary:active').background, warning],
    ['Primary button on a notice hover-capable hover', style('.button-primary:hover').background, warning],
  ]);
});
