# Follow-up brief and local integration

At d93c515b the portable Windows build verified 2,442 files. Run python -I tools/portable/build.py then python -I tools/portable/chat.py PACKAGE --follow-ups. [Save](chat-task-save.json) and [resume](chat-task-resume.json) passed. The [Arabic brief](chat-task-resume-brief.png) shows overdue work from the active page. No task content is attached to a conversation or submitted to a model.

The [31 focused integration tests](integration.txt) run via node --test --test-concurrency=1 acceptance/W10.test.mjs acceptance/W16.test.mjs acceptance/W17.test.mjs. The report drill used six forced exits, repeated delivery and an independent reader. Node application guards do not prove machine-wide network isolation. W16 and W17 use local synthetic feeds only. No live alerts, no public transport and no P6 qualification.
