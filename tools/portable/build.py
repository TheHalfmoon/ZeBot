"""Local Windows x64 W06 development folder. No downloads, package scripts or release."""
from concurrent.futures import ThreadPoolExecutor
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
import zipfile

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = Path(os.environ.get('ZEBOT_BUILD_ROOT', 'D:/ZeBot-Astra/builds'))
ZIP = Path(tempfile.gettempdir()) / 'zebot-w02-runtime/electron-win32-x64.zip'
NODE = Path('D:/zain-build/tools/node-v26.12.1-win-x64/node-v26.12.1-win-x64/node.exe')
# W02-UI.md release checksum and packages/report/desktop.mjs executable pin.
ARCHIVE = '5099bdc11c6a78edff35851491c1f8228a1c2e844e1b376eee219402c42c6011'
EXECUTABLE = '1b351de25beb14676416a83b93a685dc52d2eb1a8f71e8290ebbecdb9e029778'
VERSION = '0.14.60-dev'
DEPENDENCIES = [
    'packages/shares/index.ts', 'packages/shares/README.md',
    'apps/artifacts/index.ts', 'apps/artifacts/README.md',
    'packages/workflows/index.ts', 'packages/workflows/README.md',
    'packages/teach/index.ts', 'packages/teach/draft.ts', 'packages/teach/skills.ts', 'packages/teach/README.md',
    'packages/teach/FreeComputerUse-LICENSE.txt', 'packages/teach/Bostan-LICENSE.txt',
    'apps/skills/index.ts', 'apps/skills/README.md', 'apps/skills/Hermes-LICENSE.txt',
    'packages/schedules/index.ts', 'packages/schedules/v4-autopilot.ts', 'packages/schedules/README.md',
    'packages/speech/preview.ts', 'packages/speech/eval.ts', 'packages/speech/README.md',
    'packages/speech/Wispral-LICENSE.txt', 'packages/speech/Wispral-NOTICE.txt',
    'packages/briefing/delta.ts',
    'packages/research/index.ts', 'packages/research/README.md',
    'packages/research/Gomri-LICENSE.txt', 'packages/research/Gomri-NOTICE.txt', 'packages/build-bridge/Ascout-LICENSE.txt',
    'packages/build-bridge/handoff.ts',
    'packages/voice/v4-amend.ts',
    'packages/memory/privacy-center.ts',
    'packages/catalog/index.ts', 'packages/catalog/census.ts',
    'packages/issuer-sandbox/index.ts',
    'labs/wallet/index.ts', 'labs/wallet/ledger.ts',
    *('packages/devices/' + name for name in (
        'index.ts', 'simulator.ts', 'preview.ts', 'board.ts', 'mobile-pairing.ts', 'package.json', 'README.md')),
    'packages/mcp/session.mjs', 'packages/mcp/desktop.mjs', 'packages/mcp/report-peer.mjs', 'packages/mcp/sources.mjs',
    'packages/mcp/README.md', 'tools/intake/mcp-sdk/source-lock.json',
    'apps/shell/chat.mjs', 'apps/shell/controller.mjs', 'apps/shell/chat-worker.mjs', 'apps/shell/v4-runtime.mjs', 'apps/shell/browser.ts',
    'apps/connections/handoff.ts', 'apps/connections/organization.ts', 'apps/connections/local-oauth-fixture.mjs',
    'packages/providers/routes.ts', 'packages/providers/probe.ts', 'packages/providers/stream.ts',
    'packages/fencing/anchor.ts',
    *('packages/memory/' + name for name in (
        'desktop.mjs', 'windows.ts', 'index.ts', 'indexer.ts', 'erase.ts', 'seal.ts',
        'package.json', 'NOD-LICENSE.txt', 'NOD-NOTICE.txt', 'PROVENANCE.md')),
    *('packages/teams/' + name for name in (
        'accounts.mjs', 'account-smoke.mjs', 'index.ts', 'providers.ts', 'queue.ts', 'preferences.ts', 'roles.ts', 'role-drafts.ts', 'room-migration.ts', 'council.ts',
        'T3-Code-LICENSE.txt', 'README.md')),
    'packages/teams/modes.mjs', 'packages/teams/desktop.mjs', 'packages/teams/rosters.mjs', 'packages/teams/reserve.ts', 'packages/teams/package.json',
    'packages/report/templates.js', 'packages/report/templates.css', 'packages/report/planner.js',
    'packages/report/calculate.js', 'packages/report/verify.js', 'packages/teams/messages.mjs',
    'packages/report/studio.css', 'packages/report/studio.js', 'packages/report/browser.js', 'packages/report/documents.js',
    'packages/release/v4-readiness.ts',
    'packages/report/documents.mjs', 'packages/report/pdf-reader.mjs', 'packages/report/extensions.cjs',
    'packages/teams/local.mjs', 'packages/report/chat-host.cjs', 'packages/report/xbrowser-host.cjs', 'packages/report/transfer.cjs', 'packages/report/chat-smoke.cjs', 'packages/report/v4-smoke.cjs',
    'packages/voice/dictation.ps1', 'packages/voice/dictation.cjs', 'packages/voice/README.md',
    'packages/report/chat.css', 'packages/report/chat.js',
    'apps/shell/index.ts', 'apps/shell/README.md', 'packages/report/thread.ts',
    'apps/inbox/index.ts', 'apps/inbox/report.ts',
    *('apps/owner/' + name for name in (
        'consumer.ts', 'features.generated.ts', 'index.ts', 'package.json', 'reader.ts',
        'store.ts', 'v4.ts', 'migrations/001.sql', 'migrations/002.sql', 'notices/T3-Code-LICENSE.txt')),
    *('packages/report/' + name for name in (
        'README.md', 'bridge.cjs', 'cli.ts', 'desktop.mjs', 'durable.ts', 'index.ts',
        'intent.cjs', 'package.json', 'preload.cjs', 'reader.ts', 'report.css',
        'report.html', 'report.js', 'select.ts', 'window.cjs', 'worker.mjs')),
    *('packages/policy/' + name for name in (
        'grants.ts', 'index.ts', 'keyring.ts', 'package.json', 'session.ts', 'timezone.ts')),
    'packages/contracts/index.ts', 'packages/contracts/wire.ts', 'packages/contracts/v4.ts',
    'packages/contracts/package.json', 'packages/contracts/v1.schema.json',
    'tools/intake/compose.ts', 'tools/intake/closure.ts',
    'tools/intake/notice-check.ts', 'tools/intake/toolchains.json',
    'fixtures/report-01.json', 'fixtures/report-02.json', 'fixtures/report-03.json',
    'labs/owner-spike/ui/notices/OpenWorker-LICENSE.txt',
    'labs/owner-spike/ui/notices/Electron-LICENSE.txt',
    'labs/owner-spike/notices/Effect-LICENSE.txt', 'labs/owner-spike/notices/T3-Code-LICENSE.txt',
    'tools/portable/bootstrap.cjs', 'tools/portable/README.md', 'docs/zebot/execution/W02-UI.md',
]


def git(*args):
    return subprocess.check_output(['git', '-C', ROOT, *args])


def checksum(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def put(path, data):
    path.write_text(json.dumps(data, indent=2, sort_keys=True) + '\n', encoding='utf-8')


def sources(app, revision, preview, brand='zebot'):
    # Git's object store supplies committed bytes, including fixture line endings.
    if not preview:
        if git('status', '--porcelain', '--', 'tools/portable/build.py', *DEPENDENCIES):
            raise ValueError('Commit or reconcile changed build inputs first. Use --preview for local checks.')
        archive = git('archive', '--format=zip', revision, '--', *DEPENDENCIES)
        with zipfile.ZipFile(io.BytesIO(archive)) as source:
            if {x.filename for x in source.infolist() if not x.is_dir()} != set(DEPENDENCIES):
                raise ValueError('Package inputs differ from the reviewed source list')
            source.extractall(app)
    else:
        for name in DEPENDENCIES:
            src = ROOT / name
            if src.is_symlink() or not src.resolve().is_relative_to(ROOT) or not src.is_file():
                raise ValueError(name)
            (app / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, app / name)
    # Only reviewed local workspace edges. Node refuses direct TS under node_modules.
    features = app / 'apps/owner/features.generated.ts'
    imports = features.read_text(encoding='utf-8')
    for package in ('contracts', 'policy'):
        edge = f'"@zebot/{package}"'
        if imports.count(edge) != 1:
            raise ValueError('Unrecognized feature composition')
        imports = imports.replace(edge, f'"../../packages/{package}/index.ts"')
    if '@zebot/' in imports:
        raise ValueError('Unexpected workspace dependency')
    features.write_text(imports, encoding='utf-8', newline='\n')
    shutil.copyfile(app / 'tools/portable/bootstrap.cjs', app / 'bootstrap.cjs')
    is_xbot = (brand == 'xbot')
    put(app / 'package.json', dict(
        name='xbot-dev' if is_xbot else 'zebot-dev',
        productName='XBot' if is_xbot else 'ZeBot Development',
        version=VERSION, main='bootstrap.cjs', private=True, type='module'))
    if is_xbot:
        put(app / 'brand.json', dict(brand='XBot', title='XBot', appDataDir='XBot', walletLabel='Wallet', version=VERSION, revision=revision))


@contextmanager
def smoke_directory():
    parent = Path(tempfile.gettempdir()).resolve(strict=True)
    directory = Path(tempfile.mkdtemp(prefix='ze-portable-smoke-', dir=parent))
    created = directory.lstat()
    try:
        yield str(directory)
    finally:
        # Electron can retain Windows handles after its main process exits.
        # Never let a busy temp file replace the actual smoke result.
        for attempt in range(40):
            try:
                current = directory.lstat()
                if (directory.parent != parent or directory.resolve(strict=True) != directory
                        or not os.path.samestat(created, current)
                        or getattr(current, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
                    print(f'WARNING: Smoke directory identity changed. Left untouched: {directory}', file=sys.stderr)
                    break
                shutil.rmtree(directory)
                break
            except OSError as error:
                if isinstance(error, FileNotFoundError) and not os.path.lexists(directory):
                    break
                if attempt == 39 or not (isinstance(error, PermissionError)
                                         or getattr(error, 'winerror', None) in (5, 32, 33, 145)):
                    print(f'WARNING: Retained smoke directory {directory}: {error}', file=sys.stderr)
                    break
                time.sleep(0.25)


def package_sdk(destination):
    # W13 stage.py and emit.mjs output. Reject altered stage bytes before launching.
    source = Path(os.environ['ZEBOT_MCP_STAGE']).resolve(strict=True)
    paths = [source / 'LICENSE', *(source / 'node_modules').rglob('*')]
    def copy(path):
        if path.lstat().st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            raise ValueError('SDK link')
        if not path.is_file():
            return None
        name = path.relative_to(source).as_posix()
        target = destination / name
        target.parent.mkdir(parents=True, exist_ok=True)
        data = path.read_bytes()
        target.write_bytes(data)
        return name, hashlib.sha256(data).hexdigest()
    with ThreadPoolExecutor(max_workers=8) as workers:
        hashes = dict(item for item in workers.map(copy, paths) if item)
    tree = ''.join(f'{hashes[k]} {k}\n' for k in sorted(hashes))
    if hashlib.sha256(tree.encode()).hexdigest() != '17f6e0724844008e64eb143ee05af096ef1e12c7d11f52acfb9b6daeaf55d498':
        raise ValueError('Unexpected W13 SDK tree')


def build(preview, brand='zebot'):
    if sys.platform != 'win32':
        raise ValueError('Windows x64 required')
    if brand not in ('zebot', 'xbot'):
        raise ValueError('Unsupported brand')
    revision = git('rev-parse', 'HEAD').decode().strip()
    archive = ZIP.read_bytes()
    if hashlib.sha256(archive).hexdigest() != ARCHIVE:
        raise ValueError('W02 ZIP mismatch')
    OUTPUT.mkdir(parents=True, exist_ok=True)
    label = 'preview' if preview else 'portable'
    brand_prefix = 'XBot' if brand == 'xbot' else 'ZeBot'
    folder = Path(tempfile.mkdtemp(prefix=f'{brand_prefix}-{VERSION}-{label}-{revision[:8]}-', dir=OUTPUT))
    print('Assembling', folder, flush=True)
    with zipfile.ZipFile(io.BytesIO(archive)) as electron:
        for entry in electron.infolist():
            if entry.filename != 'resources/default_app.asar':
                electron.extract(entry, folder)
    exe = folder / f'{brand_prefix}.exe'
    (folder / 'electron.exe').rename(exe)
    if checksum(exe) != EXECUTABLE:
        raise ValueError('W02 executable mismatch')
    app = folder / 'resources/app'
    app.mkdir(parents=True)
    sources(app, revision, preview, brand=brand)
    package_sdk(folder / 'resources/mcp')
    config = json.loads((app / 'tools/intake/toolchains.json').read_text())
    if config['personalData']['enabled'] is not False:
        raise ValueError('Development profile must stay synthetic')
    node = folder / 'resources/node'
    node.mkdir()
    for name in ('node.exe', 'LICENSE'):
        shutil.copyfile(NODE.parent / name, node / name)
    if checksum(node / 'node.exe') != config['node']['win32']:
        raise ValueError('W01 Node mismatch')
    if checksum(node / 'LICENSE') != 'cbc91dba25c546898544155e1c0fce897f00e3f1df0afc795b8da891d38f92d9':
        raise ValueError('Node license mismatch')
    shutil.copyfile(app / 'tools/portable/README.md', folder / 'README.md')
    env = os.environ.copy()
    for key in ('NODE_PATH', 'NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE', 'ZEBOT_REPORT_NODE'):
        env.pop(key, None)
    evidence = folder / 'evidence'
    evidence.mkdir()
    env['ZEBOT_REPORT_EVIDENCE'] = str(evidence)
    with smoke_directory() as temp:
        env.update(TEMP=temp, TMP=temp, APPDATA=temp, LOCALAPPDATA=temp)
        # Electron helpers may outlive the main process and retain inherited pipes.
        # Wait for the tested executable, then inspect its bounded local log.
        with tempfile.TemporaryFile(mode='w+b', dir=temp) as log:
            run = subprocess.run([exe, '--smoke'], cwd=temp, env=env, timeout=260,
                                 stdout=log, stderr=subprocess.STDOUT,
                                 creationflags=subprocess.CREATE_NO_WINDOW)
            log.seek(max(0, os.fstat(log.fileno()).st_size - 65536))
            output = log.read(65536)
    if run.returncode or b'W06 desktop smoke true' not in output:
        raise ValueError(f'Unexpected smoke result {run.returncode}. {output[-1000:]!r}')
    for name in ('start.png', 'actions.png', 'tasks.png', 'history.png', 'history-ar.png', 'paused.png', 'decision.png', 'preview.png', 'verified.png', 'arabic.png', 'desktop.json'):
        if not (evidence / name).stat().st_size:
            raise ValueError('Missing smoke artifact ' + name)
    (folder / 'smoke.txt').write_text('W06 desktop smoke true\n', encoding='utf-8')
    paths = [f for f in sorted(folder.rglob('*')) if f.is_file()]
    with ThreadPoolExecutor(max_workers=8) as workers:
        files = dict(zip((f.relative_to(folder).as_posix() for f in paths), workers.map(checksum, paths), strict=True))
    put(folder / 'manifest.json', dict(version=VERSION, brand=brand_prefix, mode=label, revision=revision, dirtyPreview=preview,
        smoke='passed', platform='win32-x64', node=config['node']['version'], electron='44.10.1',
        electronZipSha256=ARCHIVE, sha256=files))
    print('Verified', exe, revision, len(files), 'files', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--preview', action='store_true', help='Test uncommitted local source, flagged in manifest')
    parser.add_argument('--brand', choices=('zebot', 'xbot'), default='zebot', help='Package brand identity (default: zebot)')
    args = parser.parse_args()
    build(args.preview, brand=args.brand)
