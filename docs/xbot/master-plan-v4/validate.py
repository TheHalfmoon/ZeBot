"""Offline V4 document, baseline and graph checks. No product execution."""
import csv, hashlib, io, json, re, subprocess, sys
from graphlib import TopologicalSorter
from pathlib import Path
from urllib.parse import unquote, urlsplit

V=Path(__file__).resolve().parent
ROOT=V.parents[2]
E=ROOT/'docs/zebot/execution'
def check(condition,*message):
    if not condition:
        raise SystemExit('FAILED '+str(message))
def text(path):
    return (V/path).read_text(encoding='utf-8-sig')
def data(path):
    return json.loads(text(path))
def table(path):
    result=list(csv.DictReader(io.StringIO(text(path))))
    check(result and all(None not in r and None not in r.values() for r in result),path,'malformed')
    return result
def keyed(items,key='id'):
    out={r[key]:r for r in items}
    check(len(out)==len(items) and all(out),key,'unique',list(out)[:2])
    return out
def digest(t):
    return hashlib.sha256(json.dumps(t,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def git(*args):
    return subprocess.check_output(['git','-C',str(ROOT),*args])
b=data('BASELINE.json')
check(len(b['files'])==58 and len(set(b['files']))==58,'deliverables')
for name in b['files']:
    check((V/name).is_file() and len(text(name))>80,name)
w=keyed(data('WORK-ORDERS.json'))
c=keyed(data('ACCEPTANCE-SCENARIOS.json'))
r=keyed(table('REQUIREMENTS.csv'))
t=keyed(table('TRACEABILITY.csv'),'requirement')
s=keyed(table('SOURCE-REGISTRY.csv'))
l=keyed(table('SOURCE-LOCK.csv'))
m=keyed(table('COPY-FIRST-MATRIX.csv'))
h=keyed(table('COVERAGE.csv'),'record')
d=data('DEPENDENCIES.json')
ledger=data(E/'status.json')
supp=data(E/'supplemental-orders.json')
original={**ledger['orders'],**{u['id']:u for u in supp['orders']}}
expected=set(original)|{'X%02d'%n for n in range(1,20)}
check(set(w)==expected==set(d['requires'])==set(keyed(table('GAPS.csv'),'order')),'orders')
check(set(d['releaseConjunction'])=={'W29','X19'} and d['executionOwner']=='W05','owner or final gates')
check(len(r)==2266 and len(c)==547 and len(h)==10596 and len(s)==214 and len(w)==69,'counts')
check(len(table('ASSISTANTS.csv'))==43 and set(keyed(table('ASSISTANTS.csv')))==set(re.findall(r"brief\('([^']+)'",text(ROOT/'packages/report/templates.js'))),'templates')
check(len(table('PLATFORM-CAPABILITIES.csv'))==169 and len(table('SCREEN-INVENTORY.csv'))>=39,'surfaces')
check(len(set((p['platform'],p['operation']) for p in table('PLATFORM-CAPABILITIES.csv')))==169,'platform duplicate')
for p in table('PLATFORM-CAPABILITIES.csv'):
    check(p['classification'] in {'Fully supported','Supported with user interaction','Supported through official integration','Requires native permission','Requires managed-device configuration','Unsupported','Requires qualification'} and p['negative_test'] and p['fallback'] and p['reference'] and p['evidence_scope'],p)
for k,row in original.items():
    check(w[k]['state']==row['state'] and w[k]['requires']==row.get('dependencies',row.get('requires')),k,'ledger drift')
    if k in ledger['orders']:
        check(w[k]['testedCommit']==row['testedCommit'] and w[k]['receipts']==row['receipts'],k,'receipt drift')
check(ledger['program']['inProgress']==['W35'] and not ledger['program']['releaseQualified'],'release')
gate=data(E/'engineering-gates.json')['w02']
check(gate['provisionalSelection']=='A' and not gate['productionEligible'],'Gate A')
check(d['requires']=={k:u['requires'] for k,u in w.items()},'wrong edges')
order=list(TopologicalSorter(d['requires']).static_order())
check(order==d['topologicalOrder'] and set(order)==set(w),'invalid sequence')
for k,u in w.items():
    for field in 'title owner value baseline implementation sources target changes api scenarioRefs negative profile privacy platform verification requiredEvidence rollback completion estimate parallel external'.split():
        check(u.get(field),k,field)
    check(set(u['requires'])<=set(w) and set(u['scenarioRefs'])<=set(c),k,'dangling')
    check(set(u['unlocks'])=={z for z,q in w.items() if k in q['requires']},k,'reverse edges')
    check(u['sourceRevisions']=={a:s[a]['commit'] for a in u['sources']},k,'pins')
    if k.startswith('X'):
        check(u['state']=='proposed' and any('--test-concurrency=1' in a for a in u['verification']),k,'new scope')
check({'ZE12','ZE01','GL04','GL11','GL13'}<=set(w['X03']['sources']) and all('P6' in w[x]['profile'] for x in ['X03','X04']),'mixed routes')
for key,row in c.items():
    check(key in w[row['work']]['scenarioRefs'] and all(row.get(x) for x in ['given','when','then','forbid']),key)
    if key.startswith('V4-'):
        check(all(row.get(x) for x in ['recovery','privacy','profile','sources','evidence','implementation']) and set(row['sources'])<=set(s),key)
check(set(t)==set(r) and set(c)=={q['caseId'] for q in r.values()},'orphans')
for key,q in r.items():
    check(q['order'] in w and q['owner'] and q['caseId'] in c and set(q['sources'].split('|'))<=set(s),key)
    check([q[x] for x in ('order','owner','caseId','sources','disposition')]==[t[key][x] for x in ('order','owner','cases','sourceKeys','status')],key,'trace')
check(all('mandate/%02d'%i in r and 'V4-J%02d'%i in c for i in range(1,26)),'sections')
check(all('V4-D'+i in c for i in 'ABCDEFGH') and all('V4-NB%02d'%i in c for i in range(1,13)),'additional cases')
check(r['V4-NB12']['disposition']=='deferred' and all('request/'+str(i) in r for i in [1,2,3]),'mandate')
clauses=table('MANDATE-INDEX.csv')
check(len(clauses)==601 and all(q['requirement'] in r and q['order'] in w and (V/q['sectionDocument']).is_file() for q in clauses),'brief')
for key,q in h.items():
    check(q['v4Parent'] in r and set(q['order'].split('|'))<=set(w) and set(q['caseId'].split('|'))<=set(c),key)
check(set(keyed(table(E/'feature-parity.csv')))<=set(h),'legacy parity')
check(len(table(ROOT/'docs/zebot/master-plan-v2/CONNECTOR-MATRIX.csv'))==22446 and len(table(E/'nod-direct.csv'))==160,'connector scope')
baseline={'requirements':list(r.values())[:2054],'cases':list(c.values())[:483],'locks':list(l.values())[:118],'coverage':[{k:v for k,v in q.items() if k!='v4Parent'} for q in h.values()],'orderEdges':{k:w[k]['requires'] for k in original},'clauses':clauses}
for name,val in baseline.items():
    check(digest(val)==b['digests'][name],name,'historical content drift')
check(set(s)==set(l)==set(m),'registry')
check(b['baseline']=='85ae19ed3c205497ad185086beaf1124c8f1fe05','baseline')
for key,q in s.items():
    check(all(m[key].values()) and q['decision'] in {'COPY','EXTRACT','ADAPT','INTEGRATE','REFERENCE','REJECT','REIMPLEMENT GAP'},key,'matrix')
    check(all(m[key][f]==q[f] for f in m[key]),key,'reuse row')
    check(re.fullmatch('[0-9a-f]{40}',q['commit']) and all(re.fullmatch('[0-9a-f]{40}',x) for x in q['gitBlob'].split('|')),key,'object')
    check(q['repository']==l[key]['repo'] and all(q[f]==l[key][f] for f in ['commit','path','symbol','gitBlob']),key,'source conflict')
    if key.startswith('ZE'):
        raw=(ROOT/q['path']).read_bytes()
        check(any(hashlib.sha1(b'blob '+str(len(x)).encode()+b'\0'+x).hexdigest()==q['gitBlob'] for x in [raw,raw.replace(b'\r\n',b'\n')]),key,'baseline blob mismatch')
for i in range(3):
    check(all(s['F'+str(28+i)][f]==s['C'+str(25+i)][f] for f in ['commit','path','gitBlob']),'alias')
for q in table('COMPETITIVE-FEATURES.csv'):
    check(all(q.values()) and q['acceptanceScenario'] in c and q['engineeringDependency'] in w,q['id'])
for file in V.glob('*.md'):
    for target in re.findall(r'\]\(([^)]+)\)',text(file)):
        url=urlsplit(target)
        if url.scheme:
            check(url.scheme in ('http','https') and url.netloc,file.name,target)
        elif url.path:
            p=(V/unquote(url.path)).resolve()
            check(p.is_relative_to(ROOT) and p.exists(),file.name,target)
check('inactive' in text('IMPLEMENTATION-PROMPT.md').lower() and 'W05' in text('ARCHITECTURE.md'),'authority')
if '--git' in sys.argv:
    changes=git('diff','--name-only',b['baseline'],'HEAD').decode().splitlines()
    check(changes and all(p.startswith('docs/xbot/master-plan-v4/') for p in changes),'outside planning tree')
    check(not git('status','--porcelain','--untracked-files=no'),'dirty tracked paths')
print('PASS',len(w),'orders',len(c),'cases',len(r),'requirement links',len(s),'source rows',len(h),'coverage records. Planning checks only.')
