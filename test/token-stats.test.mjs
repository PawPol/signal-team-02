import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTokenStats, cacheMs, liveLookupLimit, liveLookupWindowMs } from '../src/token-stats.mjs';

const address = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const fakeKey = 'test-key-not-real';

function fakeFetch(token = { symbol: 'SAMO', name: 'Samoyed Coin', holder_count: 33836, top_10_holder_rate: 0.2867 }) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 200, json: async () => ({ success: true, data: { alexandria: [{ data: { tokens: [token] } }] } }) };
  };
  return { fetch, calls };
}

test('without a key it returns stable sample numbers and never calls the network', async () => {
  const fetch = async () => { throw new Error('network must not be used'); };
  const stats = createTokenStats({ env: {}, fetch, clock: () => 1_000_000 });
  const first = await stats.lookup(address);
  assert.equal(first.sample, true);
  assert.equal(typeof first.holderCount, 'number');
  assert.ok(first.top10HolderPercent >= 0 && first.top10HolderPercent <= 100);
  // A fresh helper starts from the same sample numbers.
  assert.deepEqual(await createTokenStats({ env: {}, fetch, clock: () => 1_000_000 }).lookup(address), first);
  // Later checks move a little, so the chart has something to show, and stay marked as sample.
  const second = await stats.lookup(address);
  assert.equal(second.sample, true);
  assert.notEqual(second.top10HolderPercent, first.top10HolderPercent);
  assert.ok(Math.abs(second.top10HolderPercent - first.top10HolderPercent) < 2);
  assert.ok(second.devTeamPercent >= 0 && second.devTeamPercent <= 100);
});

test('with a key it posts the Alexandria request and returns the token stats as a percent', async () => {
  const { fetch, calls } = fakeFetch();
  const stats = createTokenStats({ env: { FIRECRAWL_API_KEY: fakeKey }, fetch, clock: () => 1_000_000 });
  const result = await stats.lookup(address);
  assert.deepEqual(result, { address, symbol: 'SAMO', name: 'Samoyed Coin', holderCount: 33836,
    top10HolderPercent: 28.67, devTeamPercent: null,
    insiders: { sniperWallets: null, bundlerWallets: null, freshWallets: null }, sample: false,
    lookedUpAt: 1_000_000, checkedAt: 1_000_000, freshAt: 1_000_000 + cacheMs });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.firecrawl.dev/v2/scrape');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer ' + fakeKey);
  assert.deepEqual(JSON.parse(calls[0].init.body), { alexandria: { provider: 'gmgn-ai',
    capability: 'crypto/token_detail', options: { chain: 'sol', address } } });
  assert.ok(!JSON.stringify(result).includes(fakeKey), 'The key must not appear in the result.');
});

test('each token answer is remembered for five minutes', async () => {
  const { fetch, calls } = fakeFetch();
  let now = 1_000_000;
  const stats = createTokenStats({ env: { FIRECRAWL_API_KEY: fakeKey }, fetch, clock: () => now });
  await Promise.all([stats.lookup(address), stats.lookup(address)]);
  now += cacheMs - 1;
  const cached = await stats.lookup(address);
  assert.equal(calls.length, 1, 'Repeat lookups inside five minutes reuse the saved answer.');
  assert.equal(cached.lookedUpAt, 1_000_000, 'A cached answer keeps the time of its real lookup.');
  assert.equal(cached.freshAt - cached.checkedAt, 1, 'It also says how long until fresh numbers.');
  await stats.lookup('So11111111111111111111111111111111111111112');
  assert.equal(calls.length, 2, 'A different token is looked up separately.');
  now += 1;
  await stats.lookup(address);
  assert.equal(calls.length, 3, 'After five minutes the token is looked up again.');
});

test('failures are reported without the key and are not cached', async () => {
  let calls = 0;
  const fetch = async () => { calls++; return { ok: false, status: 401, json: async () => ({}) }; };
  const stats = createTokenStats({ env: { FIRECRAWL_API_KEY: fakeKey }, fetch });
  await assert.rejects(stats.lookup(address), error => error.status === 502 && !error.message.includes(fakeKey));
  await assert.rejects(stats.lookup(address));
  assert.equal(calls, 2);
});

test('bad addresses and empty answers are rejected', async () => {
  const empty = async () => ({ ok: true, status: 200, json: async () => ({ data: { alexandria: [{ data: { tokens: [] } }] } }) });
  const stats = createTokenStats({ env: { FIRECRAWL_API_KEY: fakeKey }, fetch: empty });
  await assert.rejects(stats.lookup('not an address'), { status: 400 });
  await assert.rejects(stats.lookup('0x' + 'a'.repeat(40)), { status: 400 });
  await assert.rejects(stats.lookup(address), { status: 404 });
});

// Makes a different valid Solana address for each number, so no answer comes from the cache.
function addressFor(n) {
  const digits = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let suffix = '';
  do { suffix = digits[n % digits.length] + suffix; n = Math.floor(n / digits.length); } while (n > 0);
  return address.slice(0, 44 - suffix.length) + suffix;
}

test('at most 20 paid lookups per hour; cached answers and sample numbers do not count', async () => {
  assert.equal(liveLookupLimit, 20);
  const { fetch, calls } = fakeFetch();
  let now = 5_000_000;
  const stats = createTokenStats({ env: { FIRECRAWL_API_KEY: fakeKey }, fetch, clock: () => now });
  for (let i = 0; i < liveLookupLimit; i++) {
    await stats.lookup(addressFor(i));
    await stats.lookup(addressFor(i)); // cached: free
  }
  assert.equal(calls.length, liveLookupLimit);

  await assert.rejects(stats.lookup(addressFor(999)),
    error => error.status === 429 && /paused/.test(error.message) && /try again later/i.test(error.message));
  assert.equal(calls.length, liveLookupLimit, 'No paid call is made once the limit is reached.');
  await stats.lookup(addressFor(0));
  assert.equal(calls.length, liveLookupLimit, 'Cached answers still work while paused.');

  const sampleOnly = createTokenStats({ env: {}, fetch: async () => { throw new Error('no network'); } });
  for (let i = 0; i < liveLookupLimit + 5; i++) assert.equal((await sampleOnly.lookup(addressFor(i))).sample, true);

  now += liveLookupWindowMs;
  await stats.lookup(addressFor(999));
  assert.equal(calls.length, liveLookupLimit + 1, 'After an hour, live lookups resume.');
});

test('failed paid lookups still count toward the hourly limit', async () => {
  let calls = 0;
  const fetch = async () => { calls++; return { ok: false, status: 500, json: async () => ({}) }; };
  const stats = createTokenStats({ env: { FIRECRAWL_API_KEY: fakeKey }, fetch, liveLookupLimit: 2 });
  await assert.rejects(stats.lookup(address), { status: 502 });
  await assert.rejects(stats.lookup(address), { status: 502 });
  await assert.rejects(stats.lookup(address), { status: 429 });
  assert.equal(calls, 2);
});

test('the same answer also gives the dev team share as a percent and the insider wallet counts', async () => {
  const { fetch, calls } = fakeFetch({ symbol: 'BONK', name: 'Bonk', top_10_holder_rate: 0.3412, dev_team_hold_rate: 0.135,
    trade_stat: { sniper_wallets: 911, bundler_wallets: 475, fresh_wallets: 744, whale_wallets: 42 } });
  const stats = createTokenStats({ env: { FIRECRAWL_API_KEY: fakeKey }, fetch });
  const result = await stats.lookup(address);
  assert.equal(result.devTeamPercent, 13.5);
  assert.equal(result.top10HolderPercent, 34.12);
  assert.deepEqual(result.insiders, { sniperWallets: 911, bundlerWallets: 475, freshWallets: 744 });
  assert.equal(calls.length, 1);
});

test('without a key the sample numbers include a dev team share and insider counts', async () => {
  const stats = createTokenStats({ env: {}, fetch: async () => { throw new Error('no network'); } });
  const result = await stats.lookup(address);
  assert.ok(result.devTeamPercent >= 0 && result.devTeamPercent <= 100);
  for (const n of Object.values(result.insiders)) assert.ok(Number.isInteger(n) && n >= 0);
});
