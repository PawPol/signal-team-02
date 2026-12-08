// The "Dev team still holds" card. One student owns this file.
// show() runs after every check and when the picked coin changes.
//   body: the empty space inside the card (an HTML element) to fill.
//   coin: the picked coin's saved checks, or null before its first check:
//     coin.checks         every saved check, oldest first: { at, top10, devTeam }
//                         at is the time (milliseconds), devTeam is a percent like 13.5 (or null)
//     coin.jumps.devTeam  big jumps the app's change detector found: { at, up }
//     coin.style          your alert style, which sets those big jumps: { id, label }
//                         label is Balanced, Tell me fast or Only big changes
//     coin.insiders       insider wallets at the latest check, or null:
//                         { sniperWallets, bundlerWallets, freshWallets }
//     coin.sample         true when these are practice numbers
export function show(body, coin) {
  const soon = document.createElement('p');
  soon.className = 'coin-soon';
  soon.textContent = 'Coming soon: the share the coin’s makers kept for themselves.';
  body.replaceChildren(soon);
}
