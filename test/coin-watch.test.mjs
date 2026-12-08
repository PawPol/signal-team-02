import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../src/service.mjs';
import { useTokenStats, initialState } from '../src/track.mjs';
import { createTokenStats } from '../src/token-stats.mjs';
import { alertStyle, coinWatchView } from '../src/coin-watch.mjs';
import { applyStudent } from '../src/student-feature.mjs';

// Every lookup here is fake, so the tests never use the internet, a real key or the real clock.
const bonk = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const samo = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const bonkToken = { symbol: 'BONK', name: 'Bonk', holder_count: 900000, top_10_holder_rate: 0.3412,
  dev_team_hold_rate: 0.135, trade_stat: { sniper_wallets: 911, bundler_wallets: 475, fresh_wallets: 744 } };
const samoToken = { symbol: 'SAMO', name: 'Samoyed Coin', holder_count: 33836, top_10_holder_rate: 0.2867,
  dev_team_hold_rate: 0, trade_stat: { sniper_wallets: 12, bundler_wallets: 3, fresh_wallets: 40 } };
const MIN = 60 * 1000;

function check(service, state, address, extra = {}) {
  return service.handle({ method: 'POST', headers: { 'content-type': 'application/json', host: 'localhost' },
    body: { op: 'demo', state, action: 'coinCheck', input: { address, ...extra } } });
}
function liveFetch(tokens) {
  const calls = [];
  const fetch = async (url, init) => {
    const { address } = JSON.parse(init.body).alexandria.options;
    calls.push(address);
    const token = typeof tokens[address] === 'function' ? tokens[address]() : tokens[address];
    return { ok: true, status: 200, json: async () => ({ data: { alexandria: [{ data: { tokens: token ? [token] : [] } }] } }) };
  };
  return { fetch, calls };
}
function setup(t, options) {
  useTokenStats(createTokenStats(options));
  t.after(() => useTokenStats(null));
  const service = createService({ env: { CLASSROOM_DB: ':memory:' } });
  t.after(() => service.close());
  return service;
}

test('Check now saves the top 10 holder share for the picked coin, from the server lookup only', async t => {
  const { fetch, calls } = liveFetch({ [bonk]: bonkToken });
  const service = setup(t, { env: { FIRECRAWL_API_KEY: 'test-key-not-real' }, fetch, clock: () => 1_000_000 });
  // A number typed into the request is ignored: the server's lookup wins.
  const result = await check(service, undefined, ' ' + bonk + ' ', { top10: 99 });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  const box = result.data.view.coinWatch;
  assert.equal(box.last, bonk);
  assert.equal(box.note, '');
  assert.equal(box.coins[bonk].coin, 'BONK');
  assert.equal(box.coins[bonk].sample, false);
  assert.deepEqual(box.coins[bonk].checks.map(c => c.top10), [34.12]);
  assert.deepEqual(calls, [bonk]);
  assert.ok(!JSON.stringify(result.data).includes('test-key-not-real'), 'The key never reaches the browser.');
});

test('a repeat click within 5 minutes adds nothing and gives a calm note, not an error', async t => {
  let now = 1_000_000;
  const { fetch, calls } = liveFetch({ [bonk]: bonkToken });
  const service = setup(t, { env: { FIRECRAWL_API_KEY: 'test-key-not-real' }, fetch, clock: () => now });
  const first = await check(service, undefined, bonk);
  now += 2 * MIN + 10 * 1000; // 2 min 50 s of the 5 minutes left
  const repeat = await check(service, first.data.demoState, bonk);
  assert.equal(repeat.status, 200, JSON.stringify(repeat.data));
  assert.equal(repeat.data.view.coinWatch.note, 'Checked. New numbers come every 5 minutes, next in about 3 minutes.');
  assert.equal(repeat.data.view.coinWatch.coins[bonk].checks.length, 1);
  now = 1_000_000 + 4 * MIN + 30 * 1000; // 30 s left rounds up to one minute
  const soon = await check(service, repeat.data.demoState, bonk);
  assert.equal(soon.data.view.coinWatch.note, 'Checked. New numbers come every 5 minutes, next in about 1 minute.');
  now = 1_000_000 + 5 * MIN; // new numbers
  const fresh = await check(service, soon.data.demoState, bonk);
  assert.equal(fresh.data.view.coinWatch.note, '');
  assert.equal(fresh.data.view.coinWatch.coins[bonk].checks.length, 2);
  assert.equal(calls.length, 2, 'Only the first and the fresh lookups were paid for.');
});

test('each coin keeps its own list of checks', async t => {
  let now = 1_000_000;
  const { fetch } = liveFetch({ [bonk]: bonkToken, [samo]: samoToken });
  const service = setup(t, { env: { FIRECRAWL_API_KEY: 'test-key-not-real' }, fetch, clock: () => now });
  const a = await check(service, undefined, bonk);
  const b = await check(service, a.data.demoState, samo);
  now += 6 * MIN;
  const c = await check(service, b.data.demoState, bonk);
  const box = c.data.view.coinWatch;
  assert.equal(box.last, bonk);
  assert.equal(box.coins[bonk].checks.length, 2);
  assert.deepEqual(box.coins[samo].checks.map(x => x.top10), [28.67]);
  assert.equal(box.coins[samo].coin, 'SAMO');
});

test('without a key, practice numbers are used, marked as practice, and move a little on each check', async t => {
  let now = 1_000_000;
  const service = setup(t, { env: {}, fetch: async () => { throw new Error('no network in tests'); }, clock: () => now });
  const first = await check(service, undefined, bonk);
  now += 1000;
  const second = await check(service, first.data.demoState, bonk);
  const entry = second.data.view.coinWatch.coins[bonk];
  assert.equal(entry.sample, true);
  assert.equal(entry.checks.length, 2, 'Practice numbers are always new, so every check is saved.');
  assert.notEqual(entry.checks[0].top10, entry.checks[1].top10);
});

test('practice numbers show one big top 10 jump within 6 quick checks, so the card can show its mark', async t => {
  const service = setup(t, { env: {}, fetch: async () => { throw new Error('no network in tests'); } });
  for (const address of [bonk, samo]) {
    let state;
    for (let i = 0; i < 5; i++) state = (await check(service, state, address)).data.demoState;
    const jumps = (await check(service, state, address)).data.view.coinWatch.coins[address].jumps.top10;
    assert.equal(jumps.length, 1);
    assert.equal(jumps[0].up, true);
  }
});

test('a bad address, an unknown coin and the hourly limit give friendly messages and save nothing', async t => {
  let now = 1_000_000;
  const { fetch, calls } = liveFetch({ [bonk]: bonkToken });
  const service = setup(t, { env: { FIRECRAWL_API_KEY: 'test-key-not-real' }, fetch, clock: () => now, liveLookupLimit: 2 });
  for (const address of ['not an address', '0x' + 'a'.repeat(40)]) {
    const bad = await check(service, undefined, address);
    assert.equal(bad.status, 400);
    assert.match(bad.data.error, /doesn't look right/);
  }
  const empty = await check(service, undefined, '');
  assert.match(empty.data.error, /Paste the coin address first/);
  const unknown = await check(service, undefined, samo);
  assert.equal(unknown.status, 404);
  assert.match(unknown.data.error, /No coin was found/);
  const ok = await check(service, undefined, bonk);
  assert.equal(ok.status, 200);
  now += 6 * MIN;
  const paused = await check(service, ok.data.demoState, bonk);
  assert.equal(paused.status, 429);
  assert.match(paused.data.error, /paused/);
  assert.equal(paused.data.demoState, undefined);
  assert.equal(calls.length, 2, 'No paid call is made while paused.');
});

test('the change detector, with fixed settings, marks a big jump and ignores small wiggles', async t => {
  let now = 1_000_000;
  const rates = [0.300, 0.302, 0.299, 0.321, 0.323, 0.322, 0.324];
  let i = 0;
  const { fetch } = liveFetch({ [bonk]: () => ({ ...bonkToken, top_10_holder_rate: rates[i++] }) });
  const service = setup(t, { env: { FIRECRAWL_API_KEY: 'test-key-not-real' }, fetch, clock: () => now });
  let state, result;
  const times = [];
  for (let n = 0; n < rates.length; n++) {
    result = await check(service, state, bonk);
    state = result.data.demoState;
    times.push(result.data.view.coinWatch.coins[bonk].checks.at(-1).at);
    if (n === 2) assert.deepEqual(result.data.view.coinWatch.coins[bonk].jumps.top10, [], 'Small wiggles are not jumps.');
    now += 6 * MIN;
  }
  const entry = result.data.view.coinWatch.coins[bonk];
  assert.deepEqual(entry.jumps.top10, [{ at: times[3], up: true }]);
});

test('the same Check now also saves the dev team share, with one lookup and its own jump marker', async t => {
  let now = 1_000_000;
  const devRates = [0.135, 0.135, 0.134, 0.112, 0.091, 0.074];
  let i = 0;
  const { fetch, calls } = liveFetch({ [bonk]: () => ({ ...bonkToken, dev_team_hold_rate: devRates[i++] }), [samo]: samoToken });
  const service = setup(t, { env: { FIRECRAWL_API_KEY: 'test-key-not-real' }, fetch, clock: () => now });
  let state, result;
  for (let n = 0; n < devRates.length; n++) {
    result = await check(service, state, bonk, { devTeam: 99 });
    state = result.data.demoState;
    now += 6 * MIN;
  }
  const entry = result.data.view.coinWatch.coins[bonk];
  assert.deepEqual(entry.checks.map(c => c.devTeam), [13.5, 13.5, 13.4, 11.2, 9.1, 7.4]);
  assert.deepEqual(entry.checks.map(c => c.top10), Array(6).fill(34.12));
  assert.equal(calls.length, 6, 'One lookup per check gives both numbers.');
  assert.deepEqual(entry.jumps.devTeam, [{ at: entry.checks[3].at, up: false }]);
  assert.deepEqual(entry.jumps.top10, []);
  const samoCheck = await check(service, state, samo);
  assert.equal(samoCheck.data.view.coinWatch.coins[samo].checks[0].devTeam, 0, 'Older coins can show 0%.');
});

test('a coin with no dev team figure still saves the top 10 holder share', async t => {
  const { fetch } = liveFetch({ [bonk]: { symbol: 'BONK', top_10_holder_rate: 0.3412 } });
  const service = setup(t, { env: { FIRECRAWL_API_KEY: 'test-key-not-real' }, fetch, clock: () => 1_000_000 });
  const result = await check(service, undefined, bonk);
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.deepEqual(result.data.view.coinWatch.coins[bonk].checks.map(c => [c.top10, c.devTeam]), [[34.12, null]]);
});

test('the latest insider wallet counts come from the same answer', async t => {
  let now = 1_000_000;
  const { fetch, calls } = liveFetch({ [bonk]: bonkToken, [samo]: { symbol: 'SAMO', top_10_holder_rate: 0.2867 } });
  const service = setup(t, { env: { FIRECRAWL_API_KEY: 'test-key-not-real' }, fetch, clock: () => now });
  const first = await check(service, undefined, bonk, { insiders: { sniperWallets: 1 } });
  assert.deepEqual(first.data.view.coinWatch.coins[bonk].insiders,
    { sniperWallets: 911, bundlerWallets: 475, freshWallets: 744 });
  const none = await check(service, first.data.demoState, samo);
  assert.equal(none.data.view.coinWatch.coins[samo].insiders, null, 'No counts: no sentence.');
  assert.equal(calls.length, 2);
});

test('two accounts on one laptop get the same practice numbers, check by check', async t => {
  const service = setup(t, { env: {}, fetch: async () => { throw new Error('no network in tests'); } });
  let first, second;
  for (let i = 0; i < 3; i++) {
    first = (await check(service, first, bonk)).data.demoState;
    second = (await check(service, second, bonk)).data.demoState;
  }
  const numbers = state => state.coinWatch.coins[bonk].checks.map(c => [c.top10, c.devTeam]);
  assert.deepEqual(numbers(first), numbers(second));
});

test('the alert style saved last on your own workshop card sets your big jump marks', async t => {
  const service = setup(t, { env: {}, fetch: async () => { throw new Error('no network in tests'); } });
  let state;
  for (let i = 0; i < 6; i++) state = (await check(service, state, bonk)).data.demoState;
  const card = choice => ({ choice, observations: {}, offer: null, nextDecision: 1 });
  const marks = {};
  for (const choice of ['', 'quick', 'balanced', 'steady']) {
    // Another card saved earlier must not count: only the card saved last does.
    const mine = { ...state, student: { cards: { 'early-alert': card('steady'), 'first-choice': card(choice) }, lastSaved: 'first-choice' } };
    const view = coinWatchView(mine);
    const coin = view.coins[bonk];
    assert.deepEqual(coin.style, view.style);
    marks[choice || 'none'] = [view.style.label, coin.jumps.top10.length, coin.jumps.devTeam.length];
  }
  assert.deepEqual(marks, {
    none: ['Balanced', 1, 1],
    quick: ['Tell me fast', 2, 2],
    balanced: ['Balanced', 1, 1],
    steady: ['Only big changes', 0, 0],
  });
  assert.equal(alertStyle({ ...state, student: { cards: { 'first-choice': card('steady') } } }).id, 'balanced',
    'Before any save works, everyone sees Balanced.');
});

test('saving a style on your workshop card changes your marks once your Tuesday save works', () => {
  const state = initialState();
  let saved = true;
  try {
    applyStudent(state, 'student.save', { feature: 'first-choice', choice: 'steady' });
  } catch {
    saved = false; // saveChoice is still the Tuesday exercise
  }
  assert.equal(coinWatchView(state).style.label, saved ? 'Only big changes' : 'Balanced');
  if (saved) {
    applyStudent(state, 'student.save', { feature: 'first-choice', choice: '' });
    assert.equal(coinWatchView(state).style.label, 'Balanced', 'Clearing your choice goes back to Balanced.');
  }
});
