// Meme coin watcher: its own box at the top of the app, with its own list of checks,
// apart from My measurements, so nothing else in the app changes.
// The server looks up the coin (src/token-stats.mjs); the browser only sends the coin's address.
import { detect } from './signals.mjs';
import { cacheMs, createTokenStats, practiceStats } from './token-stats.mjs';

const solanaAddress = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAX_COINS = 10;
const MAX_CHECKS = 200;
// Big jumps: the app's change detector. It compares the average of a few checks with the
// same number of checks after them and marks a change of at least some percentage points.
// How many checks and how many points depend on the signed-in user's alert style:
// the choice they saved last on their own Student workshop card (Balanced when none).
// The order matters: the workshop cards' learning helper uses it (src/track.mjs).
export const ALERT_STYLES = [
  { id: 'balanced', label: 'Balanced', checks: 3, points: 1 },
  { id: 'quick', label: 'Tell me fast', checks: 2, points: 0.3 },
  { id: 'steady', label: 'Only big changes', checks: 3, points: 3 },
];

// The shared helper the jump finder reads: this user's alert style.
// It is the choice on the workshop card they saved last (see src/student-feature.mjs).
export function alertStyle(state) {
  const card = state.student?.lastSaved;
  const choice = card ? state.student?.cards?.[card]?.choice : '';
  return ALERT_STYLES.find((style) => style.id === choice) ?? ALERT_STYLES[0];
}
const checkFailure = "Couldn't check the coin right now. Try again in a few minutes.";

// One shared helper keeps its five-minute cache across requests. Tests can swap in their own.
let tokenStats = null;
export function useCoinStats(stats) {
  tokenStats = stats;
}
export function sharedTokenStats() {
  tokenStats ??= createTokenStats();
  return tokenStats;
}

function coinLabel(stats) {
  const raw =
    [stats.symbol, stats.name].find((v) => typeof v === 'string' && v.trim()) ?? stats.address.slice(0, 6) + '…';
  const clean = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  return (clean || stats.address.slice(0, 6) + '…').slice(0, 30);
}
const percent = (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null);
const count = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);
// Insider wallet counts from the same answer; null when the data service left one out.
function insiderCounts(value) {
  if (!value || typeof value !== 'object') return null;
  const out = {
    sniperWallets: count(value.sniperWallets),
    bundlerWallets: count(value.bundlerWallets),
    freshWallets: count(value.freshWallets),
  };
  return Object.values(out).some((n) => n !== null) ? out : null;
}
const time = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);

// A calm note for a repeat click: whole minutes, rounded up, at least one.
export function waitNote(msLeft) {
  const minutes = Math.max(1, Math.ceil(msLeft / 60000));
  return 'Checked. New numbers come every 5 minutes, next in about ' + minutes + (minutes === 1 ? ' minute.' : ' minutes.');
}

// Runs on the server before apply(), so the numbers never come from the browser.
export async function prepareCoinCheck(input = {}) {
  const address = typeof input.address === 'string' ? input.address.trim() : '';
  if (!address) throw new Error('Paste the coin address first, or pick a coin from the list.');
  if (!solanaAddress.test(address))
    throw new Error("That coin address doesn't look right. Copy the whole address again and paste it, or pick a coin from the list.");
  let stats;
  try {
    stats = await sharedTokenStats().lookup(address);
  } catch (error) {
    // The hourly safety limit has its own friendly message.
    if (error?.status === 429) throw error;
    if (error?.status === 404) {
      const missing = new Error('No coin was found at that address. Check it, or pick a coin from the list.');
      missing.status = 404;
      throw missing;
    }
    console.error('Coin lookup failed: ' + (error?.message || 'unknown error'));
    const friendly = new Error(checkFailure);
    friendly.status = 503;
    throw friendly;
  }
  const top10 = percent(stats.top10HolderPercent);
  if (top10 === null) throw new Error('No numbers are available for that coin yet. Try another coin.');
  return {
    address,
    coin: coinLabel({ ...stats, address }),
    top10,
    // From the same answer: the share the coin's developer team still holds.
    devTeam: percent(stats.devTeamPercent),
    insiders: insiderCounts(stats.insiders),
    sample: stats.sample === true,
    at: Date.now(),
    lookedUpAt: time(stats.lookedUpAt),
    checkedAt: time(stats.checkedAt),
    freshAt: time(stats.freshAt),
  };
}

export function applyCoinCheck(state, input = {}) {
  // input comes from prepareCoinCheck() on the server, never straight from the browser.
  if (typeof input.address !== 'string' || !solanaAddress.test(input.address))
    throw new Error('Pick a coin from the list.');
  const coin = typeof input.coin === 'string' && input.coin.trim() ? input.coin.trim().slice(0, 30) : null;
  const top10 = percent(input.top10);
  const at = time(input.at);
  if (!coin || top10 === null || at === null) throw new Error(checkFailure);
  const sample = input.sample === true;
  const lookedUpAt = time(input.lookedUpAt);
  const box = (state.coinWatch ??= { coins: {} });
  let entry = box.coins[input.address];
  // Practice numbers and live numbers never share one list.
  if (entry && entry.sample !== sample) entry = null;
  entry ??= { coin, sample, checks: [] };
  // Each coin keeps its own list. The most recently checked coin goes last.
  delete box.coins[input.address];
  box.coins[input.address] = entry;
  const kept = Object.keys(box.coins);
  if (kept.length > MAX_COINS) delete box.coins[kept[0]];
  box.last = input.address;
  box.note = '';
  const last = entry.checks.at(-1);
  // The same remembered answer (less than 5 minutes old) is not saved twice and is not an error.
  if (lookedUpAt !== null && last?.lookedUpAt === lookedUpAt) {
    const freshAt = time(input.freshAt) ?? lookedUpAt + cacheMs;
    box.note = waitNote(freshAt - (time(input.checkedAt) ?? at));
    return undefined;
  }
  entry.coin = coin;
  // Practice numbers follow this account's own checks of the coin, so two accounts
  // (or two windows on one laptop) see the same practice numbers and can compare marks.
  const practice = sample ? practiceStats(input.address, entry.checks.length) : null;
  const check = { at: Math.max(at, (last?.at ?? -1) + 1), top10: percent(practice?.top10HolderPercent) ?? top10 };
  const devTeam = percent(practice ? practice.devTeamPercent : input.devTeam);
  if (devTeam !== null) check.devTeam = devTeam;
  if (lookedUpAt !== null) check.lookedUpAt = lookedUpAt;
  entry.checks.push(check);
  // Only the latest insider counts are kept: they show as one sentence.
  entry.insiders = insiderCounts(input.insiders);
  if (entry.checks.length > MAX_CHECKS) entry.checks.shift();
  return { activity: sample ? 'Checked a coin (practice numbers)' : 'Checked a coin' };
}

function jumps(checks, field, style) {
  const points = checks.filter((c) => typeof c[field] === 'number');
  return detect(points.map((c) => c[field]), { width: style.checks, threshold: style.points }).map(
    (alarm) => ({ at: points[alarm.at].at, up: alarm.direction > 0 }),
  );
}

export function coinWatchView(state) {
  const box = state.coinWatch;
  const picked = alertStyle(state);
  const style = { id: picked.id, label: picked.label };
  if (!box) return { last: null, note: '', style, coins: {} };
  const coins = {};
  for (const [address, entry] of Object.entries(box.coins)) {
    coins[address] = {
      coin: entry.coin,
      sample: entry.sample,
      checks: entry.checks.map((c) => ({ at: c.at, top10: c.top10, devTeam: c.devTeam ?? null })),
      insiders: entry.insiders ?? null,
      // Found with this user's alert style, so two accounts can see different marks.
      jumps: { top10: jumps(entry.checks, 'top10', picked), devTeam: jumps(entry.checks, 'devTeam', picked) },
      style,
    };
  }
  return { last: box.last ?? null, note: box.note ?? '', style, coins };
}
