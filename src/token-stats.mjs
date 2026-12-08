// Server-only helper: looks up live stats for a Solana token through Firecrawl's
// Alexandria data library (provider gmgn-ai, capability crypto/token_detail).
// Never import this file from public/: it reads FIRECRAWL_API_KEY from the server
// environment, and that key must not reach the browser or the repository.
// Without a key (for example on a classroom laptop) it returns practice numbers marked sample: true.

const endpoint = 'https://api.firecrawl.dev/v2/scrape';
export const cacheMs = 5 * 60 * 1000;
// Safety limit: each live lookup spends paid Firecrawl credits, so the app makes at most
// this many real calls per rolling hour. Cached answers and sample numbers do not count.
export const liveLookupLimit = 20;
export const liveLookupWindowMs = 60 * 60 * 1000;
export const pausedMessage = 'Live coin checks are paused for now because the app reached its hourly limit. ' +
  'Please try again later.';
const solanaAddress = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export class TokenStatsError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

// Made-up numbers derived from the address, so each token shows stable sample values.
function sampleStats(address) {
  let seed = 0;
  for (const char of address) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  return {
    address,
    // Practice numbers carry no coin name: the page shows the name from its coin list.
    symbol: null,
    name: null,
    holderCount: 1000 + (seed % 49000),
    top10HolderPercent: Math.round((10 + (seed % 6000) / 100) * 100) / 100,
    devTeamPercent: ((seed >>> 8) % 2000) / 100,
    insiders: { sniperWallets: (seed >>> 4) % 900, bundlerWallets: (seed >>> 12) % 500, freshWallets: (seed >>> 16) % 800 },
    sample: true,
  };
}

// Nudges sample numbers a little for check number n (0 = first check, unchanged).
// From the 5th check on, the top 10 share steps up 2.5 points and the dev team share
// steps down 1.5 points. After 6 checks the alert styles give clearly different marks:
// Tell me fast 2, Balanced 1, Only big changes none (one from the 7th check on the top 10).
export const PRACTICE_JUMP_CHECK = 4;
const round2 = value => Math.round(value * 100) / 100;
function wiggle(stats, n) {
  if (!n) return stats;
  const step = n >= PRACTICE_JUMP_CHECK ? 2.5 : 0;
  const top10 = stats.top10HolderPercent + Math.sin(n * 1.7) * 0.6 + n * 0.15 + step;
  const dev = stats.devTeamPercent - Math.sin(n * 1.7) * 0.6 - n * 0.15 - (n >= PRACTICE_JUMP_CHECK ? 1.5 : 0);
  return { ...stats,
    top10HolderPercent: round2(Math.min(100, Math.max(0, top10))),
    devTeamPercent: round2(Math.min(100, Math.max(0, dev))) };
}

// Practice numbers for an account's check number n of this coin (0 = its first check).
// The coin box uses this, so every account sees the same practice numbers, check by check.
export function practiceStats(address, n) {
  return wiggle(sampleStats(address), n);
}

const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const count = value => (Number.isSafeInteger(value) && value >= 0 ? value : null);
// gmgn reports rates as fractions (0.2867), so convert them to a percent (28.67).
const percent = rate => (rate === null ? null : Math.round(rate * 10000) / 100);

function parseToken(address, payload) {
  const token = payload?.data?.alexandria?.[0]?.data?.tokens?.[0];
  if (!token || typeof token !== 'object') {
    throw new TokenStatsError('No token data was returned for that address.', 404);
  }
  const trade = token.trade_stat && typeof token.trade_stat === 'object' ? token.trade_stat : {};
  return {
    address,
    symbol: typeof token.symbol === 'string' ? token.symbol : null,
    name: typeof token.name === 'string' ? token.name : null,
    holderCount: finite(token.holder_count),
    top10HolderPercent: percent(finite(token.top_10_holder_rate)),
    // Share of supply the developer team still holds (0.135 -> 13.5).
    devTeamPercent: percent(finite(token.dev_team_hold_rate)),
    // Insider wallet counts from the same answer; null when gmgn leaves one out.
    insiders: {
      sniperWallets: count(trade.sniper_wallets),
      bundlerWallets: count(trade.bundler_wallets),
      freshWallets: count(trade.fresh_wallets),
    },
    sample: false,
  };
}

export function createTokenStats(options = {}) {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const clock = options.clock ?? Date.now;
  const timeoutMs = options.timeoutMs ?? 15000;
  const limit = options.liveLookupLimit ?? liveLookupLimit;
  const windowMs = options.liveLookupWindowMs ?? liveLookupWindowMs;
  const cache = new Map(); // address -> { expires, promise }
  let liveCalls = []; // times of real (paid) calls inside the current window
  const sampleChecks = new Map(); // address -> how many sample checks so far

  // Returns true and records the call if another paid lookup is allowed right now.
  function takeLiveCall(now) {
    liveCalls = liveCalls.filter(at => at > now - windowMs);
    if (liveCalls.length >= limit) return false;
    liveCalls.push(now);
    return true;
  }

  async function fetchLive(address, apiKey) {
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ alexandria: { provider: 'gmgn-ai', capability: 'crypto/token_detail',
          options: { chain: 'sol', address } } }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new TokenStatsError('The token data service could not be reached.', 503);
    }
    if (!response.ok) {
      // Do not echo the response body: keep errors short and free of request details.
      throw new TokenStatsError('The token data service answered with status ' + response.status + '.', 502);
    }
    let payload;
    try { payload = await response.json(); } catch {
      throw new TokenStatsError('The token data service sent an unreadable answer.', 502);
    }
    return parseToken(address, payload);
  }

  return {
    async lookup(address) {
      if (typeof address !== 'string' || !solanaAddress.test(address)) {
        throw new TokenStatsError('Enter a Solana token address (32–44 base58 characters).', 400);
      }
      const apiKey = env.FIRECRAWL_API_KEY?.trim();
      const now = clock();
      // Sample numbers are made up on the spot, so they have no lookup time or cache.
      if (!apiKey) {
        // Sample numbers move a little on each check, so the chart has something to show.
        const n = sampleChecks.get(address) ?? 0;
        sampleChecks.set(address, n + 1);
        return { ...wiggle(sampleStats(address), n), lookedUpAt: null, checkedAt: now, freshAt: null };
      }
      let hit = cache.get(address);
      if (!hit || hit.expires <= now) {
        // Check the limit only for real calls. Every attempt counts, even if it later fails,
        // because the request may still use credits.
        if (!takeLiveCall(now)) throw new TokenStatsError(pausedMessage, 429);
        const promise = fetchLive(address, apiKey);
        hit = { lookedUpAt: now, expires: now + cacheMs, promise };
        cache.set(address, hit);
        // Failed lookups are not remembered, so the next request tries again.
        promise.catch(() => { if (cache.get(address)?.promise === promise) cache.delete(address); });
      }
      // lookedUpAt: when the real (paid) lookup behind this answer was made. A cached answer
      // keeps its original time. freshAt: when the cache expires and new numbers can be fetched.
      const stats = await hit.promise;
      return { ...stats, lookedUpAt: hit.lookedUpAt, checkedAt: now, freshAt: hit.expires };
    },
    clearCache() { cache.clear(); },
  };
}
