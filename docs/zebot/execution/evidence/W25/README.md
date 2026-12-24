# Wallet reservations · synthetic gate

The synthetic handoff binds the actor and quote. Four concurrent queues reserved 100 offers with batches of 25 at p95 48.7928 ms against the 150 ms budget. The single-submit baseline missed at 180.1623 ms.

The bounded reservation API was absent in ed5e58ad. Earlier single-submit bursts also exceeded the budget. Run node --test acceptance/W25*.test.mjs for this order. The green excerpt covers the dedicated files in the clean run. See [red](red.txt) and [green](green.txt).

Independent reviewer catalog47 passed the bounded synthetic review. The [clean Windows suite](../../desktop-01454/qualified.txt) at a37cd77f9a44a9b661958093ab04535a744d5e28 recorded 775 passes and zero skips. [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51590058219) passed. Reproduce with the [Windows commands](../../desktop-01444/README.md) at this revision and retain the source locks and notices. See [pins](sources.json), [strict parity](strict.json) and [local observations](../../desktop-01454/README.md).

Retain the single-submit performance gap. Continue only with isolated issuer and paper-trading fixtures. No financial authority.
