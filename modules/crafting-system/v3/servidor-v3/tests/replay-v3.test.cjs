'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createArtificerBench, PREFIX } = require('../index.cjs');
const { createMemoryPendingFailureStore } = require('../pending-failure-store.cjs');
const { constants: { FireId, Op, Obj, Tool, Loc }, createEvaluatorSync } = require('../../avaliador-v3/index.cjs');

test('o handler v3 reexecuta lotes e recusa contato quente e cobra cancelamento uma vez', async () => {
  let clock = 1000;
  const packets = [];
  const charges = [];
  let unlocks = 0;
  const context = { actorId: 1, userId: 2, characterId: 'parity-v3' };
  const iron = { key: 'Skyrim.esm|05ACE4', count: 2 };
  const server = await createArtificerBench({
    intervalMs: 0,
    now: () => clock,
    deathHooks: { onDeath: () => () => {} },
    pendingFailures: createMemoryPendingFailureStore({ now: () => clock }),
    mp: { get: () => false, sendCustomPacket: (_, json) => packets.push(JSON.parse(json)) },
    benchPort: {
      context: () => context,
      current: () => true,
      health: () => 100,
      inRange: () => true,
      notice() {},
      unlock() { ++unlocks; },
      async prepare() {
        return {
          rank: 'apprentice',
          recipe: { output: { key: 'Skyrim.esm|0E3C16' }, inputs: [iron], definitionId: 'pickaxe' },
        };
      },
      acquire() { return { costs: [iron], charcoal: 20, station: 3 }; },
      async chargeFailure(_, entry) { charges.push(entry); },
    },
  });

  const send = (type, payload) =>
    server.handlePacket(1, 2, { customPacketType: PREFIX + type, v: 2, ...payload });
  const select = { reqId: 'req', recipeId: 'pickaxe' };
  try {
    await send('select', { ...select, simVersion: 2 });
    assert.equal(packets.at(-1).customPacketType, PREFIX + 'abort');
    await send('select', { ...select, simVersion: 5 });
    const opened = packets.at(-1);
    assert.equal(opened.customPacketType, PREFIX + 'open');
    assert.equal(opened.physical.rankTier, 2);
    const { sessionId, seed } = opened;

    const mirror = createEvaluatorSync({ now: () => clock });
    mirror.openSession({ sessionId, flowId: 'A.pickaxe', seed, rank: 'apprentice', charcoalAvailable: 20 });
    const first = {
      sessionId, seq: 1, fromTick: 0, toTick: 20,
      acts: [
        [0, Op.CHARCOAL_ADD, FireId.FORGE, 0, 0],
        [0, Op.CHARCOAL_ADD, FireId.FORGE, 0, 0],
        [0, Op.BELLOWS_BEGIN, 0, 0, 0],
        [20, Op.BELLOWS_END, 0, 0, 0],
      ],
    };
    clock += 1000;
    await send('actions', { ...first, seq: 2 });
    assert.equal(packets.at(-1).code, 'GAP');
    const mirrored = mirror.pushBatch(sessionId, first, clock);
    assert.equal(mirrored.ok, true);
    await send('actions', { ...first, hash: mirrored.serverHash });
    assert.equal(packets.at(-1).ok, true);
    await send('actions', first);
    assert.equal(packets.at(-1).idempotent, true);

    // Aquece a forja com um ciclo por lote e testa contato com a brasa já quente.
    let fromTick = first.toTick;
    let seq = 2;
    for (let n = 0; n < 6; ++n) {
      const toTick = fromTick + 40;
      clock += 2000;
      const batch = {
        sessionId, seq, fromTick, toTick,
        acts: [
          [fromTick + 20, Op.BELLOWS_BEGIN, 0, 0, 0],
          [toTick, Op.BELLOWS_END, 0, 0, 0],
        ],
      };
      await send('actions', batch);
      assert.equal(packets.at(-1).ok, true);
      fromTick = toTick;
      ++seq;
    }
    clock += 50;
    await send('actions', {
      sessionId, seq, fromTick, toTick: fromTick + 1,
      acts: [
        [fromTick, Op.GRAB, Obj.PIECE, Tool.HAND, 0],
        [fromTick, Op.PLACE, Loc.FORGE, 0, 0],

      ],
    });
    assert.equal(packets.at(-1).ok, true);
    assert.equal(charges.length, 0);
    await send('cancel', { sessionId, seq: seq + 1, reason: 'esc' });
    const result = packets.at(-1);
    assert.equal(result.customPacketType, PREFIX + 'result');
    assert.equal(result.outcome, 'fail');
    assert.equal(charges.length, 1);
    assert.equal(charges[0].abortReason, 'esc');
    assert.equal(charges[0].costs.at(-1).count, 2);
    assert.equal(unlocks, 1);

    await send('finish', { sessionId, seq: seq + 1, finalTick: fromTick + 1 });
    assert.deepEqual(packets.at(-1), result);
    assert.equal(charges.length, 1);
  } finally {
    await server.stop();
  }
});
