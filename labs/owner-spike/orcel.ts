import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {blob,readOrdinary} from '../../tools/intake/notice-check.ts'

export function orcel(root=process.env.ZEBOT_SCREEN_D){
  if(!root)return {host:'D',state:'unmeasured',reason:'missing staged JobStore'}
  const file='crates/orcel-jobs/src/lib.rs'
  for(const [path,expected] of Object.entries({
    [file]:'3abf0ce2a627941716053beeb9ecabf8129210b8',
    'Cargo.lock':'915f32cdaec4c3ffb752c0c3f5a65661ec3db2d3',
    'crates/orcel-jobs/Cargo.toml':'0ab7727107dce82bb2242d77445ed4f989d1dc24',
    'crates/orcel-jobs/tests/durable_jobs.rs':'bc753e3d09694bb3b3d5590c984b539b154b84b1'
  }))assert.equal(blob(readOrdinary(root,path)),expected,path)
  assert.match(execFileSync('rustc',['--version'],{cwd:root,encoding:'utf8'}),/^rustc 1\.97\.1 /)
  const test=execFileSync('cargo',['test','--locked','--offline','-p','orcel-jobs','--test','durable_jobs'],
    {cwd:root,encoding:'utf8',timeout:180000})
  assert.match(test,/3 passed; 0 failed; 0 ignored/)
  const source=readOrdinary(root,file).toString()
  assert.match(source,/fn persist_and_apply[\s\S]*?append_shared\(&self\.path, &line, JOURNAL_LOCK_WAIT\)\?;\s+self\.apply_event\(event\)/)
  return {host:'D',state:'screen-rejected',durabilityTests:3,
    reason:'Independent append journal cannot commit in the approval and budget transaction'}
}
