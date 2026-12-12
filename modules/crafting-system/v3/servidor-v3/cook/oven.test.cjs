'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {mapRecipe} = require('./recipe-mapper.cjs');

for (const [recipeId, key] of [
  ['cook.byohrecipefoodsweetroll','Skyrim.esm|064B3D'],
  ['cook.ccbgssse001-recipefoodcrabcakes','ccBGSSSE001-Fish.esm|000F78'],
]) {
  test(recipeId + ' permanece no forno ao usar CraftingCookpot', () => {
    const row = {profession:'cook',recipeId,stationKey:'Skyrim.esm|0A5CB3',output:{key},inputs:[{}]};
    assert.equal(mapRecipe({...row,stationKey:'HearthFires.esm|0117F7'}).flowId,'cook.oven');
    assert.equal(mapRecipe(row).flowId,'cook.oven');
    assert.deepEqual(mapRecipe({...row,cookBenchFlow:'oven'}).physicalOverride.recipeWords,[2,1]);
    assert.equal(mapRecipe({...row,output:{key:'Skyrim.esm|000001'}}),null);
    assert.equal(mapRecipe({...row,cookBenchFlow:'grill'}),null);
    assert.equal(mapRecipe({...row,recipeId:'cook.other'}).flowId,'cook.grill');
  });
}
