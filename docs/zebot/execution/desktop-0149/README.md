# Windows 0.14.9-dev

Revision 6ce3f7490af2c9a6d61e51389474e3a080e5ab64. [Build](../../../../tools/portable/README.md) then run python -I tools/portable/chat.py PACKAGE_DIRECTORY --connections. The verifier checked 2,424 files and [one packaged connection phase](chat-connections.json), including a [preview](chat-connections-prompt.png), stale selection removal, calculation, cancel, reconnect and revoke. No full launch suite at this revision.

[23 SDK tests](sdk.txt) ran on Windows with ZEBOT_MCP_STAGE set to the verified local stage and node --test --test-concurrency=1 against the expanded acceptance/W13*.test.mjs list. The report peer exposes MCP prompts/list and prompts/get. Tests cover English and Arabic, tampered messages, grant boundaries and interruption. See [scope](../../../../packages/mcp/README.md). Only three local fixture files are supported.
