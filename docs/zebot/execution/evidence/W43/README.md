# Channel and notification adapters · synthetic gate

Ten local channel fixtures covered signed edits, replay, quiet intervals, recovery and private delivery. The clean log includes 100 local feed enqueues.

Delayed cancellation and permission races could retain stale delivery. Cancellation persists and both permission reads require the same generation. Run node --test acceptance/W43*.test.mjs for this order. The green excerpt covers the dedicated files present at the tested commit. See [red](red.txt) and [green](green.txt).

Independent reviewer audit passed the bounded synthetic review. The [clean Windows suite](../../desktop-01457/qualified.txt) at f38d1c297f8505a6c8688903d6ddac095ac8832b recorded 888 passes and zero skips. [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51597715122) passed. Reproduce with the [Windows commands](../../desktop-01444/README.md) at this revision and retain the source locks and notices. See [pins](sources.json), [strict parity](strict.json) and [local observations](../../desktop-01457/README.md).

Qualify live provider consent, callbacks, push delivery, real device timing and permissions separately.
