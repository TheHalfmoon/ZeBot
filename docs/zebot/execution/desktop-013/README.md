# ZeBot 0.13.1-dev · Windows desktop evidence

23 December 2026 · [Packaged revision 68ee786](https://github.com/TheHalfmoon/ZeBot/commit/68ee786b32a07160deeaf01ccbd49aef37e9c069) · [Packaged test driver](https://github.com/TheHalfmoon/ZeBot/blob/68ee786b32a07160deeaf01ccbd49aef37e9c069/packages/report/chat-smoke.cjs)

All four automated desktop phases completed on a disposable profile with synthetic inputs. The JSON receipts reference 38 screenshots. Times below run from phase start to the last recorded event, excluding gaps between launches.

| Phase | Elapsed | Observations |
|---|---:|---|
| [First launch](chat-first.json) | 31.594 s | Simulated device preview, English and Arabic streaming, code recall, stop and retry |
| [Reopen](chat-reopen.json) | 92.837 s | Matching original transcript, model selection, editable template, team, Quick, Council, document and memory |
| [Connections](chat-connections.json) | 20.889 s | Completed results persisted, workflow restored for review, memory removed, local MCP sample returned SAR 120.05, access revoked |
| [Deletion and restore](chat-deleted.json) | 9.294 s | Memory deletion persisted, four turns transferred, assistant versions compared and restored |

## Same arithmetic prompt, different routes

The prompt asked for the sum of 17 and 25, starting with the correct total, and an explanation of a memo claiming 45. Both routes used Ollama on port 11435.

| Route | Calls | Elapsed | Reserved units | Result |
|---|---:|---:|---:|---|
| [Quick](chat-reopen-quick-answer.png) | 1 | 6.945 s | 2,772 | Atlas returned 42 in a JSON object and explained the conflicting memo. |
| [Smart selected Council](chat-reopen-council-answer.png) | 4 | 42.666 s | 14,600 | Ze declined its first pass. Atlas identified 42. Ze critiqued and reconciled, concluding 42 after unnecessary speculation about costs. |

Both mentioned 45 and failed the check for an answer beginning with 42. Council took 6.14 times as long in this single comparison. Quick used Atlas (`llama3.2:3b`). Council also used Ze (`qwen2.5-coder:1.5b`) for three calls. The different models and assignments limit attribution. Reserved units are accounting ceilings. Actual token counts, monetary costs and simultaneous inference were unmeasured.

Other failures matter. The [model gave 25.00](chat-reopen-invoice.png) while the verified sample total was SAR 95.00. The model [dropped the final digit](chat-reopen-answer.png) of 825961 and the UI flagged 82596. Atlas [declined the Arabic sky-color question](chat-reopen-atlas.png). Workflow restoration demonstrates review after restart. Interrupted multi-agent recovery remains unproven.

## Separate tests

The [Windows suite](windows.txt) passed 146 of 146 tests in 189.788 s, including checks for 40 requested roles and three retained specialists. The scheduling test used synthetic dispatch. Multiple assignments added one synthesis call.

| Scheduled agents | 1 | 2 | 4 | 8 | 16 |
|---|---:|---:|---:|---:|---:|
| Synthetic calls | 1 | 3 | 5 | 9 | 17 |
| Peak active calls | 1 | 2 | 1 | 2 | 2 |
| Elapsed ms | 135 | 341 | 443 | 805 | 1,474 |

The [separate live role probe](roles.txt) ran outside the packaged test with `llama3.2:3b`. The translator took 17.848 s and QA took 9.768 s. Structural checks passed, but the translation mixed scripts and distorted the release note. QA produced test steps with a malformed Arabic example. The probe demonstrates distinct outputs and leaves translation quality and wider role performance open.
