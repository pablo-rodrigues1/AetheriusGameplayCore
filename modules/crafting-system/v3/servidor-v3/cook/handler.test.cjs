'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { createArtificerBench, PREFIX } = require('../index.cjs');
const { createMemoryPendingFailureStore } = require('../pending-failure-store.cjs');

const recipe = {
  profession: 'cook', recipeId: 'cook.byohrecipefoodbread', displayName: 'Pão',
  stationKey: 'HearthFires.esm|0117F7', definitionId: 'bread',
  output: { key: 'Skyrim.esm|065C97', editorId: 'FoodBread01A', count: 1 },
  inputs: [{ key: 'HearthFires.esm|003538', count: 1, editorId: 'BYOHFoodFlour' }],
};
const a = (tick, op, arg = 0) => [tick,op,arg,0,0];

test('handler entrega o pão correto e cobra produto errado uma vez, sem confiar no resultado local', async () => {
  let now = 1000;
  const messages = [], successes = [], debits = [];
  let onDeath, connected = true;
  const c = { actorId: 5, userId: 7, characterId: 'cook-worker', accountId: 'cook-account' };
  const concurrent = [
    { ...c, actorId: 6, userId: 8 },
    { ...c, actorId: 9, characterId: 'another-character', accountId: 'another-account' },
    { ...c, actorId: 10, userId: 11, characterId: 'same-account' },
  ];
  const mp = { get: () => false, sendCustomPacket: (_, json) => messages.push(JSON.parse(json)) };
  const bench = await createArtificerBench({
    mp, intervalMs: 0, now: () => now,
    deathHooks: { onDeath: (_, handler) => { onDeath = handler; return () => {}; } },
    pendingFailures: createMemoryPendingFailureStore({ now: () => now }),
    benchPort: {
      context: actor => actor === c.actorId ? c : concurrent.find(row => row.actorId === actor),
      current: () => connected, health: () => 100, inRange: () => true,
      notice() {}, unlock() {},
      async prepare(_, recipeId) {
        assert.equal(recipeId, recipe.recipeId);
        return { recipe, rank: 'novice' };
      },
      acquire: () => ({ costs: recipe.inputs }),
      async runCraft(job) { successes.push(job); return { ok: true }; },
      async chargeFailure(_, entry) { debits.push(entry); },
    },
  });
  const send = (type, payload) => bench.handlePacket(5,7,{ customPacketType: PREFIX + type, v: 2, ...payload });
  try {
    assert.equal(bench.enablesRecipe(recipe,'cook'),true);
    assert.equal(bench.enablesRecipe(recipe,'tailor'),false);
    for (const wrong of [false, true]) {
      await send('select', { simVersion: 5, reqId: `cook.${wrong}`, recipeId: recipe.recipeId });
      const open = messages.at(-1);
      assert.equal(open.customPacketType, PREFIX + 'open');
      assert.deepEqual(open.physical.recipeWords,[2,1]);
      assert.equal(open.presentation.outputName,'Pão');
      const {sessionId} = open;
      for (const { actorId, userId } of concurrent) {
        await bench.handlePacket(actorId, userId, { customPacketType: PREFIX + 'select', v: 2,
          simVersion: 5, reqId: 'concurrent', recipeId: recipe.recipeId });
        assert.equal(messages.at(-1).customPacketType, PREFIX + 'abort');
      }
      const start = now;
      const acts = [a(0,1000), a(5,1003,0), a(10,1003,1), a(15,1003,2), a(20,1003,3),
        a(21,1004), a(22,1001), a(23,1005,2), a(160,1001), a(310,1001), a(359,1007,0),
        a(360,1007,4), a(361,1008,wrong ? 1 : 2)];
      const end = acts.at(-1)[0];
      let seq = 0, fromTick = 0, i = 0;
      while (fromTick < end) {
        const toTick = Math.min(end,fromTick + 20);
        const first = i;
        while (i < acts.length && acts[i][0] <= toTick) ++i;
        now = start + toTick * 50;
        await send('actions',{sessionId,seq:++seq,fromTick,toTick,acts:acts.slice(first,i)});
        fromTick = toTick;
      }
      await send('finish',{sessionId,seq:++seq,finalTick:end,outcome:'success'});
      assert.equal(messages.at(-1).outcome,wrong ? 'fail' : 'success');
      await send('finish',{sessionId,seq,finalTick:end});
      assert.equal(messages.at(-1).outcome,wrong ? 'fail' : 'success');
      if (wrong) {
        assert.ok(messages.at(-1).hint);
        assert.deepEqual(debits[0].costs, recipe.inputs);
        assert.equal(messages.at(-1).debug, undefined);
      }
      if (!wrong) assert.equal(successes[0].operationId, sessionId);
      now += 1000;
    }
    assert.equal(successes.length,1);
    assert.equal(successes[0].recipe,recipe);
    assert.deepEqual(successes[0].costsOverride, recipe.inputs);
    assert.equal(debits.length,1);
    for (const departure of ['death', 'disconnect']) {
      await send('select', { simVersion: 5, reqId: departure, recipeId: recipe.recipeId });
      const open = messages.at(-1);
      assert.equal(open.customPacketType, PREFIX + 'open');
      if (departure === 'death') onDeath(c.actorId);
      else {
        connected = false;
        await bench.characterLeft(c.actorId);
        connected = true;
      }
      await send('finish', { sessionId: open.sessionId, seq: 1, finalTick: 0 });
      assert.equal(successes.length, 1);
      assert.equal(debits.length, 1);
      now += 1000;
    }
  } finally { await bench.stop(); }
});
