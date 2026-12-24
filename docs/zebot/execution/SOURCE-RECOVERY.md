# Private source recovery

21 December 2026. Permission basis: AUTH-1, reconfirmed by the founder in the engineering decision of 21 December 2026, which authorizes copying, modifying, extracting, integrating and renaming the supplied sources. COPY-FIRST remains mandatory. No pinned revision was replaced. Private source files are not copied into this public repository; comparisons read the pinned Git objects or the original file bytes in place.

## Recovered roots

| Key | Pinned commit | Expected tree | Tree found | Verification |
|---|---|---|---|---|
| ZB, Zain | `dac15f2df131f5e6c1074fd84d999c76ee749e29` | `930fb969d46ce1ea7ba5547fbd0e254036b11075` | `930fb969d46ce1ea7ba5547fbd0e254036b11075` | Commit object present in the local Zain repositories `D:\Zain-Dev` and `D:\zain-build\worktrees\zebot`. |
| OC, Orcel | `de38c940dab9c067828168f4408f14f3dda63654` | `64904d944eeab3571d846d917bc5bb4eda8f0b92` | `64904d944eeab3571d846d917bc5bb4eda8f0b92` | Commit object present in `C:\Users\Shehr\Orcel-fable-readiness-20261018` and `C:\Users\Shehr\.codex\worktrees\neon-z0\Orcel`. |
| OC archive | | | | `D:\ZeBot-Astra\w01-aaa8dd5\orcel.tar` SHA-256 `1fd4eab5981ceaf96af7d01bdab0292204975e71d0aedaf4508a39c6e8944ec4`, matching the archive digest in the final plan. |
| AD, Addat | `0b4aef79e66d0433f2479ca5dbef3eeea121d561` | `dbce2e06e77da8f689314e492c259705e327f76a` | `dbce2e06e77da8f689314e492c259705e327f76a` | Commit object present in the local Addat checkout under `C:\Users\Shehr\Documents\Codex\2026-12-10\https-github-com-thehalfmoon-addat-https\work\addat`. |
| R023, Hermes | `2819be45678626c000b584c6755068c55085e5bd` | | | Retained file root `D:\ZeBot-Astra\w01-aaa8dd5\hermes`. The public commit is also available from NousResearch/hermes-agent. |
| R191, NanoClaw | `e0a2a3d3e0e3e6e1d135bf69113fd67a7cd66168` | | | Retained file root `D:\ZeBot-Astra\scan\nanocoai_nanoclaw-HEAD\files`, whose recorded pin is `e0a2a3d3e0e3e6e1d135bf69113fd67a7cd66168`. |

The Addat working tree has local modifications, including `tools/source-intake/verify`, whose working-tree Git blob is `a76239b6a5ce5de2cb73bdf6b4c0df3adc0b4ea9`. Verification used the committed object at `0b4aef79e66d0433f2479ca5dbef3eeea121d561`, whose blob is `1f479e249ccd3495c044f1e781d7e49c3253eca8`. The modified working file was not used.

## Blob verification

| Unit | Source | Path | Expected Git blob | Observed Git blob |
|---|---|---|---|---|
| C11 | ZB | apps/server/src/modelGateway/ModelRouteBudget.ts | `f0607d22aab2a858cc37b9eb119a098f1358cf21` | `f0607d22aab2a858cc37b9eb119a098f1358cf21` |
| C12 | ZB | apps/server/src/provider/ProviderInstanceRegistry.ts | `8909410b571428186042af76563cc30bc6542911` | `8909410b571428186042af76563cc30bc6542911` |
| C13 | ZB | apps/server/src/scheduledTasks/ScheduledTaskService.ts | `a0f43805429beff863f446d33de735a6e0471349` | `a0f43805429beff863f446d33de735a6e0471349` |
| C14 | ZB | apps/server/src/orchestration-v2/EffectOutbox.ts | `c20a76125e06431a708ad635eb47947e5add8069` | `c20a76125e06431a708ad635eb47947e5add8069` |
| C15 | ZB | apps/server/src/orchestration-v2/CommandReceiptStore.ts | `c2b4ea238d5b5f3dcbf4e0dbaf396586a5d66e96` | `c2b4ea238d5b5f3dcbf4e0dbaf396586a5d66e96` |
| C16 | ZB | apps/server/src/orchestration-v2/RunReceiptReconciler.ts | `a5a85e04c8c04c50010dae2ab821b752a3b7c124` | `a5a85e04c8c04c50010dae2ab821b752a3b7c124` |
| C17 | ZB | package.json | `94e7c8e0fbbfa249bbf9cfbd8a53833e4b46a04f` | `94e7c8e0fbbfa249bbf9cfbd8a53833e4b46a04f` |
| C73 | ZB | apps/server/src/server.ts | `883d0cc044585749ac3464ba911412625b9c6418` | `883d0cc044585749ac3464ba911412625b9c6418` |
| C75 | ZB | packages/shared/src/nodeSqliteClient.ts | `a5f58e66773f162473b212e3e4f5f313fcbb95bb` | `a5f58e66773f162473b212e3e4f5f313fcbb95bb` |
| C76 | ZB | apps/server/src/scheduledTasks/Schedule.ts | `6726c8ebfbf0cf643d2fe12c6ca1e2247f7ba2ad` | `6726c8ebfbf0cf643d2fe12c6ca1e2247f7ba2ad` |
| C18 | OC | crates/orcel-jobs/src/lib.rs | `3abf0ce2a627941716053beeb9ecabf8129210b8` | `3abf0ce2a627941716053beeb9ecabf8129210b8` |
| AD | AD | tools/source-intake/verify | `1f479e249ccd3495c044f1e781d7e49c3253eca8` | `1f479e249ccd3495c044f1e781d7e49c3253eca8` |
| C74 | R023 | gateway/run.py | `88ab8b4a1e422a99da19ae2ab9c67acdd089ecb5` | `88ab8b4a1e422a99da19ae2ab9c67acdd089ecb5` |
| C68 | R191 | src/modules/scheduling/recurrence.ts | `60a817863da3231078d2a1bb46259f87e0a674a8` | `60a817863da3231078d2a1bb46259f87e0a674a8` |

## Strict parity

With `ZEBOT_REQUIRE_SOURCE=1` and the roots above:

```text
node tools/intake/parity.ts --order W02 --offline
{"order":"W02","sourcePins":["C11","C12","C13","C14","C15","C16","C17","C18","C68","C73","C74","C75","C76"],"localBlobMatches":["C11","C12","C13","C14","C15","C16","C17","C18","C68","C73","C74","C75","C76","AD"],"unavailable":[],"imports":7}

node tools/intake/parity.ts --order W01 --offline
{"order":"W01","sourcePins":["C17","C58","C59"],"localBlobMatches":["C17","AD"],"unavailable":["C58","C59"],"imports":7}
```

All 13 W02 source pins and the Addat verifier match. W01 still reports C58 and C59 as unavailable. They are SDK leads from R074 at `be37b5cdb5842d3ba256162956489f1fdc06ab3a`, and the W01 record states that they were inspected as leads and remain outside the install.

Public GitHub lookup returned HTTP 422 for the pinned Zain and Orcel commits and HTTP 409 for the empty Addat repository, consistent with the final plan. The local objects are the recovery source.

## Reproduce

```powershell
$env:ZEBOT_SOURCE_ZB='D:\Zain-Dev'
$env:ZEBOT_SOURCE_AD='C:\Users\Shehr\Documents\Codex\2026-12-10\https-github-com-thehalfmoon-addat-https\work\addat'
$env:ZEBOT_SOURCE_OC='C:\Users\Shehr\Orcel-fable-readiness-20261018'
$env:ZEBOT_FILES_R023='D:\ZeBot-Astra\w01-aaa8dd5\hermes'
$env:ZEBOT_FILES_R191='D:\ZeBot-Astra\scan\nanocoai_nanoclaw-HEAD\files'
$env:ZEBOT_REQUIRE_SOURCE='1'
node tools/intake/parity.ts --order W02 --offline
```


## W18 manifest reference

For strict parity including W18 synthetic adaptations, add the pinned Ascout evidence-manifest root.

```powershell
$env:ZEBOT_FILES_R035='D:/ZeBot-Astra/scan/TheHalfMoon_Ascout-f9b539c644/files'
```

## Additional synthetic pins

W14 adds R022 at n8n-io/nod 0e04b9c609823b5c6092ea695623b1bbf8008700. W20 checks R031 pipecat-ai/pipecat 177ba24cdb8056d91558d48c444df2ed92c68111 as a reference. R034 uses stablyai/orca 722a7adc9dba4f39e99c08256b2c108075e22e20 and R191 uses nanocoai/nanoclaw e0a2a3d3e0e3e6e1d135bf69113fd67a7cd66168. Set ZEBOT_FILES_PP to the separate raw-file tree of a-ghorbani/pocketpal-ai d09af07c93bd8af8fba44236ccb39ba0e63be79e containing P01, P02 and P06 at the exact paths in tools/intake/rights.json. Set ZEBOT_FILES_R022, ZEBOT_FILES_R031, ZEBOT_FILES_R034 and ZEBOT_FILES_R191 the same way. Retain the previous R035 and owner Git roots. Strict mode compares every adapted source on every order.
