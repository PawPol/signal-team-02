// The Meme coin watcher's server side: what each account saves, and the actions it accepts.
import { summarize } from './signals.mjs';
import { prepareCoinCheck, applyCoinCheck, coinWatchView, ALERT_STYLES } from './coin-watch.mjs';

// Tests swap in a fake coin lookup, so they never use the internet.
export { useCoinStats as useTokenStats } from './coin-watch.mjs';

export const trackId = 'signals';

// Each account starts with an empty coin box. Every check is saved per coin.
export function initialState() {
  return { coinWatch: { coins: {} } };
}

// Runs on the server before apply(). Only Check now looks anything up.
export async function prepare(action, input) {
  return action === 'coinCheck' ? prepareCoinCheck(input) : input;
}

export function view(state) {
  return { coinWatch: coinWatchView(state) };
}

export function apply(state, action, input = {}) {
  if (action === 'coinCheck') return applyCoinCheck(state, input);
  throw new Error('Unknown Meme coin watcher action.');
}

// The Student workshop cards choose between three alert styles for big jumps
// (Balanced, Tell me fast, Only big changes). The style a user saves sets their Big jump marks.
// Each option has a fixed list of 18 numbers (features) that the shared learning helper
// (src/bandit.mjs) uses. The context: how bumpy the last checked coin's numbers are,
// and whether they are practice numbers.
export function studentCandidates(state) {
  const box = state.coinWatch;
  const entry = box?.coins?.[box.last];
  const values = (entry?.checks ?? []).slice(-24).map((check) => check.top10);
  const stats = summarize(values);
  const bumpiness = stats.n > 1 ? Math.min(1, stats.sd / (Math.abs(stats.mean) + stats.sd + 1)) : 0;
  return ALERT_STYLES.map(({ id, label }, i) => {
    const features = Array(18).fill(0);
    [1, 0, 0, bumpiness, entry?.sample ? 1 : 0, 1].forEach((value, j) => {
      features[6 * i + j] = value;
    });
    return { id, label, features, prior: id === 'balanced' ? 0.42 : 0.12 };
  });
}
