'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mapRecipe: cook } = require('../cook/recipe-mapper.cjs');
const { mapRecipe: tailor, FLOW } = require('../tailor/recipe-mapper.cjs');

const pairs = [
  ['cook.skooma', 'Skyrim.esm|057A7A'],
  ['cook.ulpsolsweet-skooma', 'Unmarked Locations Pack - All In One.esp|000EFF'],
  ['cook.fht04-skooma01', 'Falkhurst.esp|070509'],
  ['cook.ice-blue-skooma', 'Falkhurst.esp|06B2F9'],
  ['cook.windhelm-double-distilled-skooma', 'Skyrim.esm|03F4BD'],
  ['cook.dlc1-redwater-den-skooma', 'Dawnguard.esm|01391D'],
  ['cook.fht04-skooma02', 'Falkhurst.esp|07561F'],
  ['cook.freeformangasmillkordirsskooma', 'Skyrim.esm|057A7B'],
  ['cook.food-marriage-meal', 'Skyrim.esm|0CD614'],
  ['cook.food-meat-pie-uskp', 'unofficial skyrim special edition patch.esp|000801'],
  ['cook.food-charred-skeever-meat', 'Skyrim.esm|0E8448'],
  ['cook.da03-food-mammoth-meat', 'Skyrim.esm|10211A'],
  ['cook.food-mammoth-cheese-bowl', 'Skyrim.esm|0669A3'],
];
test('cozinha reserva ID e saída nos dois sentidos e recusa mudança de rota, grau ou política', () => {
  for (const [recipeId, key] of pairs) {
    const illegal = recipeId.includes('skooma');
    const row = {
      profession: 'cook', inputs: [{ count: 1 }], output: { key, count: 1 }, recipeId,
      stationKey: 'Skyrim.esm|0A5CB3', itemKind: illegal ? 'beverage' : 'dish',
      requiredRank: 'master', cookBenchFlow: illegal ? 'still' : 'pot',
      catalogTag: illegal ? 'cook.skooma' : 'cook.simple-meals',
    };
    assert.equal(cook(row)?.flowId, 'cook.' + row.cookBenchFlow, recipeId);
    for (const [, other] of pairs) if (key !== other) assert.equal(cook({ ...row, output: { key: other } }), null);
    for (const change of [
      { recipeId: 'cook.other', catalogTag: 'cook.simple-meals', itemKind: 'beverage' },
      { output: { key: 'Outro.esp|000801' } }, { stationKey: 'Outro.esp|0A5CB3' },
      { cookBenchFlow: 'brew' }, { enabled: false }, { inputs: [] },
    ]) assert.equal(cook({ ...row, ...change }), null, recipeId);
    if (illegal) {
      for (const requiredRank of ['novice', 'apprentice', 'adept', 'expert', undefined]) {
        assert.equal(cook({ ...row, requiredRank }), null, recipeId);
      }
      for (const profession of ['artificer', 'blacksmith', 'tailor', 'tanner', undefined]) {
        assert.equal(cook({ ...row, profession }), null, recipeId);
      }
      assert.equal(cook({ ...row, catalogTag: 'cook.rare-recipes' }), null);
      assert.equal(cook({ ...row, cookBenchFlow: undefined }), null);
    }
  }
});
test('eventos de Ghostshelf continuam vetados mesmo como bebida, com ID ou saída trocados', () => {
  for (const [suffix, id] of [['health', '533501'], ['magicka', '533502'], ['stamina', '533504']]) {
    const row = { profession: 'cook', stationKey: 'Skyrim.esm|0A5CB3', itemKind: 'beverage',
      inputs: [{}], cookBenchFlow: 'still', output: { key: 'EnemyModsGhostshelfKeep.esp|' + id },
      recipeId: 'cook.00-empkgsk-feast-table-restore-' + suffix + '01' };
    assert.equal(cook(row), null);
    assert.equal(cook({ ...row, recipeId: 'cook.other' }), null);
    assert.equal(cook({ ...row, output: { key: 'Outro.esp|000801' } }), null);
  }
});
test('tecido pronto equivale a linho e só a fibra crua exige fiar', () => {
  const flags = (...inputs) => tailor({ profession: 'tailor', recipeId: 'tailor.red',
    displayName: 'Capa vermelha', output: { key: 'Test.esp|000800' }, inputs }).physicalOverride.recipeWords[0];
  const key = 'AETHERIUS - PROFISSOES.esp|000801';
  const linen = flags({ editorId: 'RuinsLinenPile01' });
  assert.ok(linen & FLOW.dye);
  assert.equal(linen & FLOW.weave, 0);
  for (const field of ['itemKey', 'stableFormKey', 'key']) assert.equal(flags({ [field]: key }), linen);
  assert.equal(flags({ key: 'Outro.esp|000801' }) & FLOW.dye, 0);
  assert.ok(flags({ key }, { editorId: 'MAG_TundraCotton' }) & FLOW.weave);
});

test('a seleção ignora saída, quantidade, custo, grau e fluxo enviados pelo cliente', async () => {
  const { createArtificerBench, PREFIX } = require('../index.cjs');
  const { createMemoryPendingFailureStore } = require('../pending-failure-store.cjs');
  const context = { actorId: 1, userId: 2, characterId: 'cook-authority' };
  const recipe = {
    recipeId: 'cook.food-marriage-meal', profession: 'cook', displayName: 'Homecooked Meal',
    stationKey: 'Skyrim.esm|0A5CB3', cookBenchFlow: 'pot', requiredRank: 'adept',
    output: { key: 'Skyrim.esm|0CD614', count: 1 }, inputs: [{ key: 'Skyrim.esm|064B3B', count: 2 }],
  };
  const packets = [];
  const server = await createArtificerBench({
    intervalMs: 0, deathHooks: { onDeath: () => () => {} },
    pendingFailures: createMemoryPendingFailureStore({ now: Date.now }),
    mp: { get: () => false, sendCustomPacket: (_, json) => packets.push(JSON.parse(json)) },
    benchPort: {
      context: () => context, current: () => true, health: () => 100, inRange: () => true,
      notice() {}, unlock() {}, async chargeFailure() {},
      async prepare(c, id) {
        assert.equal(id, recipe.recipeId);
        return { rank: 'adept', recipe };
      },
      acquire(c, selection, owner, mapping) {
        assert.equal(mapping.flowId, 'cook.pot');
        assert.equal(selection.recipe.output.count, 1);
        assert.deepEqual(selection.recipe, recipe);
        return { costs: recipe.inputs, charcoal: 0 };
      },
    },
  });
  try {
    await server.handlePacket(1, 2, {
      customPacketType: PREFIX + 'select', reqId: 'req', v: 2, simVersion: 5, recipeId: recipe.recipeId,
      rank: 'master', flowId: 'cook.water', inputs: [], costs: [], output: { key: 'Test.esp|000801', count: 99 },
    });
    const reply = packets.at(-1);
    assert.equal(reply.customPacketType, PREFIX + 'open');
    assert.equal(reply.physical.rankTier, 3);
    assert.equal(reply.presentation.outputLocalFormId, 0x0CD614);
    assert.equal(reply.presentation.inputs[0].count, 2);
    assert.equal(reply.presentation.inputs[0].localFormId, 0x064B3B);
  } finally {
    await server.stop();
  }
});
