# Reviewed skill studio · synthetic gate

Versioned imports, signed rollback, drift review, first-submit stop, scheduling and atomic ownership checks passed. Four studios interleaved one hundred previews at 3.33 ms p95. No imported code executed.

A changed activation left cleanup reporting an active binding. Reopening could also allow the prior studio to replace a review. Both paths now refuse stale handles. Run node --test acceptance/W22.test.mjs for the order. The green file is its unmodified excerpt from the clean run. Supplementary 100-event diagnostics, where used, are in [local measurements](../../desktop-01453/measure.txt) from fc77fcb7. See [red](red.txt) and [green](green.txt).

Independent reviewer devices44 passed the bounded synthetic review. The [clean Windows suite](../../desktop-01452/qualified.txt) at ed5e58ad58a62c20f023c6ef5bca4d9d4e29bf37 recorded 754 passes and zero skips. [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51588108890) passed. Reproduce with the [Windows commands](../../desktop-01444/README.md) at this revision and retain the source locks and notices. See [pins](sources.json), [strict parity](strict.json) and [local observations](../../desktop-01452/README.md).

Qualify user-facing studio controls, native execution boundaries and P6 dispatch.
