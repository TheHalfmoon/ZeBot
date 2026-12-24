# Paper ledger · synthetic gate

Two signed matching synthetic feeds and distinct scope checks precede an alert or paper fill. Conflict watermarks survive reopening and block stale fills.

Initial module missing at a37cd77f. Two independent reproductions showed replay after conflicting feeds or contradictory observations at the same timestamp. Both now require newer quotes. Run node --test acceptance/W37*.test.mjs for this order. The green excerpt covers the dedicated files present at the tested commit. See [red](red.txt) and [green](green.txt).

Independent reviewer audit and catalog47 passed the bounded synthetic review. The [clean Windows suite](../../desktop-01456/qualified.txt) at 3afa82ae5816202081b9ecb9afc52a29abdca79e recorded 845 passes and zero skips. [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51594741354) passed. Reproduce with the [Windows commands](../../desktop-01444/README.md) at this revision and retain the source locks and notices. See [pins](sources.json), [strict parity](strict.json) and [local observations](../../desktop-01456/README.md).

No live market comparison, trading, broker access or production authority.
