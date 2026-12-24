# Report recovery · synthetic gate

Six forced exits, 100 repeated deliveries each, separate decision views and independent receipt and file checks. End-to-end cut tests including both processes took 1.61–3.25 seconds. The owner rechecks the reviewed teaching binding before unsent recovery.

The initial vertical worker was missing. Further review found stale teaching after a reserved exit. Drift, replacement and reapproval now hold the unsent request. Run node --test acceptance/W10.test.mjs for the order. The green file is its unmodified excerpt from the clean run. Supplementary 100-event diagnostics, where used, are in [local measurements](../../desktop-01453/measure.txt) from fc77fcb7. See [red](red.txt) and [green](green.txt).

Independent reviewer stream31review passed the bounded synthetic review. The [clean Windows suite](../../desktop-01452/qualified.txt) at ed5e58ad58a62c20f023c6ef5bca4d9d4e29bf37 recorded 754 passes and zero skips. [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51588108890) passed. Reproduce with the [Windows commands](../../desktop-01444/README.md) at this revision and retain the source locks and notices. See [pins](sources.json), [strict parity](strict.json) and [local observations](../../desktop-01452/README.md).

Observe outbound traffic outside the process and qualify durable restart, physical power loss and formal P2. The permission-restricted reader is separate from the instrumented writer.
