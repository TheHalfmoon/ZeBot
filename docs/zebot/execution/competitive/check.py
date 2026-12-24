"""Offline integrity check for the comparison extension. No provider calls."""
import argparse
import csv
from datetime import date
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
EXECUTION = HERE.parent
PLAN = EXECUTION.parent / 'master-plan-v2'
NAMES = set('''Grok|Grok Bot|Grok multi-agent research|Grok Build|Orca|Orca Bots|Hermes Agent|Hermes Phone|Nod|Dots|Duet|OpenBot|OpenWorker|NuboBot|OpenClaw|NanoClaw|ChatGPT|Claude|Claude Cowork|Gemini|Perplexity|Manus|Genspark|Kimi|DeepSeek|Copilot|Lindy|Relevance AI|CrewAI|AutoGen|LangGraph|n8n|Activepieces|Composio|PocketPal AI|Karpathy AutoResearch|Karpathy LLM Council|Google ADK'''.split('|'))


def rows(path):
    with path.open(encoding='utf-8-sig', newline='') as source:
        yield from csv.DictReader(source)


def check(condition, detail):
    if not condition:
        raise ValueError(detail)


def validate():
    orders = json.loads((EXECUTION / 'status.json').read_text(encoding='utf-8'))['orders']
    prior = {r['id'] for path in (EXECUTION / 'feature-parity.csv',
             EXECUTION / 'NUBOBOT-PARITY.csv', PLAN / 'SOURCE-MANIFEST.csv') for r in rows(path)}
    sources = {}
    for source in rows(HERE / 'sources.csv'):
        url = source['evidence_url']
        key = (url, date.fromisoformat(source['checked_utc']))
        check(key not in sources and url.startswith('https://'), key)
        check(re.fullmatch('[a-f0-9]{64}', source['sha256']), key)
        rev = source['revision']
        if rev:
            check(re.fullmatch('[a-f0-9]{40}|[0-9]{4}-[0-9]{2}-[0-9]{2}', rev), key)
            check(rev in source['source_reference'] or '/releases/tag/' in url, key)
        sources[key] = source
    for (_, checked), source in sources.items():
        ref = source['source_reference']
        if ref:
            linked = sources.get((ref, checked))
            check(linked and linked['http'] == '200' and linked['revision'] == source['revision'], ref)
    registry = list(rows(HERE / 'capabilities.csv'))
    check({'platform', 'account_tier', 'baseline'} <= registry[0].keys(), 'Comparison scope')
    ids, features = set(), set()
    for row in registry:
        code = row['id']
        check(re.fullmatch('CI[0-9]{3,}', code) and code not in ids, code)
        ids.add(code)
        for field, value in row.items():
            check(field and (value or field in ('prior_refs', 'source_revision')), (code, field))
        pair = (row['competitor'].casefold(), row['feature'].casefold())
        check(pair not in features, pair)
        features.add(pair)
        source = sources[(row['evidence_url'], date.fromisoformat(row['evidence_date']))]
        check(source['http'] == '200' and source['scope'] == 'primary', code)
        check(source['revision'] == row['source_revision'], code)
        check(row['evidence_type'] in {'code', 'docs', 'candidate', 'readme', 'release',
                                       'claim', 'engineering', 'spec'}, code)
        check(set(row['work_orders'].split()) <= orders.keys(), code)
        check(set(row['prior_refs'].split()) <= prior, code)
        proof = row['qualification_evidence']
        check(proof == 'Pending' or (HERE / proof).is_file(), (code, proof))
        check(row['status'] in {'partial baseline', 'open', 'identity unresolved'}, code)
    missing = NAMES - {r['competitor'] for r in registry}
    check(not missing, missing)
    return registry


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('filter', nargs='?', help='Substring in any field, e.g. council or W11')
    query = parser.parse_args().filter
    comparisons = validate()
    print(len(comparisons), 'comparisons across', len({r['capability'] for r in comparisons}),
          'capability groups. Offline checks only.')
    if query:
        for item in comparisons:
            if query.casefold() in ' '.join(item.values()).casefold():
                print(item['id'], item['competitor'], item['feature'], item['work_orders'])
                print(' ', item['acceptance_scenario'])
                print(' ', item['evidence_url'])
