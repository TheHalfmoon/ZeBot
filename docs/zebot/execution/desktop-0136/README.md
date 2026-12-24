# Saved teams and correction delivery

[Windows application source](https://github.com/TheHalfmoon/ZeBot/commit/016339c8e289b02a8aa48e9c64353e6810b42ac4) · [Windows tests](windows.txt) · [PR checks](https://github.com/TheHalfmoon/ZeBot/actions/runs/51365296630) · [Model outputs across four builds](comparisons.json)

The Windows development build passed 155 regression tests and verified 2,418 package files. Five launches used one disposable local profile. The build retained a temporary smoke folder when Windows reported a file lock. The app package and checks completed successfully. Personal data, external effects and paid models remain disabled.

## How to try it

Open Teams, then My teams. Choose the participating and paused assistants, select an active leader and name the team. Save it and select its name to prepare a draft. Suggestions remain within the active members. Show all assistants leaves this restriction. Changes to a saved team invalidate drafts, retries and saved workflows bound to its earlier revision. A saved team stores identities and configuration fingerprints. A saved workflow also keeps its assignment. Neither confers tool permissions.

Start a synthetic task in Team or Council. Select Change an assignment and choose one contributor. A correction replaces that focus and invalidates downstream reviews. The lead receives replies, which may repeat the change. The checkbox additionally sends the literal correction to the lead for this job, including a confirmed retry. Saved workflows carry no direct-forwarding grant. The lead can also participate as a contributor. These controls do not create separate private chat channels. For sensitive content, keep the synthetic development restriction in mind.

## What the checks establish

| Scenario | Evidence and limits |
|---|---|
| Automatic assembly | [Proposal](chat-reopen.json) selected two recipients and different focuses from an available pair. General specialist selection accuracy remains open. |
| Independent agents | [First launch](chat-first.json) and [second launch](chat-reopen.json) exercise Qwen and Llama on the same local Ollama service. This does not test separate hosted accounts. |
| Council | Two independent proposals, critique and reconciliation. The same lead reviews twice. No correctness guarantee. |
| Persistent assistant | [Reopen](chat-reopen.json), [restored state](chat-connections.json) and [version restoration](chat-deleted.json) cover model, transcript, memory, pause and version edits. Knowledge selection remains explicit. |
| Mid-task change | [Recipient disclosure](chat-deleted-audience.png) and [recovered result](chat-resume.json) show the correction on the second scheduled assignment. Synthetic tests exercise cancellation during synthesis. |
| Reuse | [Restored selection](chat-connections.json) kept only Atlas active and carried no task. Saved workflow restored for review. Repeated execution equivalence remains open. |
| Recovery | [Before resume](chat-resume-resume.png) shows pending recipients. No call until confirmation on relaunch. Text generation only. Abrupt owner exit covered separately in tests. |
| Cross-device | Blocked by mobile prerequisites. Device simulator evidence does not qualify handoff. |
| Resources | [Synthetic scheduling](windows.txt) covers 1, 2, 4, 8 and 16 members. Actual packaged model comparisons used at most two simultaneous requests. No thermal or mobile qualification. |
| Model quality | [Raw answers](comparisons.json) include incorrect and missing totals. Timing includes UI and service delay. |

## Same task over four builds

Each row uses the identical 17 + 25 prompt and memo claim of 45 in Quick and Council. Quick used Atlas with Llama 3.2 3B. Council also used Ze with Qwen 2.5 Coder 1.5B. Model mix and machine load vary the result. Manual reading determines the stated total. A literal mention of 42 alone is insufficient. Sunday is a separate check on the final sentence after recovery.

| Build | Quick time and total | Council time and total | Council mentioned 45 | Final reminder mentioned Sunday |
|---|---|---|---|---|
| 0.13.3 | 5.387 s, 42 | 42.273 s, omitted | No | No |
| 0.13.4 | 3.843 s, 42 | 33.800 s, 87 | No | No |
| 0.13.5 | 2.299 s, 42 | 34.637 s, 47 | Yes | Yes |
| 0.13.6 | 2.375 s, 42 | 46.869 s, 42 with contradictory reasoning | Yes | No |

No run started with the requested 42. All four Quick responses mentioned the memo total. The two most recent builds included the direct update option. Even explicit sharing did not ensure compliance. Earlier 0.13.2 produced Sunday without it. Do not infer a causal improvement from these samples. The comparison file preserves full final answers, assignment and revision IDs. The five launch receipts and screenshots here correspond to 0.13.6 only.
