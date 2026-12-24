# W17 private Discord fixture

At enqueue and private delivery, the watch copies each price response and reads the clock again after the final permission check. Both quotes and the source message must still be less than 15 seconds old, and the lease must still be active. The reported age includes lookup time. A failed or late lookup leaves the candidate ignored at intake or invalidated at delivery. The journal retains the latest clock observation across restart, including failed lookups.

Run `node --test acceptance/W17.test.mjs` with Node 26.12.1. Only the trusted local owner creates a watch. Provide one private SQLite file per binding, a pinned Ed25519 public key, clock in milliseconds, synchronous source and private recipient access checks, and two independent synthetic price lookups. The callbacks and recipient identity must come from the owner. No caller-supplied channel text may choose them. Never expose this fixture or the database to the renderer.

The test signs exact canonical UTF-8 JSON for a normalized bot event. This is a local fixture protocol. It does not authenticate real Discord payloads or prove that feeds are independent. The pinned adapter attests original human identity and increasing revisions, including original author metadata on deletion. No personal account, credential, network, external reply, order or executable command path exists.

Only a first signed create within 15 seconds can enqueue a simulation. A private delivery rechecks the lease, time, source and recipient permission, instrument and two fresh equal integer prices in USD for the regular XNAS session. The owner must route the result only to the bound private recipient. SQLite commits delivery before returning data. A crash can lose that result and no replay is attempted. Edits and deletes invalidate prior revisions, including after delivery, without retracting information already seen. The journal retains IDs and revisions for the lifetime of the fixture. The trusted owner can inspect invalidations there. Disconnect invalidates queued entries and persists across reopen. Protect the file from deletion, rollback and replacement. Synthetic disposal deletes the whole fixture directory after close.

The P6 measurement covers local enqueue across four bots and two accounts only. W37 owns paper execution. W43 owns notification transport. Live provider qualification, polling gaps, dispatch and global scheduler load remain outside these results.

## COPY-FIRST and AUTH-1

C04 adapts `createWatch` from TheHalfmoon/Zain commit `dac15f2df131f5e6c1074fd84d999c76ee749e29`, path `apps/server/src/zebot/DiscordWatch.ts`, Git blob `ee348d80693388905fa212402e22c0c09e868690` verified in D:/Zain-Dev. Private founder grant. No root license seen. Hold public redistribution pending component review. The original two header comments are retained. The source has no imports. The adaptation retains source checks, watch grammar, 15-second freshness, symbol allowlist and simulation projection. It replaces volatile deduplication with a revision journal, adds account and recipient binding, signed normalized input, two quote checks and atomic delivery. Diff the pinned source and rerun mapped and donor checks before replacing it.

The following comparisons used local Git blob checks against SOURCE-LOCK.csv. No reference code or dependencies were imported or redistributed.

|Unit|Origin and commit|Path and blob|Comparison|
|---|---|---|---|
|C36|openclaw/openclaw `1fa1777df0d8b1372545b56ba29b2211be4ac738`|src/infra/event-session-routing.ts · `ded8788dc086dbbc65fa83b16d0f0a982bdd9af4`|Separate account, channel and private destination.|
|C66|andrewyng/openworker `5cc16c23c8dd9f196f26d341b825fac956fc9e7a`|coworker/mcp/tools.py · `cadec8f7099ad6e9ac2e55150bcf145e94e4f101`|No dynamic tool names or callables.|
|C67|openclaw/openclaw `1fa1777df0d8b1372545b56ba29b2211be4ac738`|extensions/mcp-relay/index.ts · `6a73ffb587d79093211a97f82d3fe092ccc3c468`|No relay or automatic forwarding.|
