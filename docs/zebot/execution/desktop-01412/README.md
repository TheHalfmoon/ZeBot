# Windows 0.14.12-dev

Application 3dd21d7407a5e071375905c2cb0b0f9c993f1783. The [portable procedure](../../../../tools/portable/README.md) verified 2,424 files. Run python -I tools/portable/chat.py PACKAGE_DIRECTORY --connections against the staged Windows package.

This [single packaged journey](chat-connections.json) created a synthetic note, checked millisecond equality of the expiration after editing only its text, rejected 366 days in the form and selected a [seven-day duration](chat-connections-duration.png). It checked the new timestamp against wall time before and after saving, reopened the panel and confirmed persistence, then deleted the note. The form reuses the W12 owner edit command, existing 1–365 day validator and revision checks. The display uses the local date and time. No timezone travel or real-time lapse was tested. Panel reopen is distinct from process restart.

The same run exercised narrow-screen MCP access, checked the [draft](chat-connections-draft.png), restored the prior zoom and draft, then revoked. [Full regression evidence](../desktop-01410/README.md) applies to 0.14.10. The [50 provider checks](../desktop-01411/providers.txt) apply to the later W11 service. No personal data, production, hosted, device or mobile certification.

The subsequent clean detached run at 4b355d2d22b8178369665fbd3f3278a8fb624c43 passed frozen offline installation, TypeScript, composition, [357 workspace tests](windows.txt) and [12 historical tests](historical.txt) with no skips. Use the [partition commands](../desktop-0143/README.md). The [intake jobs](https://github.com/TheHalfmoon/ZeBot/actions/runs/51408153188) passed for that exact revision.
