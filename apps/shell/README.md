# W30 controlled conversation projection

Call openConversation from the trusted owner with a private synthetic SQLite file, workspace, principal, account, thread, W05 owner and a live W04 authorization callback. Derive every identity from the verified connection. Never accept the store path, authorization callback, attachment grants, task status or decision view from the renderer. Close on logout.

Use recent() for a bounded 50-event page. Pass the oldest visible sequence as the exclusive upper bound to recent(before). Use read(after) for the current draft and subsequent timeline events. On a stale sequence, read again before retrying. Pass the current sequence to draft, attach, detach, send or progress. Each successful append returns the new sequence, draft and single event. Keep the same scope across language changes. Changes to unfinished drafts advance the cursor without copying unfinished text or attachment material into historical events. Completed user turns retain their text, language, direction and selected handles. Search is local to this conversation. The attachment broker must provide trusted opaque handles, content digests and byte counts. No file paths or bytes belong in this database.

The progress method takes owner observations. A waiting decision must have the same account, task ID and revision as its W08 ticket. The decision method forwards only to a current authorized private W08 view. W08 still checks the durable revision and expiry. Refresh progress after each state change. Never enqueue an offline approval. A user turn is recorded locally without a generated assistant answer or external action.

Run `node --test acceptance/W30.test.mjs`. Coverage includes a restart at sequence 12, Arabic direction during English continuation, two explicit context handles, draft conflicts, membership revocation, scoped search, stale offline approvals and five status events. This is synthetic projection coverage only. The attachment broker, real transfers, rendered palette, keyboard and touch interaction, overdue-task navigation, cross-app artifact qualification, storage privacy, P3 timing and independent approval remain open. To roll back, disconnect the projection and reopen the W06 CLI. Keep decision and owner history. Do not delete the only copy of a draft or user turn.

## COPY-FIRST evidence

The following files were inspected at the pinned Git blobs. The adaptations use SQLite instead of browser persistence to share one cursor between trusted controllers. Keep the [OpenWorker MIT notice](../../labs/owner-spike/ui/notices/OpenWorker-LICENSE.txt), [T3 Code notice](../owner/notices/T3-Code-LICENSE.txt), [Nod license](../../packages/memory/NOD-LICENSE.txt) and [Nod notice](../../packages/memory/NOD-NOTICE.txt). No added runtime dependency.

| Source | Blob | Use |
| --- | --- | --- |
| Zain C08 routeZeBot | 0e52a2e298bd0743ecdc0d197344629a23be763f | Retain the addressed prefix expression. Never infer a tool grant. |
| Zain C09 useComposerSend | 8cfafb501ad09b253671ce7f3218f6d5acd9606d | Snapshot selected attachments and reject a changed draft before send. |
| OpenWorker O01 Composer | 9240b770551bd3fdebe362fdcf30a166654dacbd | Merge and limit eight attachment handles. |
| OpenWorker O05 AuditView | c17b82dc4920ec0fd78b044ec75cb4585f384167 | Reference for ordered progress and task projection. |
| OpenWorker O06 itemsFromMessages | 99a3be0b5f74561ca31cbba60a2f1948f1ac3831 | Retain user text and attachments, excluding data URLs. |
| OpenWorker O10 composerDraft | e91e831a256a4704431a3c766ab1092b09a6ad70 | Scope the draft key to the conversation, including account and principal. |
| Nod N01 BotChat | 3c1b225d32ac1e43498c0d3b5939019e1e34e9a4 | Reference for conversation-scoped timeline recovery. |
| Nod E01 Chat | e8a5a95dcbe7a514f8539988a4e644d0f1ae33ce | Presentation reference only. |
| Nod E02 streamsForChat | afc30dfed7e1710f469b93556b9ab0d77cb375b2 | Scope active progress to the selected conversation and reject stale updates. |

Zain revision dac15f2df131f5e6c1074fd84d999c76ee749e29. OpenWorker revision 5cc16c23c8dd9f196f26d341b825fac956fc9e7a. Nod revision 0e04b9c609823b5c6092ea695623b1bbf8008700.

## Desktop local conversation

The authenticated W06 frame and sequence check in packages/report/bridge.cjs also protects the separate chat IPC handler. chat-host.cjs uses the W06 private Node fork pattern with a distinct single-profile writer. chat-worker.mjs issues ephemeral revisions. Mutations cannot outlive the focused state or the worker. The owner accepts user turns, model choices and draft edits. Only controller.mjs can commit assistant replies. It forwards the pinned local route, instructions, a suffix of complete exchanges and the explicit current prompt. Interrupted prompts remain visible and require explicit retry. Selecting a bot starts an independent thread. A model change with history or a draft opens a fresh conversation. Disconnection applies to the bot, provider and model combination.

AUTH-1 adaptations reuse the W30 SQLite transaction and draft pattern above. O01, O06 and O10 supply composer, projection and draft semantics, C09 the send boundary and E01 the retry target. The upstream server-specific callbacks cannot open the W05 controlled local profile. The shell uses the existing isolated OpenWorker-derived Electron view, W06 preload and approved sample picker. The paperclip imports only columns from digest-approved invoice samples into the visible draft. Three bounded text selections can also be reviewed locally and quoted into a draft. General binary upload remains disabled. User and model content goes to text nodes, with a limited Markdown subset and code copy. No model-initiated file access, tool use, URL navigation or automatic send.

The chat database is local unencrypted SQLite. The development profile is single-user and disposable. Draft writes return only draft and revision. Message search operates on saved content. Conversation switching reads the latest 50 messages. Earlier and newer pages, and Ctrl+F jumps, replace the projection in place. Follow-ups are local to each thread and excluded from transfers and model context. No protected deletion, personal-data or production claim.
