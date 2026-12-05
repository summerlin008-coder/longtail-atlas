let tailPromise: Promise<void> = Promise.resolve();
let lastCallAt = 0;

/**
 * Serializes CoinGecko / GeckoTerminal requests so parallel tab switches
 * or component mounts never burst past public unauthenticated IP limits.
 */
export function enqueueCoingeckoRequest<T>(
  minGapMs: number,
  task: () => Promise<T>,
): Promise<T> {
  const run = tailPromise.then(async () => {
    const wait = Math.max(0, lastCallAt + minGapMs - Date.now());
    if (wait > 0) {
      await new Promise((r) => setTimeout(r, wait));
    }
    try {
      return await task();
    } finally {
      lastCallAt = Date.now();
    }
  });
  tailPromise = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
