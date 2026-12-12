'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mapRecipe } = require('./recipe-mapper.cjs');
test('laticínios e doces vinculam estação, ID e saída', () => {
  for (const [recipeId, [key, route]] of [
  ['cook.ccvsvsse004-cobj-foodboiledcremetreat', ['skyrim.esm|064b30', 'pot']],
  ['cook.food-honey-nut-treat', ['skyrim.esm|064b38', 'pot']],
  ['cook.ccvsvsse004-cobj-foodlongtaffytreat', ['skyrim.esm|064b39', 'pot']],
  ['cook.food-cheese-wedge01', ['skyrim.esm|064b31', 'pot']],
  ['cook.food-cheese-wedge02', ['skyrim.esm|064b32', 'pot']],
  ['cook.ccvsvsse004-cobj-foodbutter', ['hearthfires.esm|00353c', 'prep']],
  ['cook.food-cheese-wheel01-b', ['skyrim.esm|064b35', 'pot']],
  ['cook.food-cheese-wheel02-b', ['skyrim.esm|064b36', 'pot']],
  ['cook.food-cheese-wedge02-ulp', ['unmarked locations pack - all in one.esp|000d2f', 'pot']],
  ['cook.ccvsvsse004-cobj-foodcheese1', ['skyrim.esm|064b33', 'pot']],
  ['cook.ccvsvsse004-cobj-foodcheese2', ['skyrim.esm|064b34', 'pot']],
  ]) {
    const row = { recipeId, profession: 'cook', stationKey: 'Skyrim.esm|0A5CB3', inputs: [{}], output: { key } };
    assert.equal(mapRecipe(row).flowId, 'cook.' + route);
    assert.equal(mapRecipe({...row, output:{key:'Skyrim.esm|000001'}}), null);
    assert.equal(mapRecipe({...row, stationKey:'Skyrim.esm|000001'}), null);
  }
});
