import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const snapshot = JSON.parse(readFileSync(new URL('../docs/data/companies.json', import.meta.url), 'utf8'));
const readSource = `
import csv, json
with open('companies.csv', encoding='utf-8', newline='') as file:
    print(json.dumps(list(csv.DictReader(file))))
`;

test('snapshot matches every original CSV row and regenerates byte for byte', () => {
  const source = JSON.parse(execFileSync('python', ['-B', '-c', readSource], { cwd: root, encoding: 'utf8' }));
  assert.equal(source.length, 600);
  assert.equal(new Set(snapshot.map((company) => company.cin)).size, source.length);
  assert.deepEqual(snapshot, source.map((row) => ({
    cin: row.company_number,
    name: row.name,
    formerName: row.old_name || null,
    state: row.state,
    incorporated: row.incorporated,
    status: row.status,
    paidUpCapitalInr: Number(row.paid_up_capital_inr),
  })));
  assert.match(execFileSync('python', ['scripts/build_companies.py', '--check'], { cwd: root, encoding: 'utf8' }), /Verified 600/);
});

test('importer rejects malformed records and duplicate CINs but accepts duplicate names', () => {
  const checkImport = `
from pathlib import Path
from tempfile import TemporaryDirectory
from scripts.build_companies import load_companies

header = 'company_number,name,old_name,state,incorporated,status,paid_up_capital_inr\\n'
row = 'U63241UP2023PTC100000,Example Private Limited,,Uttar Pradesh,2023-07-22,Active,0\\n'
invalid = [
    ('other,' + header + row, 'Unexpected CSV header'),
    (header, 'no companies'),
    (header + row.replace(',Active,0', ',Active'), 'expected 7 fields'),
    (header + row.replace('U63241', 'X63241'), 'malformed CIN'),
    (header + row * 2, 'duplicate CIN'),
    (header + row.replace('Example Private Limited', ' '), 'missing name'),
    (header + row.replace('07-22', '02-30'), 'invalid incorporation date'),
    (header + row.replace(',2023-', ',2024-'), 'agree with the CIN year'),
    (header + row.replace(',0', ',-1'), 'nonnegative safe integer'),
    (header + row.replace(',0', ',9007199254740992'), 'nonnegative safe integer'),
]
with TemporaryDirectory(dir='tests') as directory:
    source = Path(directory) / 'input.csv'
    for content, message in invalid:
        source.write_text(content, encoding='utf-8')
        try:
            load_companies(source)
        except ValueError as error:
            if message not in str(error):
                raise
        else:
            raise AssertionError(f'Expected rejection containing {message}')
    source.write_text(header + row + row.replace('100000', '100001'), encoding='utf-8')
    assert len(load_companies(source)) == 2
print(f'{len(invalid)} malformed inputs rejected')
`;
  const validation = execFileSync('python', ['-B', '-c', checkImport], { cwd: root, encoding: 'utf8' });
  assert.match(validation, /10 malformed inputs rejected/);
});
