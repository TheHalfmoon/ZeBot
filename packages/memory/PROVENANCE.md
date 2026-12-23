# W12 synthetic memory

Copied from [Nod](https://github.com/n8n-io/nod/tree/0e04b9c609823b5c6092ea695623b1bbf8008700) under Apache-2.0. The raw files were checked with git hash-object. See NOD-LICENSE.txt (50ed5f76103baec462ff2791db5c587af1c163f3) and NOD-NOTICE.txt (f5ed4fd8d2a9c24fccb599598e5486953ec90449). The upstream notice includes unrelated components. No speech worker, plugins, third-party dependencies or desktop assets were extracted.

| Unit | Path at pin | Git blob | Changes |
| --- | --- | --- | --- |
| N03 | src/server/memory-ops.ts | 55e8823b81b3a740e8477a6fc4269369c5d6e050 | Adapted applyOps to require trusted owner page lookup, exact quote, affirmative consent and revision checks. No inference. |
| N04 | src/server/memory-tree.ts | 9c931c187a01771808096b44796dd5133262f2b8 | Extracted personalSecret, unsafe, fold and foldQuote with required helpers only. |
| N04 dependency | src/server/redaction.ts | 0683d1e3f79e95a6cbb65c44d021e0bfd9ada59a | Extracted private key and token shape definitions. |
| N04 dependency | src/server/personal-data.ts | 950bdced3c513dc06db4e647f8bc6c33815f122d | Extracted card issuer, Luhn and card number checks. |
| E06 | tests/memory-application.test.ts | 229c3ad7aa69f51cdc4c12605a5de086d344a98c | Retained synthetic card, login, token and ordinary text controls under Node test. |

The single writer transaction pattern follows apps/owner/store.ts (W05, C75, see ../../apps/owner/notices/T3-Code-LICENSE.txt). Nod archives old text. W12 instead retains a separate digest and tombstone ledger to prevent stale data from returning. SQLite rollback journals support atomic updates across attached files. E05 UI is deferred. C23 is excluded because this package emits no logs. C31, C32 and C53 remain reference only.

## Boundaries

Use only disposable synthetic files under trusted owner control. Actor identity, source selection, clock, membership and ledger storage are trusted owner inputs. Never expose this class directly to a client. Text checks are supplementary. Credential stores must be excluded from source selection. Reads and writes perform lazy expiry. Search scans scoped rows. Notifications and compact context are calculated at read time. No separate plaintext index or cached output is persisted.

Restore or reconnect only the data file against the current protected ledger with all connections closed. Stale versions are discarded. A correction newer than the backup must be recovered from a current data copy. This does not erase external copies, provide encrypted storage, protect against ledger rollback or provide distributed synchronization. The W05 owner boundary, W32 restore and independent privacy review remain qualification work.

## Encrypted owner path

The owner entry point adapts Nod src/providers/composio/identity.ts at the same revision, blob ccf8fe54fd560756edff3fabc04d5a0960e1d7e9. Keep its Apache license and notice. seal.ts keeps the 12-byte random nonce, AES-256-GCM, authenticated binding and 16-byte tag layout. Bind each payload to the workspace, fact ID and revision. A separate encrypted probe checks the supplied 32-byte key on reopen. Never store this key in either database.

W05 confirms the current witness, memory grant, subject, workspace and revocation. Use only synthetic profiles. The legacy test constructor retains its plain synthetic format and refuses sealed ledgers. Existing plain stores require a separate migration. Only payloads are encrypted. IDs, expiry, revisions, counts and the deletion ledger remain observable. The OS vault, encrypted database, protected deletion ledger and external rollback witness remain unqualified.

## Windows user-bound key wrapping

For disposable local profiles, openWindowsMemory in windows.ts adapts the binding, missing-key refusal and key-buffer clearing pattern from the Nod identity source pinned above. Neither that source nor the Zain registry provided a Windows wrapper for this owner key. The adapter uses the system Windows PowerShell executable without profiles to invoke the established .NET Framework ProtectedData CurrentUser API. [Microsoft DPAPI interface](https://learn.microsoft.com/dotnet/api/system.security.cryptography.protecteddata). The system runtime is neither bundled nor installed.

The trusted W05 owner supplies a private local directory with three distinct paths for data, the deletion ledger and the DPAPI envelope. Supply a stable profile ID, subject, workspace and grant lookup. Explicit create requires all three paths absent. A subsequent open requires all three files present. Never auto-provision on a restore error. Keep an interrupted provision isolated for reconciliation.

A random 32-byte fact key is wrapped for the current OS account using workspace, profile and subject binding. Anonymous pipes carry the bytes. No key goes in command arguments, script text, logs or environment variables. Keep the owner environment and SystemRoot trusted. Both the owner and helper process briefly handle clear key material. This synchronous development adapter belongs off the renderer thread.

Run `node --test acceptance/W12.windows.test.mjs` on Windows. The test uses generated material in an ephemeral directory and removes it after closing. Other platforms skip it. This verifies OS wrapping and refusal on missing, corrupt or mismatched bindings. It provides no assurance against a same-user process, full-profile rollback, restore of both ledgers or loss of the Windows account. Physical storage, profile ACLs, protected deletion history and independent platform review remain unqualified. Personal data remains disabled.

## Windows desktop recovery check

New synthetic desktop profiles use desktop.mjs openDesktopMemories with the existing W46 localAnchor SQLite compare-and-swap store and W12 Windows DPAPI. The main process supplies the fixed root. A sibling file named after that root with the suffix .memory-head.sqlite stays outside the profile backup. The database must remain available to open a v2 profile. Keep its directories private and use local storage. Fresh setup closes the temporary store and checks for outstanding journals before publishing memory.active. Initial publication can recover a matching staged head. A failed attempt before publication can leave unused random staging files. Never manually substitute or recreate a missing head.

Existing v1 profiles remain readable with an explicit legacy label. No automatic migration or stronger claim applies to them. Tests cover whole-profile rollback, missing pointers, unavailable heads and interrupted first publication. This local check detects a restored profile when the sibling head survives. It cannot detect restoring or deleting both locations, guarantee physical erasure or protect against the Windows account owner. Independent protected storage qualification remains open.
