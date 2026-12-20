import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {blob,readOrdinary} from '../../tools/intake/notice-check.ts'

export function hermes(root=process.env.ZEBOT_SCREEN_C){
  if(!root)return {host:'C',state:'unmeasured',reason:'missing staged gateway'}
  for(const [path,expected] of Object.entries({
    'gateway/run.py':'88ab8b4a1e422a99da19ae2ab9c67acdd089ecb5',
    'gateway/run_bootstrap.py':'307c782086b0ead040866d5a1477d6d0117c4510',
    'gateway/run_sessions_only.py':'6e9a67e0b6b34d37aa8acb28ad1d8e312409c4bc',
    'gateway/cron_fire.py':'7388e4f8b51c6a7e25b514fba504c15b59a35410',
    'pyproject.toml':'4fa8171b35ab6df4bf1b89ac34653596e006e85d',
    'uv.lock':'f9522ce66bed2db2d0287423956ac7dbe3da898b'
  }))assert.equal(blob(readOrdinary(root,path)),expected,path)
  execFileSync('uv',['sync','--offline','--frozen','--no-install-project','--no-dev','--no-build','--no-editable'],{cwd:root})
  const python=join(root,'.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python')
  // Probe the actual mode switch. Never start a listener or attach a messaging profile.
  const probe=String.raw`
import ast, pathlib, runpy, types
def source(name):
    return pathlib.Path('gateway',name+'.py').read_text('utf-8')
mode=runpy.run_path('gateway/run_sessions_only.py')
runner=types.SimpleNamespace()
assert not mode['runner_sessions_only'](runner)
mode['apply_sessions_only'](runner,True)
assert mode['runner_sessions_only'](runner)
assert 'return await bootstrap(config, replace, verbosity, force, idle_exit, sessions_only)' in source('run')
bootstrap=source('run_bootstrap')
assert 'cron_thread = None if runner_sessions_only(runner)' in bootstrap
assert 'await _start_gateway_start_control_socket(runner)' in bootstrap
assert 'RUN_NOW_VERB: cron_run_now_verb(runner, _main_loop)' in bootstrap
fire=source('cron_fire')
assert 'return _profile_verb(runner, loop, _run_now)' in fire
for path in ['run','run_bootstrap','cron_fire']:
    ast.parse(source(path))
print('automatic-off manual-handler-retained')
`
  const result=execFileSync(python,['-I','-B','-c',probe],{cwd:root,encoding:'utf8'}).trim()
  assert.equal(result,'automatic-off manual-handler-retained')
  return {host:'C',state:'screen-rejected',reason:result,fullGatewayLaunched:false}
}
