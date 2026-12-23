"""Read immutable final-plan tables from a local Git history. No network."""
from collections import Counter
import csv
import io
import json
from pathlib import Path
import subprocess

here = Path(__file__).resolve().parent
pin = '1081db05ec18b636fd1541f176468c13dd113215'


def historical(name):
    obj = pin + ':docs/zebot/final-plan/' + name
    return subprocess.check_output(['git', '--no-lazy-fetch', 'show', obj], cwd=here).decode('utf-8-sig')


def table(name):
    return list(csv.DictReader(io.StringIO(historical(name))))


def require(condition, label):
    if not condition:
        raise ValueError(label)


coverage = table('COVERAGE.csv')
requirements = {r['id'] for r in table('REQUIREMENTS.csv')}
orders = {o['id'] for o in json.loads(historical('ORDERS.json'))}
index = {r['record']: r for r in coverage}
require(len(coverage) == len(index) == 10596, 'Historical ID count')
with (here.parent / 'feature-parity.csv').open(encoding='utf-8-sig') as f:
    platform = list(csv.DictReader(f))
require(len(platform) == len({r['id'] for r in platform}) == 6766, 'Platform IDs')
for row in platform:
    old = index[row['id']]
    require((row['product'], row['kind'], row['platform']) ==
            (old['product'], old['basis'], old['platformOrSection']), row['id'])
for row in coverage:
    key = row['requirement']
    require(key in requirements if key else row['disposition'] == 'DEFER TOPIC', row['record'])
    require(set(row['order'].split('|')) <= orders, row['record'])
    if row['behaviorGroup']:
        first = index[row['firstVariant']]
        require(first['behaviorGroup'] == row['behaviorGroup'] and
                first['firstVariant'] == first['record'], row['record'])
print('Historical record types', Counter(x['basis'] for x in coverage))
print('Mapped requirements', len({r['requirement'] for r in coverage} - {''}), 'of', len(requirements))
print('Deferred headings', sum(not r['requirement'] for r in coverage))
print('Behavior groups by record type', Counter(r['basis'] for r in coverage
      if r['firstVariant'] == r['record']))
