# Windows 0.14.25 development evidence

Source 5d94aebc1ecc1dc1af0ae6c39f7916b0f53ca54c passed TypeScript, [49 staged MCP checks](mcp.txt), the built report workflow, 2,424 package hashes and a [fresh packaged connections launch](chat-connections.json). Reproduce with python -I tools/portable/build.py then python -I tools/portable/chat.py <package-directory> --connections. The [preceding version](../desktop-01424/README.md) has the full five-phase and additional partial recovery run.

## Q13 and Q14

- The pinned C58 high-level call can re-send after header mismatch. [The guarded session](../../../../packages/mcp/README.md) passes an immutable definition and uses one SDK send and one final transport send per invocation. Manual input is never automatically fulfilled.
- A modern loopback peer recorded an applied tool name and arguments before a header mismatch with a failed subsequent refresh, or a manual input request. Both tests recorded one call. Each channel retired. The owner kept W05 state held after reopening. Unknown and incorrect observations could not settle. Only a matching independent read of the peer log cleared the hold.
- Independent review identified unstable operation keys, an expected-digest-only oracle and an ambiguous input status. The logical operation ID now survives reconnect even where a new approval is needed. Approval binds the session, actor, target, definition and exact arguments. The tests check a new connection cannot register a duplicate operation. The final review found no further material issue within the trusted synthetic scope.

## P4 connector observation

Run node tools/portable/mcp-probe.mjs with the pinned SDK stage. The [raw samples](probe.json) record 100 fresh client connections for each transport in randomized order. The observation starts before connectPeer, includes the first catalog and ping with revalidation, and ends after the probe completes. Local stdio includes starting the fixture process. HTTP uses an already listening loopback fixture. Both use synthetic data and the same client runtime.

| Path | Median | p95 | Maximum |
|---|---:|---:|---:|
| stdio | 1,019.574 ms | 1,205.043 ms | 1,961.004 ms |
| HTTP loopback | 58.986 ms | 76.897 ms | 225.621 ms |

The stdio run met the two-second target on this development machine. These observations exclude shaped-network tests, catalog ranking and alert latency. No remote or platform qualification follows. The first two attempts aborted before a valid sample set because automatic port allocation entered a range containing a Fetch-restricted port. The shared HTTP test helper now binds a high local port before beginning any operation. Failed measurement runs were discarded in full.

## Adverse stdio cases

[All 55 staged checks](staged.txt) passed using node --test --test-concurrency=1 acceptance/W13*.test.mjs. This includes the preceding 49. The six additional stdio cases exercise an incompatible version, expired and repeating cursors, a renamed tool, malformed framing and a peer that exits after receiving one call. Each starts exactly one fixture process and observes no automatic replay. Tests use a temporary byte-for-byte copy of the session module beside a fixed adverse peer, preserving the application's fixed transport path. The CI SDK partition now includes all W13 test files.
