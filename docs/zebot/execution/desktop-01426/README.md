# Windows 0.14.26 regression evidence

3060de52 passed package hashes and the report smoke. The [standalone connection launch](chat-connections.json) timed out waiting for cancelled. Immediate cancellation can prevent the calculation from reaching the owner at all. Its status response then reports a connected session even though the user withdrew the preview.

An independent review identified a second race. The operation can finish while the worker is still waiting for its final host challenge. A synthetic [worker regression](cancel-red.txt) held that response, cancelled and then supplied the missing challenge. The superseded invoice rows crossed IPC. The renderer had its own sequence guard. No real account, private file or external action was involved.

Keep this failed build out of promotion. The successor must satisfy the packaged cancellation and chat-switch checks plus delayed cancellation and revocation before release.
