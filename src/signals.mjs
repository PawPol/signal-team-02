// The app's change detector. It compares the average of one window of readings with the
// window right after it and reports a change when they differ by at least the threshold.
// The Meme coin watcher uses it to mark big jumps (see src/coin-watch.mjs).
const sum = (values) => values.reduce((a, b) => a + b, 0);
const mean = (values) => sum(values) / values.length;

// Each alarm says where the change happened (at), which reading revealed it (issued),
// its direction (+1 up, -1 down) and the two averages it compared.
export function detect(values, { width, threshold, direction = 'either' }) {
  if (!Number.isInteger(width) || width < 2 || !Number.isFinite(threshold) || threshold <= 0)
    throw new Error('Invalid detector settings.');
  const length = 2 * width;
  const alarms = [];
  let active = 0;
  for (let end = length - 1; end < values.length; end++) {
    const offset = end - length + 1;
    const block = values.slice(offset, end + 1);
    const before = mean(block.slice(0, width));
    const after = mean(block.slice(width));
    const delta = after - before,
      sign = Math.sign(delta);
    // One change is reported once: wait until the difference settles before reporting again.
    if (Math.abs(delta) < threshold / 2) active = 0;
    if (Math.abs(delta) < threshold || sign === active) continue;
    active = sign;
    if ((direction === 'up' && sign < 0) || (direction === 'down' && sign > 0)) continue;
    alarms.push({ at: offset + width, issued: end, direction: sign, before, after });
  }
  return alarms;
}

export function summarize(values) {
  if (!values.length) return { n: 0, mean: null, sd: null, min: null, max: null };
  const average = mean(values);
  return {
    n: values.length,
    mean: average,
    sd: Math.sqrt(mean(values.map((x) => (x - average) ** 2))),
    min: Math.min(...values),
    max: Math.max(...values),
  };
}
