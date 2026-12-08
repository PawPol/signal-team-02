// The Meme coin watcher page: the coin list, the Check now button and the two cards.
// Each card is filled by its own file, so two students can work at the same time:
//   public/top10-card.mjs     "Top 10 holders own"
//   public/dev-team-card.mjs  "Dev team still holds"
import { boot } from './classroom.mjs';
import * as top10Card from './top10-card.mjs';
import * as devTeamCard from './dev-team-card.mjs';
import { burst, pop } from './fun.mjs';

const el = (id) => document.getElementById(id);
const clockTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
let previous = null;
let synced = false;

function pickedAddress() {
  const picked = el('coin-list').value;
  return picked === 'other' ? el('coin-address').value.trim() : picked;
}
function pickedName(address, coin) {
  const listed = [...el('coin-list').options].find((o) => o.value === address);
  return listed ? listed.textContent : coin?.coin && !coin.coin.endsWith('…') ? coin.coin : 'this coin';
}
function status(text, error = false) {
  el('coin-status').textContent = text;
  el('coin-status').dataset.error = error ? 'yes' : 'no';
}

// Draws the box for the coin picked in the list.
function render(view) {
  previous = view;
  const box = view?.coinWatch;
  if (!box) return;
  el('sig-navigation').hidden = false;
  // On first load, pick the coin that was checked last.
  if (!synced && box.last) {
    const listed = [...el('coin-list').options].some((o) => o.value === box.last);
    el('coin-list').value = listed ? box.last : 'other';
    if (!listed) el('coin-address').value = box.last;
  }
  synced = true;
  el('coin-other').hidden = el('coin-list').value !== 'other';
  const coin = box.coins[pickedAddress()] ?? null;
  for (const tag of document.querySelectorAll('#coin-watch .coin-tag')) tag.hidden = !coin?.sample;
  top10Card.show(el('top10-body'), coin);
  devTeamCard.show(el('dev-team-body'), coin);
}

// A little coin shower after each check, and a rocket burst when a new "Big jump up" shows up.
const seenJumps = new Set();
function celebrate(button, coin) {
  if (!coin) return;
  burst(button, ['🪙', '💎', '✨']);
  pop(el('top10-card'));
  pop(el('dev-team-card'));
  for (const [card, jumps] of [['top10-card', coin.jumps?.top10], ['dev-team-card', coin.jumps?.devTeam]]) {
    for (const jump of jumps ?? []) {
      const key = pickedAddress() + card + jump.at;
      if (seenJumps.has(key)) continue;
      seenJumps.add(key);
      if (jump.up) burst(el(card), ['🚀', '🌕', '📈', '🔥'], { count: 26, spread: 260 });
    }
  }
}

const api = boot({ render });

el('coin-list').addEventListener('change', () => {
  status('');
  render(previous);
  if (el('coin-list').value === 'other') el('coin-address').focus();
});
el('coin-address').addEventListener('input', () => render(previous));
el('coin-check').addEventListener('click', async () => {
  const button = el('coin-check');
  const address = pickedAddress();
  if (!address) {
    status('Paste the coin address first, or pick a coin from the list.', true);
    return;
  }
  button.disabled = true;
  status('Checking…');
  try {
    // The server looks the coin up. The browser only sends the address.
    const view = await api.act('coinCheck', { address }, { quiet: true });
    const coin = view?.coinWatch?.coins?.[address];
    const saved = coin?.checks.length ?? 0;
    celebrate(button, coin);
    status(
      view?.coinWatch?.note ||
        'Checked ' + pickedName(address, coin) + ' at ' + clockTime.format(coin?.checks.at(-1)?.at ?? Date.now()) + '. ' +
          saved + (saved === 1 ? ' check' : ' checks') + ' saved for this coin.',
    );
  } catch (err) {
    status(err.message || "Couldn't check the coin right now. Try again in a few minutes.", true);
  } finally {
    button.disabled = false;
  }
});
// The top links jump to their part; the workshop opens when you go there.
for (const link of document.querySelectorAll('#sig-navigation a'))
  link.addEventListener('click', () => {
    const workshop = document.querySelector('#student-feature details');
    if (link.hash === '#student-feature' && workshop) workshop.open = true;
  });
document.addEventListener('classroom:signout', () => {
  previous = null;
  synced = false;
  el('sig-navigation').hidden = true;
  el('coin-list').selectedIndex = 0;
  el('coin-address').value = '';
  status('');
});
