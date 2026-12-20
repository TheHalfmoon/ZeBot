# Remember what the person wants to keep

A returning user should be able to answer three questions. Why did Ze use this information? Who else can use it? What will stop if I remove it?

|Record|Example|Default and controls|
|---|---|---|
|Current request|“Draft only”|Binding for the current task. Keep through interruption and summarization. Never interpret as permanent approval.|
|Proposed preference|“You usually use Sunday as the start of your week.”|A suggestion with dated evidence. Offer save, edit, keep once or dismiss.|
|Private fact|Personal address|Explicit save with scope, readers, expiry and source. Hidden from work roles.|
|Project decision|Workshop starts at 10|Versioned fact with current source and manually pinned exceptions. Review affected drafts before change.|
|Derived summary|“Venue awaiting confirmation”|Retain references to input versions, remove eligibility when a source is revoked.|
|Action evidence|One draft created at a known time|Keep minimal allowed proof. No secret, raw screen or message body in a general log.|

**Proposed interaction.** “You used my old address.” Show the original quote and date, including whether the value was imported, remembered or inferred. “Use only here”, “Replace for this project”, “Forget everywhere I control” and “Show affected tasks” have different effects. Never silently overwrite an event-specific exception. If two sources conflict, offer both dates, ask which applies and keep the unresolved state if declined.

**After a correction.** Re-evaluate dependent drafts, reminders and retrieval permissions. Previously delivered messages cannot be rewritten. Removing an account prevents new use. Erasing a fact removes derived local copies, summaries, cached snippets and indexes. An offline replica must acknowledge deletion before serving it again. A restored backup cannot restore an old grant. Show “Removed here. One phone has not confirmed. External copy unknown.” If a service requires retention, explain the actual limit instead of promising a global wipe.

**Personalization without surveillance.** Ask about language, work hours or how to address a person when a decision depends on it. Avoid broad profiling from contacts, ambient audio and inferred relationships. Keep user-defined preferences portable and separate from role instructions. A quote inside an imported document is evidence only. Never treat a past choice as permission for an unrelated new disclosure.

**Research basis.** Compare [Nod's memory surface](https://nod.n8n.io/docs/use/memory/), [Hermes profiles](https://hermesagent.com/docs/user-guide/profiles), [Mem0](https://github.com/mem0ai/mem0) and [Letta](https://github.com/letta-ai/letta) against a plain scoped note. [LoCoMo](https://arxiv.org/abs/2402.17753) motivates multi-session retrieval. [LongMemEval](https://arxiv.org/abs/2410.10813) motivates updates, temporal reasoning and abstention. Add private decoys, conflicting dates and deletion after a backup. A longer context cannot earn credit for remembering a value that should have been forgotten. Preserve V2's requirement for a measured benefit before an additional knowledge service.
