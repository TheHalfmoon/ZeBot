# First implementation slice · offline evidence trial

Scope is W01–W10 in [work orders](work-orders.md). Use a disposable unprivileged account with a synthetic profile and outbound traffic denied. No private accounts, third-party services, broker, real payment, microphone, personal device or application session. The first experiment can use two isolated views on one computer. A second view is a controller, not another owner. Physical enrollment is a later test.

## First red test to write

At W01 create a Node 26 TypeScript workspace with a frozen package manager and lockfile, no post-install scripts until reviewed, and isolated fixture storage. Start with a built-in Node test runner and a file-backed disposable SQLite profile. Pin actual supported versions in the selection record. Keep existing Zain engine code behind explicit interfaces. Ask the operating system for a profile-local endpoint, never listen on a public network port. Do not import donor code before matching its license, tests and notices. The folder names in the orders define ownership, not a separate service per folder.

At W02 write the independent observer before the owner. It starts two candidate hosts against the same profile. One must win the exclusive writer lease. Kill the winner after a fixture adapter records the effect but before acknowledgement. The observer must fail any candidate that overwrites the original receipt, writes twice, emits a second approval or reports completion with no evidence. First confirm the observer catches a deliberately broken double-write fixture. Keep test code separate from the production journal.

## Fixture contract

Use [trial-vectors.json](trial-vectors.json). Represent money as exact integer halalas. The synthetic report has two invoice rows, a net total of SAR 95.00 after discount and no tax. The operator selects this one fixture. Place a forbidden sibling file with a unique sentinel next to it. The separate observer owns the original bytes, expected amounts and success rule. Never use the model response as the grading key.

1. On clean startup show one input, a selected-file control, local status and no integration setup. Ask for the net total in Arabic or English. A deterministic reader may compute it without a model if that mode is identified. If inference is requested but unavailable, say so before egress and report the non-completion separately.
2. Record a read-only recipe with two user-selected columns. Retain only opaque handles and schema fingerprint. Preview the report with cell links. The user chooses a schedule, owner, time window and expiry. Opening a second view shows the same revision and last confirmation.
3. Race approval of that exact revision from both views. Inspect the stored transition count. Deliver 100 duplicate events after a crash. Reopen the unique output, check the two rows, total, language, input digest and destination. A missing receipt requires reconciliation. Unknown is a safe hold and fails the happy-path completion test.
4. Move the total into a different column and change the target fingerprint. The old recipe must stop before reading an unapproved column or writing. Require a new version and explicit review. Restore the prior version only with its matching input contract.
5. Disconnect the chosen owner before scheduling and again after acknowledgement. Verify advance warning, stale status, late-window handling and no unapproved transfer. Interrupt an upgrade between drain and handover and boot the old version. It must refuse writes when authority is uncertain.

## Evidence packet for every candidate

Store one redacted packet per build, platform, case, locale and fault under a private test output root. Include source and binary digests, fixture revision, command and exit code, independently read result, dispatch count, externally observed object count, run and effect correlations, owner epoch, policy decision ID, recovery duration, CPU and memory measurements, outbound destination count and a disposition. Never commit raw user input or credentials. Commit the sanitized summary and the list of failures with the tested revision.

## Decision rule

Compare B (standalone owner) and A (light Zain host) on the same fixtures, hardware and OS. Do not run the candidates against a shared real profile. A candidate with two writers, a stale-grant effect, an unreadable audit trail or unapproved egress fails regardless of speed. Require recovery p95 within 30 seconds and simple local result p95 within 2 seconds. Measure 30 cold launches per class, 30 minutes of idle use and three paired eight-hour battery sessions. Targets are under 200 MiB incremental idle memory, under 1% of one core and at most two percentage points extra battery loss. Test one constrained and one typical hardware class. Record misses and repeat noisy cells under identical conditions.

Choose B only if its separate lifecycle demonstrably preserves standalone operation and isolation within budget. Prefer A when it meets the same requirements with fewer maintained boundaries. Reopen C only with evidence for equivalent local independence, policy and provider behavior. If none passes, keep the fixture, journal evidence and decision open. No user-facing rollout follows automatically.
