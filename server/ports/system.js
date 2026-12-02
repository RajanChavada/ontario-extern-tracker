// The real clock and the real random source.

/** @type {import('../types.js').Clock} */
export const systemClock = { now: () => Math.floor(Date.now() / 1000) };

/** @type {import('../types.js').Random} */
export const systemRandom = { bytes: (n) => crypto.getRandomValues(new Uint8Array(n)) };
