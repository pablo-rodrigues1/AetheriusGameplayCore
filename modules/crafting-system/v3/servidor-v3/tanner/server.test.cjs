'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createArtificerBench, PREFIX } = require('../index.cjs');
const { createMemoryPendingFailureStore } = require('../pending-failure-store.cjs');
const { mapRecipe } = require('./recipe-mapper.cjs');

const hide = { key: 'Skyrim.esm|03AD90', editorId: 'DeerHide', count: 3 };
const leather = { key: 'Skyrim.esm|0DB5D2', editorId: 'Leather01', count: 1 };
const iron = { key: 'Skyrim.esm|05ACE4', editorId: 'IngotIron', count: 1 };
const tanning = {
  profession: 'tanner', definitionId: 'tanner.hide', output: leather, inputs: [hide],
};
const metal = {
  profession: 'tanner', definitionId: 'tanner.rivet',
  output: { key: 'Crafting.esp|000012', editorId: 'Rivet', count: 1 }, inputs: [iron],
};

async function fixture(t, recipe, charcoal = 0) {
  let now = 1000;
  const packets = [];
  const awarded = [];
  const failures = [];
  const context = { actorId: 1, userId: 2, characterId: 'tanner-test' };
  const server = await createArtificerBench({
    intervalMs: 0,
    now: () => now,
    deathHooks: { onDeath: () => () => {} },
    pendingFailures: createMemoryPendingFailureStore({ now: () => now }),
    mp: { get: () => false, sendCustomPacket: (_, data) => packets.push(JSON.parse(data)) },
    benchPort: {
      context: () => context,
      current: () => true,
      health: () => 100,
      inRange: () => true,
      notice() {},
      unlock() {},
      prepare: async () => ({ recipe, rank: 'novice' }),
      acquire: () => ({ costs: recipe.inputs, station: 3, charcoal }),
      runCraft: async job => { awarded.push(job); return { ok: true }; },
      chargeFailure: async (_, entry) => failures.push(entry),
    },
  });
  t.after(() => server.stop());
  const send = async (type, payload) => {
    await server.handlePacket(1, 2, { customPacketType: PREFIX + type, v: 2, ...payload });
    return packets.at(-1);
  };
  const opened = await send('select', { reqId: 'open', recipeId: recipe.definitionId, simVersion: 5 });
  assert.equal(opened.customPacketType, PREFIX + 'open');
  assert.equal(opened.physical.profession, 3);
  return {
    opened, awarded, failures, server,
    send: (type, payload, tick) => {
      now = 1000 + tick * 50;
      return send(type, { sessionId: opened.sessionId, ...payload });
    },
  };
}

test('servidor reexecuta curtimento cedo e concede com qualidade reduzida uma vez', async t => {
  const { send, awarded, failures, server } = await fixture(t, tanning);
  const acts = [
    [0, 1200, 0, 0, 0], [4, 1200, 1, 0, 0], [8, 1200, 2, 0, 0], [12, 1200, 3, 0, 0],
    [16, 1201, 0, 0, 0], [22, 1202, 0, 0, 0],
  ];
  assert.equal(server.enablesRecipe(tanning, 'tanner'), true);
  assert.equal(server.enablesRecipe({ ...tanning, inputs: [] }, 'tanner'), false);
  assert.equal(server.enablesRecipe(tanning, 'tailor'), false);
  const ack = await send('actions', { seq: 1, fromTick: 0, toTick: 24, acts }, 24);
  assert.equal(ack.ok, true);
  assert.equal(awarded.length, 0);
  const done = { seq: 2, finalTick: 24, outcome: 'perfect' };
  const refused = await send('finish', done, 25);
  assert.equal(refused.code, 'FINISH_REFUSED');
  assert.equal(refused.remainingMs, 3600);
  assert.deepEqual(await send('finish', done, 26), refused);
  assert.equal(failures.length, 0);
  const resumed = await send('actions', {seq: 3, fromTick:24, toTick:96,
    acts:[[30,1221,0,0,0],[31,1205,0,0,0],[32,1230,2,4,0],[95,1202,0,0,0],[96,1202,0,0,0]]}, 96);
  assert.equal(resumed.ok, true, JSON.stringify(resumed));
  const result = await send('finish', {seq:4,finalTick:96}, 97);
  assert.equal(result.outcome, 'success');
  assert.equal(awarded[0].perfect, false);
  assert.equal(failures.length, 0);
  await send('finish', {seq:4,finalTick:96}, 98);
  assert.equal(awarded.length, 1);
});

test('produto incompleto permite continuar e só cobra no abandono confirmado', async t => {
  const { send, awarded, failures } = await fixture(t, tanning);
  const ack = await send('actions', {
    seq: 1, fromTick: 0, toTick: 20, acts: [[0, 1200, 0, 0, 0]],
  }, 20);
  assert.equal(ack.ok, true);
  const result = await send('finish', { seq: 2, finalTick: 20 }, 21);
  assert.equal(result.code, 'FINISH_REFUSED');
  assert.equal(failures.length, 0);
  await send('cancel', {seq:3, reason:'esc'}, 22);
  assert.equal(awarded.length, 0);
  assert.equal(failures.length, 1);
});

test('forja recebe só carvão reservado e ações em segundo plano são recusadas', async t => {
  const { opened, send, awarded } = await fixture(t, metal, 1);
  assert.deepEqual(opened.physical.recipeWords, [4, 1]);
  assert.equal(mapRecipe(metal).usesCharcoal, true);
  const ack = await send('actions', {
    seq: 1, fromTick: 0, toTick: 20, acts: [[0, 1221, 0, 0, 0], [2, 1221, 0, 0, 0]],
  }, 20);
  assert.equal(ack.ok, true);
  await send('focus', { lost: true }, 22);
  const rejected = await send('actions', {
    seq: 2, fromTick: 20, toTick: 24, acts: [[23, 1251, 0, 0, 0]],
  }, 24);
  assert.notEqual(rejected.ok, true);
  assert.equal(awarded.length, 0);
});
