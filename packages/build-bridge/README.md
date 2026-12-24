# Build bridge · synthetic adaptations

AUTH-1 covers the following pinned inputs. No upstream service, checkout mutation or production signing path is included.

- C08 apps/web/src/components/chat/zeBot.ts at dac15f2df131f5e6c1074fd84d999c76ee749e29, blob 0e52a2e298bd0743ecdc0d197344629a23be763f. Bilingual prefix and explicit plan, explain, review and edit routing.
- C09 apps/web/src/components/chat/useComposerSend.ts at dac15f2df131f5e6c1074fd84d999c76ee749e29, blob 8cfafb501ad09b253671ce7f3218f6d5acd9606d. Text-only composer guard. Reject changed selections and attachments.
- C16 apps/server/src/orchestration-v2/RunReceiptReconciler.ts at dac15f2df131f5e6c1074fd84d999c76ee749e29, blob a5a85e04c8c04c50010dae2ab821b752a3b7c124. Persist an isolated child ID before submission and reconcile by ID only.
- C42 src/evidence/manifest.ts at f9b539c6449277fa6c25021cd7a94ae5bf093b88, blob 5d368fcf8ede1e6656da41094b225ebdb4bc54d4. Reuse the observed manifest_sha256 field. Local unsigned replay only. No signature, CAS or assurance module.

The first three inputs come from TheHalfmoon/Zain. Preserve the [T3 Code notice](../teams/T3-Code-LICENSE.txt). The final input is from TheHalfMoon/Ascout, [Apache 2.0](Ascout-LICENSE.txt). Its manifest imports the envelope type from another module. No such module was imported. Check upstream notices and nested grants again before public redistribution.

The local adapter accepts the checkout discount fixture only. It compares an inert JSON setting in a disposable copy, retains the owner’s original bytes and sends nothing for publication. Live Zain Build and project qualification remain open.
