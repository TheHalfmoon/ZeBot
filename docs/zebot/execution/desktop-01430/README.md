# Windows desktop 0.14.30-dev

[95f5b832](https://github.com/TheHalfmoon/ZeBot/commit/95f5b8327757a0bbd51ca8dc2edd29233dc7d28a) passed [all three CI jobs](https://github.com/TheHalfmoon/ZeBot/actions/runs/51558388528), report smoke, all 2,424 package hashes and all five launches. From this revision run python -I tools/portable/build.py then python -I tools/portable/chat.py <package-directory> with the approved stage and local Ollama on port 11435.

[First](chat-first.json) · [Reopen](chat-reopen.json) · [Connections](chat-connections.json) · [Deletion](chat-deleted.json) · [Resume](chat-resume.json)

Quick Actions adapts the W06 report palette and invokes existing controls. Open it with the sidebar button or Ctrl+Shift+P. Ctrl+K still searches conversation messages. Search in either language, move with arrow keys and press Enter to choose. [Arabic results for an English query](chat-first-actions-ar.png) and an Arabic search for the device simulator in English passed. Run node --test acceptance/W30.actions.test.mjs for diacritics, IME, repeat and disabled-action cases. These checks use synthetic keyboard events. Human assistive-technology and physical touch qualification remain open.
