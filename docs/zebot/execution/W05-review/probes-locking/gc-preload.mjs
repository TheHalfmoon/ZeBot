// Locking-review preload: forces a full garbage collection every 200 ms in any process that loads it.
// Requires --expose-gc. Used through NODE_OPTIONS so the AW05 holder spawned by the test also collects.
if (typeof globalThis.gc === 'function') setInterval(() => globalThis.gc(), 200).unref()
