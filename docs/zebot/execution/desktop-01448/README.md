# Desktop document recovery

Build e63b8044 on Windows with python -I tools/portable/build.py. Run python -I tools/portable/chat.py PACKAGE --document-recovery. The manifest verified 2,441 files. [CI passed](https://github.com/TheHalfmoon/ZeBot/actions/runs/51584078844).

The [pause](chat-document-pause.json) preserved the original draft and a 50 percent checkpoint across an Arabic to English change. [Resume](chat-document-resume.json) rejected changed bytes, verified the original and [displayed a citation](chat-document-resume-citation.png) before insertion. The oversized second line had no citation. The resulting draft contained one copy. The [focused suite](reviewed.txt) covers multiple selected files, conflicting quotes, removal and missing lines. No external documents, remote model or public connectors were used.
