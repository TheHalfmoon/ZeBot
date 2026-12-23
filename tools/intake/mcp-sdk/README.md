# W13 SDK source check

The TypeScript SDK source at [be37b5cd](https://github.com/modelcontextprotocol/typescript-sdk/commit/be37b5cdb5842d3ba256162956489f1fdc06ab3a) is recoverable. The isolated Node import probe passed. Production composition remains disabled. This directory has no install hooks and does not register a root workspace.

The npm client, core and server manifests for 2.6.0 omitted gitHead. Each registry SLSA payload listed fae78de4b96fac9a5999e8dbbaf089750e60461f, also the peeled Git release tag. Payload inspection here does not verify a signature. The [one-commit difference](https://github.com/modelcontextprotocol/typescript-sdk/compare/fae78de4b96fac9a5999e8dbbaf089750e60461f...be37b5cdb5842d3ba256162956489f1fdc06ab3a) changes C58, client version negotiation and extension tests. Reject substitution of the npm builds.

## Reproduce

Run in PowerShell with Git, Python and PyYAML 6.0.3. The only network operation below is fetching the public Git revision. The check reads Git objects without checking out source or running donor scripts.

```powershell
$pin = 'be37b5cdb5842d3ba256162956489f1fdc06ab3a'
$repo = Join-Path $env:TEMP "ze-mcp-$pin"
git init -q $repo
git -C $repo fetch --no-tags --depth=1 https://github.com/modelcontextprotocol/typescript-sdk.git $pin
python -I tools/intake/mcp-sdk/check.py $repo
```

The check matched C58, C59, four package trees, the Apache license, workspace and lock blobs, four production manifests and twenty external package resolutions. The Node shims import AJV, so the closure also includes the upstream AJV and ajv-formats development resolutions with their dependencies. Browser-only validators and developer build tools are excluded.

## Isolated Node import probe

Use pinned Node 26.12.1 and the reviewed root TypeScript 6.0.3 installation. Select a new directory immediately under TEMP. Each stage is single-use and the commands fail on an existing destination. Run in a trusted scratch area. Never point the emitter at another user's directory.

```powershell
$stage = Join-Path $env:TEMP 'ze-sdk-stage'
python -I tools/intake/mcp-sdk/stage.py $repo $stage
if ($LASTEXITCODE) { throw 'SDK stage failed' }
node tools/intake/mcp-sdk/emit.mjs $stage
```

Staging downloads twenty npm dependency archives, compares SHA-512 against the pinned lock before extraction and checks identity, version, install hooks and binding.gyp. No npm SDK package or donor build scripts are used. License declarations observed were Apache-2.0, MIT, ISC, BSD-2-Clause and BSD-3-Clause. Preserve the staged upstream license and component notices. Transitive distribution review remains open.

The emitter uses the pinned TypeScript compiler to transpile the exact four upstream source trees to ESM, resolve relative extensions and expose the Node shim exports in disposable package manifests. Its import check executes local modules. It is a diagnostic build without full donor type checking or release packaging. Under the stage's node_modules/@modelcontextprotocol directory the following exports loaded successfully.

| Entry | Observed runtime classes |
| --- | --- |
| client/index.js | Client, StreamableHTTPClientTransport |
| client/stdio.js | StdioClientTransport |
| server/index.js | Server, McpServer, WebStandardStreamableHTTPServerTransport, PerRequestHTTPServerTransport |
| server/stdio.js | StdioServerTransport |

Import success alone provides no evidence of live connector operation, authenticated peer behavior, transport conformance or production readiness.
