# Windows desktop 0.14.38-dev

[dae5dc3e](https://github.com/TheHalfmoon/ZeBot/commit/dae5dc3edae2294103eea8731f9fda369d653c66) passed [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51565121673), portable report smoke, 2,424 file checks and the packaged 100,000-turn history scenario.

Run python -I tools/portable/build.py followed by python -I tools/portable/chat.py <package-directory> --history. The probe alone requests Electron offscreen painting at 60 Hz. It retains the same 1080 × 830 window configuration and 100 sequential scroll movements as [the initial run](../desktop-01437/chat-history.json). The normal application and other launches retain native rendering.

[100 raw samples](chat-history.json) gave 16.6 ms minimum, 16.7 ms median, 16.7 ms nearest-rank p95 and 16.8 ms peak. [Paging](chat-history-bounded.png) and composer focus passed again. The difference from 1,016.6 ms hidden p95 is consistent with hidden-window throttling. These are animation callback intervals in the offscreen renderer. Foreground frame presentation, input latency and class-wide P3 qualification remain open.
