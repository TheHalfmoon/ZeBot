// Launch with the W02 Windows development runtime. Never download a binary at startup.
import {spawnSync} from 'node:child_process'
import {hash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'

if(process.versions.node!=='26.12.1')throw Error('Use Node 26.12.1')
const electron=process.env.ZEBOT_REPORT_ELECTRON || join(tmpdir(),'zebot-w02-runtime','electron','electron.exe')
if(hash('sha256',readFileSync(electron))!=='1b351de25beb14676416a83b93a685dc52d2eb1a8f71e8290ebbecdb9e029778')
  throw Error('Expected W02 Electron 44.10.1 Windows x64')
const env={...process.env,ZEBOT_REPORT_NODE:process.execPath}
delete env.ELECTRON_RUN_AS_NODE
delete env.NODE_OPTIONS
const smoke=process.argv[2]==='--smoke'
const child=spawnSync(electron,[fileURLToPath(new URL('window.cjs',import.meta.url)),...(smoke?['--smoke']:[])],
  {env,stdio:'inherit',windowsHide:smoke})
process.exitCode=child.status??1
