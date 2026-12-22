// Preload for holder-gc.mjs: forces full garbage collections in the holder process (requires --expose-gc).
setInterval(() => globalThis.gc(), 200).unref()
