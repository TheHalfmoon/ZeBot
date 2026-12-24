# Reviewed document export and offline mobile reports

Build fc77fcb7 with `python -I tools/portable/build.py` and run `python -I tools/portable/chat.py PACKAGE --document-recovery`. The [pause](chat-document-pause.json) and [reopen](chat-document-resume.json) runs verified selection continuity and [exclusive export](chat-document-resume-export.png) in the Windows portable build.

The subsequent mobile changes accept pasted invoice JSON and provide a built-in sample. [17 checks](mobile.txt) and [offline Hermes exports](metro.json) cover local logic and bundling. The generated Android source manifest removed seven permissions and disabled backup. Native locks, merged manifest, device tests, authenticated pairing and real media remain open.

[25 wallet checks](wallet.txt) include a synthetic four-owner burst. Single submissions missed the 150 ms budget at p95 196.129 ms. The explicit batch API measured 51.7935 ms with 25 offers per transaction. No inference about live settlement or single-submit performance follows from this batch result.
