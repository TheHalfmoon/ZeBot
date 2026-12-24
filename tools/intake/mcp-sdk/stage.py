"""Fresh disposable SDK source checkout and no-script dependency staging."""
from concurrent.futures import ThreadPoolExecutor
import base64
import hashlib
from io import BytesIO
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tarfile
import tempfile
from urllib.request import urlopen

folder = Path(__file__).parent
source = runpy.run_path(str(folder / 'check.py'))
repo, destination = sys.argv[1:]
stage = Path(destination).resolve()
if stage.parent != Path(tempfile.gettempdir()).resolve() or not stage.name.startswith('ze-sdk-'):
    raise ValueError('use a fresh ze-sdk-* directory under TEMP')
lock = source['extract'](repo)
if lock != json.loads((folder / 'source-lock.json').read_text()):
    raise ValueError('SDK closure drift')
stage.mkdir()
modules = stage / 'node_modules'


def unpack(data, target):
    with tarfile.open(fileobj=BytesIO(data)) as tar:
        if any(not (entry.isdir() or entry.isfile()) for entry in tar):
            raise ValueError('non-file entry')
        tar.extractall(target, filter='data')


def install(item):
    key, record = item
    name, version = key.split('(')[0].rsplit('@', 1)
    url = 'https://registry.npmjs.org/' + name + '/-/' + name.split('/')[-1] + '-' + version + '.tgz'
    with urlopen(url, timeout=45) as response:
        if response.url != url:
            raise ValueError('unexpected redirect')
        data = response.read(16 * 1024 * 1024)
    if hashlib.sha512(data).digest() != base64.b64decode(record['integrity'][7:]):
        raise ValueError('archive digest ' + key)
    temp = Path(tempfile.mkdtemp(dir=stage))
    unpack(data, temp)
    pkg = temp / 'package'
    meta = json.loads((pkg / 'package.json').read_text(encoding='utf8'))
    if (meta['name'], meta['version']) != (name, version):
        raise ValueError(key)
    if {'preinstall', 'install', 'postinstall'} & meta.get('scripts', {}).keys() or (pkg / 'binding.gyp').exists():
        raise ValueError('installation hook ' + key)
    path = modules / name
    path.parent.mkdir(parents=True, exist_ok=True)
    pkg.rename(path)
    return name, meta.get('license')


with ThreadPoolExecutor(max_workers=4) as workers:
    for name, license_id in workers.map(install, lock['packages'].items()):
        print(name, license_id)

paths = ['packages/' + p + '/src' for p in ('client', 'server', 'core', 'core-internal')]
archive = subprocess.check_output(['git', '--no-replace-objects', '-C', repo, 'archive',
                                   '--format=tar', lock['commit'], 'LICENSE', *paths])
unpack(archive, stage)
print('Source and verified dependencies staged in', stage)
