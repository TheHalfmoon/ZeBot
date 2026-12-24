"""Reconcile the recorded W02 observer data. Run after the lab, never as a grader of a real machine."""
import collections
import csv
import hashlib
import json
import math
from pathlib import Path
from statistics import median

base = Path(__file__).resolve().parent
repo = base.parents[2]
lab = repo / 'labs/owner-spike'
def load(path):
    return json.loads(path.read_text(encoding='utf-8'))

def check(condition, reason):
    if not condition:
        raise ValueError(reason)

record = load(base / 'W02.json')
config = load(repo / 'fixtures/W02.json')
decision = load(base / 'base-decision.json')
orders = load(base / 'status.json')['orders']
check(orders['W02']['testedCommit'] == record['commit'], 'revision drift')
digest = hashlib.sha256()
names = sorted(p.name for p in lab.iterdir() if p.suffix in {'.ts', '.json'})
# W05 adds the apps/owner workspace importer to pnpm-lock.yaml. Remove only that
# exact addition, and only when the remaining bytes match the lockfile pinned
# before W05. Any other lockfile change still counts as harness drift.
lock_bytes = (repo / 'pnpm-lock.yaml').read_bytes()
historical_lock = '92ad43662324569fa9f8f6f0f525b327eee53d66e91df7164402b8719220e6be'
if hashlib.sha256(lock_bytes).hexdigest() != historical_lock:
    w05_lock_additions = [
        b"\n  apps/owner:\n    dependencies:\n      '@zebot/contracts':\n        specifier: workspace:*\n"
        b"        version: link:../../packages/contracts\n      '@zebot/policy':\n        specifier: workspace:*\n"
        b"        version: link:../../packages/policy\n",
        b"\n  packages/contracts: {}\n\n  packages/policy: {}\n",
    ]
    restored = lock_bytes
    # Reverse only the seven dependency-free synthetic workspace entries.
    # Any other change must still match the original harness digest below.
    for package in ('build-bridge','devices', 'fencing', 'memory','providers', 'report', 'teams'):
        restored = restored.replace(f"\n  packages/{package}: {{}}\n".encode(), b'', 1)
    for addition in w05_lock_additions:
        if addition in restored:
            restored = restored.replace(addition, b'', 1)
    if hashlib.sha256(restored).hexdigest() == historical_lock:
        lock_bytes = restored
for name in names + ['../../fixtures/report-01.json', '../../fixtures/W02.json', '../../pnpm-lock.yaml']:
    digest.update((name + '\0').encode())
    digest.update(lock_bytes if name == '../../pnpm-lock.yaml' else (lab / name).read_bytes())
check(digest.hexdigest() == record['harness'], 'harness drift')
check(decision['host']['selected'] is None, 'historical host decision changed')
# Founder gate amendment of 21 December 2026: development qualification on the
# founder's physical Windows PC and MacBook may unlock W03 provisionally.
# Reference hardware qualification stays release blocking.
gates = load(base / 'engineering-gates.json')
w02 = gates['w02']
states = {'development-unqualified', 'development-qualified', 'provisionally-selected',
          'reference-hardware-qualified', 'production-eligible'}
check(set(gates['states']) == states, 'qualification states')
check(gates['tenEngineerDayLimit']['status'] == 'removed', 'effort amendment missing')
check(gates['hardware']['equivalenceClaimed'] is False, 'hardware equivalence claimed')
check(gates['graph']['release']['referenceHardwareReleaseBlocking'] is True and
      w02['referenceHardwareQualification'] in {'pending', 'qualified'}, 'reference release blocker')
check(w02['productionEligible'] is False, 'W02 cannot grant production eligibility')
check(w02['developmentState'] in states, 'development state')
selection = w02['provisionalSelection']
if selection is None:
    check(orders['W03']['state'] == 'blocked' and gates['graph']['W03']['state'] == 'blocked',
          'W03 unlocked without provisional selection')
    check(w02['developmentState'] != 'provisionally-selected', 'selection state without selection')
else:
    check(selection in {'A', 'B'}, 'only A and B can be selected')
    check(w02['developmentState'] == 'provisionally-selected', 'selection without provisional state')
    records = {r['candidate']: r for r in w02['qualificationRecords']}
    if w02.get('selectionBasis') == 'Gate A':
        # Founder gate correction of 21 December 2026: Gate A selects the
        # provisional foundation. Only the selected candidate must pass Gate A.
        # Both candidates must be compared and every failed result is preserved.
        # Gates B and C stay pending, and the signed formal verdict belongs to them.
        check(gates['gateCorrection']['document'] == 'GATE-CORRECTION.md' and
              (base / 'GATE-CORRECTION.md').is_file(), 'gate correction record missing')
        for candidate in 'AB':
            check(candidate in records, 'candidate ' + candidate + ' was not compared')
        gate_a = gates['gates']['A']
        check(gate_a['status'] == 'passed' and gate_a['selectedCandidate'] == selection, 'Gate A selection drift')
        path = base / gate_a['result']
        check(path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == gate_a['resultSha256'],
              'Gate A result digest')
        result = load(path)
        chosen = {c['candidate']: c for c in result['candidates']}
        check(result['selection']['selected'] == selection, 'Gate A result selects another candidate')
        check(sorted(r['candidate'] for r in result['selection']['preservedResults']) == ['A', 'B'],
              'failed results not preserved')
        picked = chosen[selection]
        check(picked['passed'] is True and not picked['reasons'] and picked['rejectedForSafety'] is False and
              picked['independentReviewVerified'] is True, 'selected candidate did not pass Gate A')
        check(all(picked['requirements'].values()) and len(picked['requirements']) == 12,
              'selected candidate misses a Gate A requirement')
        for candidate in 'AB':
            check(records[candidate]['gateAPassed'] == chosen[candidate]['passed'],
                  'qualification record differs from Gate A result ' + candidate)
            check(records[candidate]['sha256'] == gate_a['resultSha256'], 'qualification record digest ' + candidate)
        review_path = base / gate_a['independentReview']
        check(review_path.is_file() and hashlib.sha256(review_path.read_bytes()).hexdigest() ==
              gate_a['independentReviewSha256'], 'independent review digest')
        review = load(review_path)
        manifest = base / f"W02-gate-a-evidence/{selection}/win32/evidence-manifest.json"
        producer = load(manifest)['producer']
        check(review['independent'] is True and review['decision'] == 'pass' and
              review['reviewer'].strip().lower() != producer.strip().lower() and
              selection in review['candidatesReviewed'] and review['unresolvedCriticalFindings'] == [] and
              review['harness'] == record['harness'] and
              review['evidenceManifests'][selection] == hashlib.sha256(manifest.read_bytes()).hexdigest(),
              'independent review of critical correctness is missing or invalid')
        check(gates['gates']['B']['status'] == 'pending' and gates['gates']['C']['status'] == 'pending' and
              gates['gates']['C']['releaseBlocking'] is True, 'Gate B or Gate C obligation dropped')
        check(gates['formalPerformanceObligations']['preserved'] is True and
              gates['formalPerformanceObligations']['thresholds']['warmLaunchP95Ms'] == 600 and
              gates['formalPerformanceObligations']['thresholds']['coldLaunchP95Ms'] == 3000,
              'formal performance thresholds changed')
        check(gates['graph']['W03']['state'] in {'eligible', 'verified-synthetic'}, 'W03 not eligible after Gate A')
        if gates['graph']['W03']['state'] == 'verified-synthetic':
            w03_review = load(base / gates['graph']['W03']['independentReview'])
            check(w03_review['order'] == 'W03' and w03_review['decision'] == 'pass' and
                  w03_review['unresolvedCriticalFindings'] == [] and
                  'independent review session' in w03_review['reviewer'],
                  'W03 independent review missing or not passing')
            for receipt in orders['W03']['receipts']:
                check((base / receipt).is_file(), 'W03 receipt missing ' + receipt)
    else:
        for candidate in 'AB':
            record = records.get(candidate)
            check(record is not None, 'missing qualification record ' + candidate)
            check(record['developmentQualified'] is True and record['approvalVerified'] is True,
                  'development qualification or independent approval missing for ' + candidate)
            path = base / record['result']
            check(path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == record['sha256'],
                  'qualification record digest ' + candidate)
            result = load(path)
            check(result['developmentQualified'] is True and result['approvalVerified'] is True and
                  result['candidate'] == candidate and not result['reasons'], 'qualification result ' + candidate)
    check(gates['graph']['W03']['state'] == orders['W03']['state'], 'W03 graph drift')
    check(gates['graph']['W04']['state'] == orders['W04']['state'], 'W04 graph drift')
    if gates['graph']['W04']['state'] == 'verified-synthetic':
        w04_review = load(base / gates['graph']['W04']['independentReview'])
        check(w04_review['order'] == 'W04' and w04_review['decision'] == 'pass' and
              w04_review['unresolvedCriticalFindings'] == [] and
              'independent review session' in w04_review['reviewer'],
              'W04 independent review missing or not passing')
        for receipt in orders['W04']['receipts']:
            check((base / receipt).is_file(), 'W04 receipt missing ' + receipt)
        check(gates['graph']['W05']['state'] == orders['W05']['state'] and
              orders['W05']['state'] in {'eligible', 'verified-synthetic'}, 'W05 not eligible after W04')
    else:
        check(orders['W05']['state'] == 'blocked', 'W05 eligible before W04 verification')
for nb, status in gates['nubobot']['rows'].items():
    check(status in {'unverified', 'deferred-owner-decision'}, 'NuboBot row promoted ' + nb)
check(gates['nubobot']['delivered'] == [], 'NuboBot delivery claimed')
with (base / 'NUBOBOT-PARITY.csv').open(encoding='utf-8-sig', newline='') as stream:
    published = {row['id']: row['status'] for row in csv.DictReader(stream)}
check(published == gates['nubobot']['rows'], 'NuboBot rows differ from published parity')
check(sorted(c['candidate'] for c in decision['host']['candidates']) == list('ABCD'), 'shortlist')
for host in 'CD':
    check(record['screens']['final-compare-' + host]['state'] == 'screen-rejected', host)

groups = collections.defaultdict(list)
with (base / 'W02-observations.csv').open(encoding='utf-8', newline='') as stream:
    for row in csv.DictReader(stream):
        if row['harness'] == record['harness']:
            groups[row['run'], row['host']].append(row)
expected = {(run, host) for host in 'AB' for run in ['final-' + host, 'final-compare', 'wsl']}
check(set(groups) == expected, 'missing or extra comparison')
for (run, host), data in sorted(groups.items()):
    check(collections.Counter(x['cut'] for x in data) == {k: config['repeats'] for k in config['cases']},
          'missing cut or repetition')
    summary, = [s for s in record['runs'] if s['host'] == host and s['run'] == run]
    check(collections.Counter(x['state'] for x in data) == summary['states'], 'state counts')
    for x in data:
        cut = x['cut']
        state = config['cases'][cut]
        sent = state in ['verified', 'rejected'] or cut in ['no-lookup', 'lost-result']
        check(x['platform'] == ('linux' if run == 'wsl' else 'win32'), 'platform')
        check(x['state'] == state and x['writers'] == '1' and x['bridgeLost'] == 'True', cut)
        check(x['viewsClosed'] == str(cut != 'before-decision'), 'view evidence')
        check(x['decisions'] == x['outbox'] == str(int(state != 'empty')), 'decision')
        check(int(x['spent']) == int(sent or cut == 'after-consume'), 'budget')
        check(int(x['attempts']) == int(sent), 'peer attempts')
        check(int(x['receipts']) == int(sent and cut != 'no-lookup'), 'receipt')
        check(int(x['replays']) == config['replays'] == 100, 'delivery count')
    for metric, values in summary['samples'].items():
        sample = sorted(float(x[metric]) for x in data if x[metric])
        check(values == dict(n=len(sample), min=sample[0], max=sample[-1],
                             median=round(median(sample), 3), p95=sample[math.ceil(.95*len(sample))-1]),
              'sample drift ' + metric)
print(f"{sum(map(len, groups.values()))} current cases across {len(groups)} runs. Physical P1 pending.")
