# Windows portable 0.14.4-dev

[Application](https://github.com/TheHalfmoon/ZeBot/commit/82fe2c3677344cc6f1266e77c410a7be17adb1d5) · [Portable prerequisites](../../../../tools/portable/README.md) · [137 focused tests](focused.txt) · [Matched local runs](benchmark.json)

The Windows builder and runner verified 2,422 files. All five launches completed on a single disposable profile with 51 screenshots.

[First](chat-first.json) · [Reopen](chat-reopen.json) · [Connections](chat-connections.json) · [Transfer](chat-deleted.json) · [Resume](chat-resume.json)

## Per-bot privacy

[Direct chat settings](chat-reopen-history-limit.png) show Atlas using only the current message with its instructions. The history limit restricts earlier completed pairs sent in a direct model request. It does not delete stored history or govern separate team assignments. It is retained when reopening old conversations. Earlier profiles keep the existing 255-pair maximum, subject to the byte limit. Other choices are 0, 2, 8 and 32. This reuses W30 chat.mjs conversation snapshots and controller.mjs bounded pair selection. The bilingual field and version display reuse the OpenWorker-derived bot editor.

The [authenticated editor](https://github.com/TheHalfmoon/ZeBot/commit/4113f8a2a21a8bbfb74d41dd84af9a45c152be55) reuses W04 binding, W11 authenticatedPreferences and C12 route comparison. Owner-held handles expire on refresh or selection. The service projects model, provider, approved account label, ceiling and context, keeping registry credentials, endpoints and private IDs inside the owner. Tests include account replacement against a local protocol receiver, revocation, stale pricing, names changing between display and selection, ambiguous registry entries and unavailable credentials. The UI in this package still uses local Ollama and LM Studio settings. Hosted credential enrollment and the durable authenticated desktop binding remain open.

## Two matched synthetic tasks

The [harness at 3cd9a698](https://github.com/TheHalfmoon/ZeBot/commit/3cd9a698e18e418d2b9e21972a07b3917bcdd4ac) ran node tools/portable/verify-bench.mjs --seed=412072031 --live=2. Each task shared a lead across modes. Team and Council used both models, sequentially. All six jobs finished.

| Mode | Correct opening with unit | Mentions expected quantity | Median ms | p95 ms |
|---|---|---|---|---|
| Quick | 0/2 | 1/2 | 3,988 | 6,302 |
| Team | 0/2 | 1/2 | 9,560 | 14,050 |
| Council | 1/2 | 2/2 | 18,493 | 27,228 |

Council wrote the correct equation for 99 without leading with the requested quantity. Quick and Team incorrectly opened with 2 and 177 for the 117 case, then mentioned 117. Mention is a weak signal. The sample is too small for ranking. The later correction for bold numbers and comma-delimited numbers changed no recorded scores when replayed. All 37 deterministic checks passed. The 24 Smart calculator cases reuse the same generated subset. They test the calculation branch in isolation. Token usage, server resources, full routing quality, factual accuracy and side effects remain unmeasured. Hardware, timings, harness CPU and RSS, prompts and actual model output are in the JSON.

## Reproduction

Use [the clean Windows commands](../desktop-0143/README.md) at 3cd9a698e18e418d2b9e21972a07b3917bcdd4ac. The original 137 focused checks were node --test --test-concurrency=1 "acceptance/W11*.test.mjs" "acceptance/W30*.test.mjs" and overlap the workspace suite. Do not add counts across runs.

The [workspace suite](windows.txt) passed 336 tests. The separate [W02 historical run](historical.txt) passed 12. Neither skipped tests. [GitHub intake](https://github.com/TheHalfmoon/ZeBot/actions/runs/51399485958) passed all three jobs.
