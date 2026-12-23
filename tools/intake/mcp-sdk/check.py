"""Extract the production dependency graph without installing or executing SDK code."""
import argparse
import base64
import json
from pathlib import Path
import subprocess
import yaml

PIN = 'be37b5cdb5842d3ba256162956489f1fdc06ab3a'
SOURCE = {
    'LICENSE': '4a93985763241755401a10678395303de4e720ba',
    'pnpm-lock.yaml': '7d51cea89a3d1a752cf7f89132239f1978a288fa',
    'pnpm-workspace.yaml': 'ecfecb02abb040c6ce1bc70107fb3db7731ba36e',
    'packages/client': '4fec18d2eb4c7a6842595e0204a021f4717df216',
    'packages/core-internal': 'f526d24b7b32ba51bfb96fab7180be27b50f1ae2',
    'packages/core': '4fd12e739c3e86c02c7b68b311fa6daaf1c2dc92',
    'packages/server': '2379578a6cf0b6a7da5d002e3254199c780fafaf',
    'packages/client/src/client/client.ts': 'f8956c0efa98c2af40471a5b33693c1f1323472b',
    'packages/server/src/server/server.ts': '05c977f017907ec5f5da59b94da4b0b7f2d97423'
}


def extract(repository):
    def git(*args):
        return subprocess.check_output(['git', '--no-replace-objects', '-C', repository, *args])

    for path, oid in SOURCE.items():
        if git('rev-parse', '--verify', PIN + ':' + path).decode().strip() != oid:
            raise ValueError(path)
    lock = yaml.safe_load(git('cat-file', 'blob', SOURCE['pnpm-lock.yaml']))
    packages = {}

    def visit(name, version):
        if version == 'link:../core' and name == '@modelcontextprotocol/core':
            return 'packages/core'
        key = name + '@' + version
        if key in packages:
            return key
        data = lock['packages'][key.split('(')[0]]
        sri = data['resolution']['integrity']
        if not sri.startswith('sha512-') or len(base64.b64decode(sri[7:], validate=True)) != 64:
            raise ValueError(key)
        snapshot = lock['snapshots'][key]
        if data.get('requiresBuild'):
            raise ValueError('additional review required for ' + key)
        packages[key] = {'integrity': sri}
        packages[key]['needs'] = sorted(visit(n, v) for n, v in (snapshot.get('dependencies', {}) | snapshot.get('optionalDependencies', {})).items())
        return key

    roots = {}
    for unit in ('client', 'core', 'core-internal', 'server'):
        path = 'packages/' + unit
        deps = lock['importers'][path]['dependencies']
        manifest = json.loads(git('cat-file', 'blob', PIN + ':' + path + '/package.json'))
        if manifest['dependencies'] != {n: d['specifier'] for n, d in deps.items()}:
            raise ValueError('manifest mismatch in ' + path)
        roots[path] = sorted(visit(n, d['version']) for n, d in deps.items())
    peers = lock['importers']['packages/core-internal']['devDependencies']
    roots['node-validator'] = [visit(name, peers[name]['version']) for name in ('ajv', 'ajv-formats')]
    return dict(commit=PIN, sources=SOURCE, roots=roots, packages=packages, admission='source-only')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('repository')
    parser.add_argument('--print', action='store_true')
    args = parser.parse_args()
    result = extract(args.repository)
    if args.print:
        print(json.dumps(result, indent=2, sort_keys=True))
    elif result != json.loads(Path(__file__).with_name('source-lock.json').read_text()):
        raise ValueError('SDK closure drift')
    else:
        print('Verified source trees and', len(result['packages']), 'locked external dependencies')
