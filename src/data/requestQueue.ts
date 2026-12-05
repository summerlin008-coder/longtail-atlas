type QueueChannel = 'coingecko' | 'geckoterminal';

const tails: Record<QueueChannel, Promise<void>> = {
  coingecko: Promise.resolve(),
  geckoterminal: Promise.resolve(),
};

const lastCallAt: Record<QueueChannel, number> = {
  coingecko: 0,
  geckoterminal: 0,
};

function enqueueOnChannel<T>(
  channel: QueueChannel,
  minGapMs: number,
  task: () => Promise<T>,
): Promise<T> {
  const run = tails[channel].then(async () => {
    const wait = Math.max(0, lastCallAt[channel] + minGapMs - Date.now());
    if (wait > 0) {
      await new Promise((r) => setTimeout(r, wait));
    }
    try {
      return await task();
    } finally {
      lastCallAt[channel] = Date.now();
    }
  });
  tails[channel] = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/**
 * Isolated queue for CoinGecko REST v3 endpoints.
 */
export function enqueueCoingeckoRequest<T>(
  minGapMs: number,
  task: () => Promise<T>,
): Promise<T> {
  return enqueueOnChannel('coingecko', minGapMs, task);
}

/**
 * Isolated queue for GeckoTerminal v2 endpoints so pool/holder traffic
 * never blocks CoinGecko market endpoints (and vice-versa).
 */
export function enqueueGeckoterminalRequest<T>(
  minGapMs: number,
  task: () => Promise<T>,
): Promise<T> {
  return enqueueOnChannel('geckoterminal', minGapMs, task);
}
