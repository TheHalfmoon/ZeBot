# Windows portable 0.14.2-dev

[Application revision](https://github.com/TheHalfmoon/ZeBot/commit/af7fecc07f742ec068355641f62e4ff51700cac1) · [Reproduction instructions](../../../../tools/portable/README.md) · [20 focused tests](focused.txt)

All 2,422 packaged files matched the manifest. Five launches completed on one synthetic disposable profile, producing 50 screenshots. The fixture chooser supplies generated local paths. Tests overlap the [previous run](../desktop-0141/README.md).

[First launch](chat-first.json) · [Reopen](chat-reopen.json) · [Connections](chat-connections.json) · [File transfer](chat-deleted.json) · [Recovery](chat-resume.json)

## Arithmetic and failures

* [English preview](chat-reopen-invoice-lines.png) and [Arabic preview](chat-reopen-invoice-ar.png) show a 42 USD subtotal and a line claiming 28 where multiplication yields 25. Removing the CSV clears the check before inserting the other file. This feature reuses W30 documents.mjs and W06 all-or-nothing validation with the exact W11 calculator. Original logic fills the gap for a narrow literal CSV schema. Use invoice,quantity,unit_price,currency,amount with 1–64 rows, a single invoice and currency per file, positive integer quantities and unquoted decimal prices. No tax, discount, authenticity or cross-file row equivalence is asserted. Comparisons across files check only subtotal and currency for the same ID.
* [A wrong answer](chat-reopen-invoice.png) shows the bundled sample net of SAR 95.00 above an erroneous model reply of 15.00. This motivated the subsequent direct routing change. The screenshot and transcript preserve the defect.
* Both Quick and Council mentioned 42 on the conflicting memo example. Council took 32,105 ms and Quick 4,637 ms. Neither is an authoritative calculator.
* [Redaction fix](https://github.com/TheHalfmoon/ZeBot/commit/3f5d6a3ed2fdf788aca171a54ddfbcb45dc85496) reuses W04 word filtering with a single split array. Preserve the previous raw word before masking. Independent review found a regression when one masked token ended in Authorization. A permanent case covers this boundary. PB23 passed with the original per-input bound intact.
