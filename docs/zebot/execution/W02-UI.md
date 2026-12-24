# W02 disposable graphical comparison

21 December 2026. The founder instruction in the resumed session asked to resume the authorized ZeBot implementation, including the full product scope. The authoritative specification is [the final plan](https://github.com/TheHalfmoon/ZeBot/tree/1081db05ec18b636fd1541f176468c13dd113215/docs/zebot/final-plan) at `1081db05ec18b636fd1541f176468c13dd113215`. The engineering baseline is `5896a78dceee5bc40c19155752a9015e272bafe3`.

**W02 is still unqualified. No execution host is selected. W03 and every later order remain locked.**

## Baseline continuity

- W01 and W02 acceptance suite on Windows with Node 26.12.1: 35/35 before this change.
- Historical 18-cut harness digest: `a539d0a60db5966a86720b2bec9b1cce9e6d58483276c08b7d7aaa2e512b7490`, unchanged.
- `python -I docs/zebot/master-plan-v2/validate.py`, `check-recovery.py` and `check-coverage.py` passed.
- `node tools/intake/index.ts check --offline` passed. The frozen workspace lock and intake profile were not changed.
- Public parity for W01 and W02 reported the private source roots as unavailable. That is not strict donor parity.

## What was added

The disposable graphical comparison lives under `labs/owner-spike/ui/`.

| File | Purpose |
|---|---|
| `view.tsx` | React view adapted from OpenWorker O01 `Composer.tsx`. Editable input, submit, decision, run, cancellation, current state and verified report, in Arabic RTL and English. |
| `composerDraft.ts` | Draft persistence adapted from OpenWorker O10 `composerDraft.ts`, keyed by profile and language. |
| `index.html`, `view.css` | Local bilingual page with a content security policy that blocks network content. |
| `preload.ts` | Narrow view port. The renderer has no Node access, store, scheduler or write credential. |
| `main.ts` | Electron launcher. Candidate A runs the owner in the launcher process. Candidate B starts the owner as a separate service process over IPC. Closing all windows leaves the owner running. |
| `owner-host.ts` | Calls the existing `owner()` implementation in `../zain.ts`. The displayed report is read from the independent target directory and compared with report-01. |
| `build.mjs` | Builds with `@voidzero-dev/vite-plus-core` 1.4.0 into the ignored `dist/w02-ui` directory. |
| `qualify.ts` | Qualification coordinator. It rejects non-reference machines, missing flags and incomplete evidence, and never selects a host. It is under `ui/` because a top-level `labs/owner-spike/qualify.ts` would change the historical harness digest. |
| `notices/` | OpenWorker MIT notice and Electron license. |

Both candidates use the same renderer bundle, `ui/view.js`, SHA-256 `bbe0a8ad1c17f97426612028b2e3ae9a5fc841c67d397313a231f2a563658454`.

## COPY-FIRST sources

| Unit | Source | Commit | Path | Git blob | Use |
|---|---|---|---|---|---|
| O01 | andrewyng/openworker | 5cc16c23c8dd9f196f26d341b825fac956fc9e7a | surfaces/gui/src/components/Composer.tsx | 9240b770551bd3fdebe362fdcf30a166654dacbd | Textarea, controlled text, Enter to send and IME guard. Direct API, model, attachment, dictation, project and i18next calls removed. |
| O10 | andrewyng/openworker | 5cc16c23c8dd9f196f26d341b825fac956fc9e7a | surfaces/gui/src/components/composerDraft.ts | e91e831a256a4704431a3c766ab1092b09a6ad70 | Draft load, save and clear. Key scoped to ZeBot profile and language. Attachment and skill fields omitted. |

Permission basis: founder authorization AUTH-1. Upstream license: MIT, Copyright (c) 2024 Andrew Ng, retained in `labs/owner-spike/ui/notices/OpenWorker-LICENSE.txt`. Public redistribution remains subject to the unit checks recorded in the final plan.

## Pinned renderer inputs

| Artifact | Version | Integrity |
|---|---|---|
| Electron Windows x64 release archive | 44.10.1 | SHA-256 `5099bdc11c6a78edff35851491c1f8228a1c2e844e1b376eee219402c42c6011`, matches the release `SHASUMS256.txt` |
| Electron macOS arm64 release archive | 44.10.1 | SHA-256 `687f922034f1e991ab34ed7f47c4cb4e5c5e85e974b0ce155c22ce6d6f699aa3`, published checksum only, not downloaded |
| electron npm package | 44.10.1 | `sha512-CTqxvx02P+xCR/xUxAWBexQEJ42g9Rzy1/0N+ofGAtI/atgSYZKQnTX9/juwzftocWbZtoF2ftEGMGJujJDeBw==` |
| react | 19.3.0 | `sha512-E8LUcbtBWt20bbl2YoHfx4ZDBdxVTfOKtCZn9cDSJ4l6/nuoApcpIBcj47t2wZoVX8g2ZHuMHbiShgCR1T5Sog==` |
| react-dom | 19.3.0 | `sha512-JDk8dgif51OjFoDE70+OT9ICyYr+69HlmihNwp1+Nsfbna3t5sIiCa9ZJktDmQ4/1b/rn26hIAR2uYXDMr5r0Q==` |
| scheduler | 0.28.0 | `sha512-juorfCmIkIw8tT+p5BXSm6PJjQF/ycEYmKyzURCIt/RaZIhL+PulbQ9Yu2z1HdOJDdqDTlxA1+xKBmHXJsczAw==` |
| @voidzero-dev/vite-plus-core | 1.4.0 | `sha512-LTGXCdZ58qJKfuCOmf0hnZOVA64eOgzDQOqYpI+71tPxk/0cGqPQhYDGQQZoEvNLAn1G2Lo4gKadsQdWxb99WQ==` |
| Node Windows x64 archive | 26.12.1 | SHA-256 `b3efd5c70cba3308ed46e7e699a9b8aac075bbc6b027fcb39c84c31acc25e2b4` |
| pnpm Windows executable | 12.14.0 | SHA-256 `62946d1c8169b8db90a73348a0b094f495eac159450f75a72a19da0321f8e6b2` |

Renderer dependencies were installed in a separate directory with lifecycle scripts disabled. They are not part of the workspace lock. Electron was used from the verified release archive, so its install script did not run.

## Development checks

Graphical checks ran inside Electron 44.10.1 on the development laptop, an i5-13420H with 16 GiB. Each candidate passed 15/15 checks in two consecutive runs. Results: [A](W02-ui-A.json) and [B](W02-ui-B.json).

The checks cover editable input, a native keystroke, Arabic RTL and English layout, renderer isolation, input focus, draft persistence after closing and reopening, refusal of changed input, one accepted decision from two controllers, owner survival after every window closes during a pending decision, reattachment, the reopened Arabic report of 95.00 SAR, one artifact and one receipt, and no second effect after a repeated approval.

`node --test "acceptance/*.test.mjs"`: 40/40, including five new checks in `acceptance/W02.ui.test.mjs` for digest continuity, qualification refusal and cancellation without a write for A and B.

These are development checks. They are not installed-package, physical P1, battery or independent-review evidence.

## Qualification blockers

[Development qualification output](W02-qualify-development.json) returns `unqualified` for both candidates.

1. The available machine is an i5-13420H with 15.7 GiB. P1 requires an i5-1135G7 Windows 11 laptop and an M1 MacBook Air, each with 8 GiB and an SSD.
2. No signed machine manifest, installed inventory, cold and warm launch samples, idle intervals, eight-hour battery runs, power totals or independent reviewer verdict exists.
3. The final plan requires accounting for prior W02 effort against the ten engineer-day cap before committing more time. No dated effort record exists, so the remaining allocation is unverified. The cap was not reset.
4. Strict private source parity needs `ZEBOT_SOURCE_ZB`, `ZEBOT_SOURCE_AD`, `ZEBOT_SOURCE_OC`, `ZEBOT_FILES_R023` and `ZEBOT_FILES_R191`. These were not set.
5. The resumed instruction mentions NuboBot supplemental requirements. No NuboBot requirement text exists on any branch of TheHalfmoon/ZeBot, so those requirements could not be mapped.

Every order from W03 through W29 and S01 through S04 depends on W02 directly or through its predecessors. None is eligible while W02 is unqualified.

## Reproduce

```text
node tools/intake/index.ts check --offline
pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile
pnpm exec tsc --noEmit
node --test "acceptance/*.test.mjs"
ZEBOT_W02_RENDERER_DEPS=<directory with pinned renderer dependencies> node labs/owner-spike/ui/build.mjs
<electron 44.10.1>/electron dist/w02-ui --candidate=A --profile-dir=<disposable directory> --ui-test --result=<file> --node=<node 26.12.1>
<electron 44.10.1>/electron dist/w02-ui --candidate=B --profile-dir=<disposable directory> --ui-test --result=<file> --node=<node 26.12.1>
node labs/owner-spike/ui/qualify.ts --candidate A --profile report-01 --installed --physical --offline
node labs/owner-spike/ui/qualify.ts --candidate B --profile report-01 --installed --physical --offline
```

The qualification command exits with code 2 while the result is unqualified.
