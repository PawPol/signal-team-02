import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createService } from '../src/service.mjs';
import { useTokenStats } from '../src/track.mjs';
import { createTokenStats } from '../src/token-stats.mjs';

// Every coin check here uses practice numbers (no key), so the tests never use the internet.
useTokenStats(createTokenStats({ env: {}, fetch: async () => { throw new Error('no network in tests'); } }));
const password = 'fictional-classroom-pass';
// Turns any text into its own valid-looking coin address, so each test action is different.
function addressFor(text) {
  const digits = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let seed = 7;
  let address = '';
  for (let i = 0; i < 44; i++) {
    for (const char of text) seed = (seed * 31 + char.charCodeAt(0) + i) >>> 0;
    address += digits[seed % digits.length];
  }
  return address;
}
const testInput = text => ({ address: addressFor(text) });
const testAction = 'coinCheck';
const readExample = view => view.coinWatch.last;

function request(service, body, cookie = '', extraHeaders = {}) {
  return service.handle({ method: body ? 'POST' : 'GET', body, headers: {
    'content-type': 'application/json', host: 'localhost', cookie, ...extraHeaders,
  } });
}
async function account(service, alias, room, op = 'register') {
  const response = await request(service, { op, room, alias, password });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  assert.match(response.headers['Set-Cookie'], /HttpOnly/);
  return response.headers['Set-Cookie'].split(';')[0];
}
const action = (id, text) => ({ op: 'act', requestId: id, action: testAction, input: testInput(text) });

test('two classroom devices see one shared action, private profiles survive restart, rooms stay separate', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'classroom-store-'));
  const env = { CLASSROOM_DB: join(dir, 'room.sqlite') };
  let service = createService({ env });
  t.after(async () => { await service.close(); await rm(dir, { recursive: true, force: true }); });
  const alice = await account(service, 'maya', 'TEAM-77');
  const ben = await account(service, 'sam', 'team-77');
  const visitor = await account(service, 'sam', 'TEAM-88');
  const packet = action('test-action-0001', 'private instrument settings');
  const pair = await Promise.all([request(service, packet, alice), request(service, packet, alice)]);
  assert.deepEqual(pair.map(r => r.status), [200, 200]);
  const mine = await request(service, undefined, alice);
  assert.equal(readExample(mine.data.view), addressFor('private instrument settings'));
  const peer = await request(service, undefined, ben);
  assert.equal(peer.data.activity.length, 1);
  assert.equal(peer.data.activity[0].alias, 'maya');
  assert.match(peer.data.activity[0].at, /^\d{4}-/);
  assert.ok(peer.data.activity[0].action);
  assert.ok(!JSON.stringify(peer.data).includes(addressFor('private instrument settings')));
  assert.equal((await request(service, undefined, visitor)).data.activity.length, 0);
  const other = action('test-action-0001', 'different inputs');
  assert.equal((await request(service, other, alice)).status, 409);
  assert.equal((await request(service, { ...packet, requestId: 'x' }, alice)).status, 400);
  assert.equal((await request(service, packet)).status, 401);
  await service.close();
  service = createService({ env });
  assert.equal(readExample((await request(service, undefined, alice)).data.view), addressFor('private instrument settings'));
  assert.equal((await request(service, { op: 'logout' }, alice)).status, 200);
  assert.equal((await request(service, undefined, alice)).data.user, null);
  const renewed = await account(service, 'MAYA', 'TEAM-77', 'login');
  assert.equal(readExample((await request(service, undefined, renewed)).data.view), addressFor('private instrument settings'));
  assert.equal((await request(service, { op: 'login', room: 'TEAM-77', alias: 'maya', password:'incorrect-pass' })).status, 401);
});

test('concurrent saves have ordered unique room history and reject foreign origins', async t => {
  const service = createService({ env: { CLASSROOM_DB: ':memory:' } });
  t.after(() => service.close());
  const cookie = await account(service, 'Fern', 'CLASS-ABCD');
  const packets = Array.from({ length: 6 }, (_, i) => action('concurrent-test-' + i, 'change ' + i));
  const outcomes = await Promise.all(packets.map(p => request(service, p, cookie)));
  assert.ok(outcomes.every(r => r.status === 200), JSON.stringify(outcomes.map(r => r.status)));
  const activity = (await request(service, undefined, cookie)).data.activity;
  assert.equal(activity.length, packets.length);
  const ids = activity.map(row => Number(row.id));
  assert.deepEqual(ids, [...new Set(ids)].sort((a, b) => a-b));
  assert.equal((await request(service, action('untrusted-origin', 'secret'), cookie, { origin:'https://elsewhere.invalid' })).status, 403);
  assert.equal((await request(service, action('untrusted-format', 'secret'), cookie, { 'content-type':'text/plain' })).status, 415);
  assert.equal((await request(service, undefined, cookie)).data.activity.length, packets.length);
});

test('Monday hosted preview works before a database is connected and never creates accounts', async t => {
  const service = createService({ env: { VERCEL:'1' } });
  t.after(() => service.close());
  assert.deepEqual((await request(service)).data, { mode:'preview', user:null });
  assert.equal((await request(service, { op:'register', alias:'Fern', room:'ROOM-1', password })).status, 503);
  const demo = await request(service, { op:'demo', action:testAction, input:testInput('private practice') });
  assert.equal(demo.status, 200, JSON.stringify(demo.data));
  assert.ok(!demo.headers['Set-Cookie']);
  const replay = await request(service, { op:'demo', state:demo.data.demoState });
  assert.equal(readExample(replay.data.view), addressFor('private practice'));
  assert.deepEqual(replay.data.activity, []);
  assert.notEqual(readExample((await request(service, { op:'demo' })).data.view), addressFor('private practice'));
});

test('a shared choice stays visible across accounts even after its history entry rolls off the page', async t => {
  const service = createService({ env: { CLASSROOM_DB: ':memory:' } });
  t.after(() => service.close());
  const first = await account(service, 'Leaf', 'LAB-ONE');
  const peer = await account(service, 'Seed', 'LAB-ONE');
  const other = await account(service, 'Leaf', 'LAB-TWO');
  const baseline = (await request(service, undefined, first)).data;
  const value = baseline.roomOptions[1];
  assert.equal(baseline.roomPick, null);
  const packet = { op:'act', action:'room.pick', input:{value}, requestId:'room-choice-001' };
  assert.equal((await request(service, packet, first)).status, 200);
  assert.equal((await request(service, packet, first)).data.activity.length, 1);
  const board = (await request(service, undefined, peer)).data;
  assert.equal(board.roomPick.value, value);
  assert.equal(board.roomPick.alias, 'Leaf');
  assert.match(board.roomPick.at, /^\d{4}-/);
  assert.equal((await request(service, undefined, other)).data.roomPick, null);
  assert.equal((await request(service, { ...packet, input:{value:'private free text'}, requestId:'bad-pick-01' }, peer)).status, 400);
  assert.equal((await request(service, { op:'demo', action:'room.pick', input:{value} })).status, 400);
  for (let n=0; n<61; n++) {
    const changed = await request(service, action('scroll-away-' + n, 'change ' + n), peer);
    assert.equal(changed.status, 200);
  }
  const fresh = (await request(service, undefined, first)).data;
  assert.equal(fresh.activity.length, 60);
  assert.equal(fresh.activity.some(item => item.action === 'Updated the shared room choice'), false);
  assert.deepEqual(fresh.roomPick, board.roomPick);
});
