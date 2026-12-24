"""Verify a trusted local Windows development package with a disposable profile."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile

folder = Path(sys.argv[1]).resolve(strict=True)
manifest = json.loads((folder / 'manifest.json').read_text())
if manifest['mode'] != 'portable' or manifest['dirtyPreview']:
    raise ValueError('Committed build required')
def verify(item):
    name, digest = item
    path = (folder / name).resolve(strict=True)
    if not path.is_relative_to(folder):
        raise ValueError(name)
    with path.open('rb') as data:
        if hashlib.file_digest(data, 'sha256').hexdigest() != digest:
            raise ValueError(name)
with ThreadPoolExecutor(max_workers=8) as workers:
    list(workers.map(verify, manifest['sha256'].items()))
token = secrets.token_hex(16)
temp = Path(tempfile.gettempdir()).resolve()
evidence = temp / ('ze-chat-' + token)
evidence.mkdir()
env = dict(os.environ, ZEBOT_CHAT_TEST=token, TEMP=str(temp), TMP=str(temp),
           APPDATA=str(evidence), LOCALAPPDATA=str(evidence))
for key in ('NODE_OPTIONS','NODE_PATH','ELECTRON_RUN_AS_NODE','ZEBOT_REPORT_NODE'):
    env.pop(key, None)
print('Verified', len(manifest['sha256']), manifest['revision'], evidence, flush=True)
phases = ('connections',) if '--connections' in sys.argv else ('first','reopen','connections','deleted','resume')
if '--document-recovery' in sys.argv:
    phases = ('document-pause', 'document-resume')
if '--partial-memory' in sys.argv or '--missing-memory' in sys.argv:
    # Adapt W12.desktop's data-only restore in a new disposable profile.
    # Run the exact packaged owner before Electron acquires the profile.
    phases = ('partial-memory',)
    fixture = """
import {openDesktopMemories} from './packages/memory/desktop.mjs'
import {mkdirSync,readFileSync,copyFileSync,writeFileSync,renameSync} from 'node:fs'
import {join} from 'node:path'
const base=process.env.APPDATA,root=join(base,'profile')
mkdirSync(root)
let store=openDesktopMemories(root)
const run=cmd=>store.run(cmd,'ze')
const add=text=>run({op:'add',scope:'bot',text}).items.at(-1)
const a=add('Old reminder'),b=add('Deleted reminder')
add('Current reminder')
store.close()
const name=readFileSync(join(root,'memory.active'),'utf8')
if(!/^memory-v2-[a-f0-9-]{36}$/.test(name))throw Error('Invalid disposable fixture')
const facts=join(root,name,'facts.sqlite'),prior=join(base,'prior.sqlite')
copyFileSync(facts,prior)
store=openDesktopMemories(root)
run({op:'edit',id:a.id,revision:1,text:'Updated reminder'})
writeFileSync(join(base,'memory-repair.json'),store.recoveryFile().data,{flag:'wx'})
run({op:'delete',id:b.id,revision:1})
store.close()
if(process.env.ZE_MISSING_MEMORY==='1')renameSync(facts,join(base,'missing.sqlite'))
else copyFileSync(prior,facts)
"""
    env['ZE_MISSING_MEMORY'] = '1' if '--missing-memory' in sys.argv else '0'
    subprocess.run([folder / 'resources/node/node.exe', '--input-type=module'], input=fixture.encode(),
                   cwd=folder / 'resources/app', env=env, check=True, timeout=120,
                   creationflags=subprocess.CREATE_NO_WINDOW)
for phase in phases:
    args = [folder / 'ZeBot.exe', '--chat-smoke']
    if phase != 'first':
        args.append('--' + phase)
    with (evidence / (phase + '.log')).open('wb') as log:
        result = subprocess.run(args, env=env, cwd=evidence, timeout=2100 if phase == "reopen" else 600,
                                stdout=log, stderr=subprocess.STDOUT,
                                creationflags=subprocess.CREATE_NO_WINDOW)
    receipt = evidence / ('chat-' + phase + '.json')
    if result.returncode or not receipt.exists() or not json.loads(receipt.read_text(encoding='utf8'))['completed']:
        raise ValueError(f'Failed {phase} verification, see {evidence}')
    print('Passed', phase, flush=True)
