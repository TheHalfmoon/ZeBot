// Use the W02 desktop entry point and keep the W05 owner in the pinned Node process.
const {join} = require('node:path')
const {hash} = require('node:crypto')
const {readFileSync} = require('node:fs')
const runtime = join(process.resourcesPath, 'node', 'node.exe')
const pin = require('./tools/intake/toolchains.json').node
if (hash('sha256', readFileSync(runtime)) !== pin.win32) throw Error('Node runtime digest mismatch')
delete process.env.NODE_OPTIONS
delete process.env.NODE_PATH
delete process.env.ELECTRON_RUN_AS_NODE
process.env.ZEBOT_REPORT_NODE = runtime
require('./packages/report/window.cjs')
