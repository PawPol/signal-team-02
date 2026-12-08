// The "Top 10 holders own" card. One student owns this file.
// show() runs after every check and when the picked coin changes.
//   body: the empty space inside the card (an HTML element) to fill.
//   coin: the picked coin's saved checks, or null before its first check:
//     coin.checks       every saved check, oldest first: { at, top10, devTeam }
//                       at is the time (milliseconds), top10 is a percent like 34.12
//     coin.jumps.top10  big jumps the app's change detector found: { at, up }
//     coin.style        your alert style, which sets those big jumps: { id, label }
//                       label is Balanced, Tell me fast or Only big changes
//     coin.sample       true when these are practice numbers
export function show(body, coin) {
  const soon = document.createElement('p');
  soon.className = 'coin-soon';
  soon.textContent = 'Coming soon: the share of all the coins held by the 10 biggest wallets.';
  body.replaceChildren(soon);
}
