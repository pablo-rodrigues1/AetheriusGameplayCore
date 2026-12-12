'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadCatalog, selectRecipe, createPgPendingFailureStore, artificer } = require('./index.cjs');
const { checkEnabled } = require('./catalog.cjs');
const { WasmPool } = require('./avaliador-v3/index.cjs');

const catalog = loadCatalog();

test('catálogo V3 aceita apenas a água exata sem custo', () => {
  assert.equal(catalog.size, 3874);
  const free = [...catalog.values()].filter(r => !r.inputs.length);
  assert.deepEqual(free.map(r => r.recipeId), ['cook.aetherius-food-water']);
  const [water] = free;
  for (const override of [
    { recipeId: 'cook.ale' }, { output: { ...water.output, count: 2 } },
    { requiredRank: 'master' }, { inputAlternatives: [{}] },
    { output: { ...water.output, stableFormKey: 'Other.esp|000800' } },
  ]) assert.throws(() => checkEnabled({ ...water, ...override }));
  const ale = catalog.get('cook.ale');
  for (const count of [0, -1, 0.5, '1', Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => checkEnabled({ ...ale, inputs: [{ ...ale.inputs[0], count }] }));
  }
});

test('a seleção exige a receita da estação autorizada e a profissão atual', () => {
  const ale = catalog.get('cook.ale');
  assert.equal(selectRecipe([ale], 'cook', ale.recipeId), ale);
  assert.equal(selectRecipe([ale], 'tailor', ale.recipeId), null);
  assert.equal(selectRecipe([], 'cook', ale.recipeId), null);
  assert.equal(selectRecipe([{ ...ale, enabled: false }], 'cook', ale.recipeId), null);
  assert.equal(selectRecipe([ale], 'cook', 'cook.invalid'), null);
});

test('Animarium usa uma entrada virtual e recusa a escolha direta do grau', () => {
  const rows = [...catalog.values()].filter(r => r.recipeId.startsWith('artificer.soulgem.'));
  assert.equal(rows.length, 5);
  for (const row of rows) assert.equal(selectRecipe(rows, 'artificer', row.recipeId), null);
  assert.equal(selectRecipe([], 'artificer', artificer.ANIMARIUM_RECIPE_ID), null);
  assert.equal(selectRecipe(rows, 'artificer', artificer.ANIMARIUM_RECIPE_ID).isAnimariumVirtual, true);
});

test('o módulo recusa WASM fora do manifesto nas duas formas de carregamento', async () => {
  assert.throws(() => WasmPool.loadSync(__filename), /SHA-256/);
  await assert.rejects(WasmPool.load(__filename), /SHA-256/);
});

test('o boot consulta a tabela da migration sem DDL e valida o identificador do schema', async () => {
  const calls = [];
  const pool = { query: async sql => calls.push(sql) };
  assert.throws(() => createPgPendingFailureStore({ pool, schema: 'a";' }), /INVALID_SCHEMA/);
  await createPgPendingFailureStore({ pool, schema: 'unit_test' }).ready();
  assert.equal(calls.length, 1);
  assert.match(calls[0], /^SELECT .* FROM "unit_test"\.gc_artificer_pending_failures LIMIT 0$/);
});
