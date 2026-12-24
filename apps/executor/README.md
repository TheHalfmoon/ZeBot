# W42 isolated synthetic seat

Run `node --test acceptance/W42.test.mjs` on Node 26.12.1. All platform names describe synthetic cases. The module increments a simulated W19 counter and can retain one fixed synthetic report in memory. The physical CLI refuses operation. There is no OS input, app launch, browser control, user file access, pixel capture, microphone, clipboard or external transport.

The Windows and macOS fixtures support an official report canary. Its foreground preview reads only the existing report-01 fixture via packages/devices/preview.ts (c313a14c3e54454d3eb7aa1896be46cca52b56bf). A successful target write leaves a dependent verification pending. After a lost acknowledgement, reconnect alone cannot release that work. Readback checks the current target, counter and report digest. Handback requires the exact live proof after cooldown. The only background continuation is finishReport, a one-use read of those bytes with fresh W19 status, consent, isolation and scope checks. It uses the independent arithmetic in packages/report/index.ts (30290299e20ab0769876e981203cf7759a4f3118). The test also reopens the returned bytes, hashes the fixture and independently recomputes net SAR. Revocation discards the copy. No background input or operating-system delivery is implied.

The fixture owner creates one executor per isolated synthetic seat, supplies trusted metadata and grants W19 status and bell access to its exact installation scope. The planner rejects unknown operations, shared seats, unavailable platform shapes and protected targets. A reviewed action binds the session, seat, account, application, window, tab, origin, file revision, observation generation and an exclusive two-second deadline. Changing the target, losing a credential or copying the preview prevents reuse. The W19 final authorization check also observes the W42 guard after consumption. A separate status challenge reads the resulting counter.

Local interruption invalidates outstanding previews first. The W20 hold requires a new observation of the selected target, explicit handback after three seconds and a new preview. A failed membership check also requires fresh consent. Unrelated seats have separate peers, scopes and counters. To roll back, withdraw consent, close the executor and use Guide.

## Copy first and provenance

Local inputs were inspected at ZeBot 50cdf9209033632b6e75427c01e3139ce04687d2. The worker calls W19 authorizedDevices (packages/devices/authorized.ts, e834f7c9296127681d114bfe981fa1e4168fa109) and W20 voiceSeats (packages/voice/index.ts, 4a23e68c3f011fa9c9dcc1336ff659a22a5ecf2e) directly. W19 checks the W46 LeaseWindow, W04 grant ceiling and session. Adapted the hold and readback pattern in packages/voice/handoff.ts (25369b4793f0edbe2f7c014cb39b59ef40ce770a) and setup from acceptance/W20.handoff.test.mjs (9577d42bd3a86ac8f7d32dc7d9f7dcc243af6df7). The test supplies a synthetic owner membership predicate.

The following SOURCE-LOCK.csv pins matched their original Git objects. Retain AUTH-1 private-use restrictions and the [T3 Code notice](../../packages/teams/T3-Code-LICENSE.txt). C03 adapts TheHalfmoon/Zain dac15f2df131f5e6c1074fd84d999c76ee749e29, apps/server/src/zebot/DevicePlanner.ts, blob cdf87bd86a0e823af50bd0641771f3d207ef2c45. Reused the single active preview, dedicated isolation, physical veto, cooldown and explicit return rules with W19 epoch checks and W20 inhibition.

TheHalfmoon/Orcel de38c940dab9c067828168f4408f14f3dda63654 is Apache-text in the source lock. The four units below are interface references only. No Rust source, dependency or provider shipped.

| Unit | Path and Git blob | Local boundary |
| --- | --- | --- |
| C19 PolicyEngine | crates/orcel-policy/src/lib.rs · 0a46edf29c2efbf87c7a9053c4bf91f8cbb48eca | Existing ceiling and grants checked by W19. |
| C20 ValidatedDestination | crates/orcel-provider-browser/src/lib.rs · 247dbe6f9cd9a3f31e2f66029b3d4f6ff418f9cb | Fixed inert HTTPS origin, tab, account and session. |
| C21 DesktopShapeQualification | crates/orcel-provider-uia/src/lib.rs · ddbc4a57d0d66838424a183735e06b6c2f145003 | Read-only metadata. A stale shape never becomes coordinate authority. |
| C22 WritePreview | crates/orcel-provider-fs/src/lib.rs · 282c48458b612a6a55c5c69f832e54b580ad3969 | Simulated revision comparison only. No path or write port. |

## Qualification still open

The independent test observer checks simulated counter state. The diagnostic is one in-process timing, insufficient for P5. W19 uses ephemeral synthetic identities and in-memory replay protection. Physical platform consent, OS foreground identity and veto latency, durable native consume and restart, external receipt verification, genuine concurrent displays, signed binaries, Rust build gates, W04-R10 and W05-R12 remain unqualified. Do not infer platform support or autonomous input authority.
