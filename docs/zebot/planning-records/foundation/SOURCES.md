# ZeBot source decisions • 19 December 2026

The reuse policy applies only where the necessary rights are documented. Prefer a tested port to a rewrite. Record exact source path, revision, license, notices, changes, build dependencies and regression fixtures before importing code. Keep attribution, stable protocol identifiers and backward data readers. Remove donor telemetry, update channels, accounts and branding from product-owned surfaces. Never import tokens or user state. These are reconnaissance pins, not vendored implementations.

| Source and revision | First extraction candidate | Keep in Zain | Proof required |
|---|---|---|---|
| [Orca and Orca Bots](https://github.com/stablyai/orca/tree/722a7adc9dba4f39e99c08256b2c108075e22e20/mobile/src/bots) | bot-access-request-operations, bot-automation-operations and bot-chat-steps-store. Compare registered e310a636 before updating | project, worktree, run and local pairing | Same channel event twice produces one run and one reply |
| [OpenBot](https://github.com/made-to-fit-ai/OpenBot/tree/3b384b21bba953e76c42ccf3a5487db5a0caf902/apps/mobile/src/features/workflows/model) | workflow-draft, steps and validation, persistent teammate UX | One identity per principal, no shadow workspace | Resume workflow on phone after desktop restart |
| [Nod](https://github.com/n8n-io/nod/tree/0e04b9c609823b5c6092ea695623b1bbf8008700/evals/src/scenarios) | Adapt approval scenarios including Arabic holdout, compare private desktop patterns | Trusted Core owns grants | Changing target invalidates approval in both languages |
| [Hermes](https://github.com/NousResearch/hermes-agent/tree/2819be45678626c000b584c6755068c55085e5bd/agent) | periodic_scheduler, idle_schedule, memory and skill proposals | Existing scheduled task store, explicit model selection | One firing across restart, review and revert a learned skill |
| [Hermes Phone candidate](https://github.com/phone-harness/phone-harness/tree/8f1e0ffb6adbceab5c869fb0e8922cbfbf7319a0/integrations/hermes) | plugin.yaml and integration contract, evaluate against actual paired devices | Orcel device identity and permissions | Confirm donor identity before adoption. Separate Android and iOS physical tests |
| [OpenWorker](https://github.com/andrewyng/openworker/tree/5cc16c23c8dd9f196f26d341b825fac956fc9e7a/coworker) | sandbox client, executor and automation scheduler as comparison | No additional credential store or competing daemon | Crash isolation and no host write outside allowed folder |
| [Orcel V4](https://github.com/TheHalfMoon/Orcel) local plan 1cf2e50463cb6b70e03f2663259ef99e0cc50590 | FEATURE-PARITY-MATRIX.json projected to orcel-coverage.csv. Reconcile 41 proposed operations with live tools/list on every host | Local launch and identity, receipts, native effect checks | Every row needs platform evidence. Proposed API names confer no runtime support |
| [Karpathy](https://github.com/karpathy/autoresearch/tree/228791fb499afffb54b46200aca536f79142f117) | program.md experiment loop adapted conceptually to local candidate selection | Controlled evaluation and worktree cleanup | Reproduce winner under fixed budget and unseen data |

## Competitive acceptance backlog

These are targets derived from product references. Check each release against public versions and matched workloads. Record unavailable or untested features explicitly.

| Reference | User outcome to match or exceed | Acceptance scenario |
|---|---|---|
| [Dots](https://chatgpt.com/dots/) | Proactive background work, dedicated computer, continuity | Detect a failed nightly run, prepare a draft fix in isolation and surface it once after quiet hours |
| [Grok](https://x.ai/pricing) | Fast answers, voice, fresh search, media and bot access | Interrupt a spoken answer, ask for dated evidence, convert to a visual brief. Show missing X access explicitly |
| [ChatGPT](https://help.openai.com/en/articles/20001280-using-cloud-browser-in-chatgpt) | Tool switching, authenticated browser handoff, file outputs | Compare sources, produce a workbook and reopen it to validate totals |
| [Cowork](https://support.claude.com/en/articles/13854387-schedule-recurring-tasks-in-claude-cowork) | Scheduled recurring deliverables | Rebuild a weekly report after sleep, handle timezone changes without duplicates |
| [OpenClaw](https://github.com/openclaw/openclaw) | Channels, voice, interactive artifacts and device continuity | Start in chat, inspect a live artifact on desktop, cancel from mobile |
| [Orca Bots](https://orca.dev/docs/bots) | Local engineering delegated from messaging | Return branch, diff, tests and blocker to the original private thread without reposting source |

Next comparison set includes Manus, Gemini, Perplexity, Claude Code, Codex and Cursor. Capture version, platform, eligible plan, evidence URL, missing behavior, reproducible fixture, evaluator and release status per feature. No global parity claim.
