# Restore and repair · synthetic gate

AW32 rejects stale backups without live authorization and deletion proof. Rollback keeps the witnessed store. Local P2 p95 was 18.953 ms across 100 orderly reopens and idempotent repair of one fact.

The restore module was absent at 4251a22. Both tests passed after integration. With the SDK stage configured run node --test acceptance/W32.test.mjs at the tested revision. The red transcript predates the fix. See [red](red.txt) and [green](green.txt).

Independent reviewer bridge31review passed the bounded synthetic review. The [clean Windows suite](../../desktop-01446/qualified.txt) at 7c6d69c2f4053d37fd4bea94d55fbc6d024c1517 recorded 602 passes and zero skips. [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51580859626) passed. Reproduce with the [Windows commands](../../desktop-01444/README.md) at this revision and retain the source locks and notices. See [pins](sources.json), [strict parity](strict.json) and [local observations](../../desktop-01446/README.md).

Qualify large stores, physical failures, formal P2 and X11 human recovery.
