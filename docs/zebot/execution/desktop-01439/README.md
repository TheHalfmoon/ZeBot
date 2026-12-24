# Windows desktop 0.14.39-dev

[52dc657a](https://github.com/TheHalfmoon/ZeBot/commit/52dc657a275874102a9a23f611a79c4c62881c7e) passed the [20 action checks](chat-actions.json) with python -I tools/portable/chat.py <package-directory> --actions. [English](chat-actions-shortcuts-en.png) and [Arabic](chat-actions-shortcuts-ar.png) both accept Ctrl+Shift+P then Ctrl with a digit. DOM key events verify scoped behavior. Native keyboard handling remains open.

[First launch](failed-first.json) stopped on a test comparing the old device label to the entire button including the new shortcut. The [CI harness](https://github.com/TheHalfmoon/ZeBot/actions/runs/51565885083) also lacked dataset support. Retain both failures. See [follow-up](../desktop-01440/README.md).
