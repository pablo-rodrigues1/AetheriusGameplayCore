'use strict';

const flowIds = ['pot', 'oven', 'grill', 'brew', 'still', 'prep', 'water'];
// COBJ de forno que o catálogo oferece na estação compartilhada da cozinha.
const curated = new Map([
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
  ['cook.byohrecipefoodsweetroll', ['skyrim.esm|064b3d', 'oven']],
  ['cook.ccbgssse001-recipefoodcrabcakes', ['ccbgssse001-fish.esm|000f78', 'oven']],
]);

// Pares reservados nos dois sentidos, antes das heurísticas por nome e estação.
const dishes = new Map([
  ['cook.food-marriage-meal', 'skyrim.esm|0cd614'],
  ['cook.food-meat-pie-uskp', 'unofficial skyrim special edition patch.esp|000801'],
  ['cook.food-charred-skeever-meat', 'skyrim.esm|0e8448'],
  ['cook.da03-food-mammoth-meat', 'skyrim.esm|10211a'],
  ['cook.food-mammoth-cheese-bowl', 'skyrim.esm|0669a3'],
]);
const skooma = new Map([
  ['cook.skooma', 'skyrim.esm|057a7a'],
  ['cook.ulpsolsweet-skooma', 'unmarked locations pack - all in one.esp|000eff'],
  ['cook.fht04-skooma01', 'falkhurst.esp|070509'],
  ['cook.ice-blue-skooma', 'falkhurst.esp|06b2f9'],
  ['cook.windhelm-double-distilled-skooma', 'skyrim.esm|03f4bd'],
  ['cook.dlc1-redwater-den-skooma', 'dawnguard.esm|01391d'],
  ['cook.fht04-skooma02', 'falkhurst.esp|07561f'],
  ['cook.freeformangasmillkordirsskooma', 'skyrim.esm|057a7b'],
]);
const reserved = new Set([...dishes.values(), ...skooma.values()]);

function mapRecipe(recipe) {
  if (recipe?.profession !== 'cook' || !Array.isArray(recipe.inputs)) return null;
  const ingredientCount = recipe.inputs.length + (recipe.alternatives ?? recipe.inputAlternatives ?? []).length;
  const output = String(recipe.output?.key ?? recipe.output?.stableFormKey ?? '').toLowerCase();
  const freeWater = recipe.recipeId === 'cook.aetherius-food-water' && recipe.cookBenchFlow === 'water';
  if ((freeWater || recipe.cookBenchFlow === 'water') &&
      (!freeWater || output !== 'aetherius - profissoes.esp|000800' || ingredientCount || recipe.output.count !== 1)) return null;
  if (ingredientCount > 12 || (ingredientCount === 0 && !freeWater)) return null;
  const station = String(recipe.stationKey ?? recipe.station?.stableFormKey ?? recipe.workbenchKeywordFormKey ?? '').toLowerCase();
  const identity = [recipe.recipeId, recipe.recipeEditorId, recipe.outputEditorId, recipe.output?.editorId, recipe.displayName].join(' ').toLowerCase();
  if (recipe.enabled === false || /^cook\.00-empkgsk-feast-table-restore-/.test(recipe.recipeId) ||
      /^enemymodsghostshelfkeep\.esp\|53350[124]$/.test(output)) return null;
  let flow;
  if (skooma.has(recipe.recipeId) || /skooma/i.test(`${recipe.catalogTag} ${identity}`)) {
    if (skooma.get(recipe.recipeId) !== output || recipe.requiredRank !== 'master' ||
        recipe.cookBenchFlow !== 'still' || recipe.itemKind !== 'beverage' || station !== 'skyrim.esm|0a5cb3' ||
        !['cook.skooma-illegal', 'cook.skooma'].includes(recipe.catalogTag)) return null;
    flow = 5;
  } else if (dishes.has(recipe.recipeId)) {
    if (dishes.get(recipe.recipeId) !== output || station !== 'skyrim.esm|0a5cb3' ||
        recipe.cookBenchFlow !== 'pot') return null;
    flow = 1;
  } else if (reserved.has(output)) return null;
  else if (curated.has(recipe.recipeId)) {
    const [expected, route] = curated.get(recipe.recipeId);
    if ((station !== 'skyrim.esm|0a5cb3' && !(route === 'oven' && station === 'hearthfires.esm|0117f7')) || expected !== output ||
        (recipe.cookBenchFlow !== undefined && recipe.cookBenchFlow !== route)) return null;
    flow = flowIds.indexOf(route) + 1;
  } else if (recipe.cookBenchFlow !== undefined) {
    if (recipe.itemKind !== 'beverage' || station !== 'skyrim.esm|0a5cb3' ||
        !['brew', 'still', 'pot', 'water'].includes(recipe.cookBenchFlow)) return null;
    flow = flowIds.indexOf(recipe.cookBenchFlow) + 1;
  } else if (/distil|spirits/.test(`${recipe.catalogTag} ${identity}`)) flow = 5;
  else if (/beverage|wines-and-meads|ferment/.test(`${recipe.itemKind} ${recipe.catalogTag}`)) flow = 4;
  else if (/\|0117f7$|craftingoven/.test(station) || /bread|crostat|dumpling|\bpie\b|foodpie/.test(identity)) flow = 2;
  else if (/\|09c6de$|\|000800$|grainmill|churn/.test(station) || /foodflour/.test(identity)) flow = 6;
  else if (/stew|soup|chowder|bisque|fondue|porridge/.test(identity)) flow = 1;
  else if (/cookpot|\|0a5cb3$|cookingshared|\|00314b$/.test(station) ||
      /cooked|roast|grilled|baked/.test(identity)) flow = 3;
  else return null;

  return {
    profession: 1,
    flowId: `cook.${flowIds[flow - 1]}`,
    physicalOverride: { recipeWords: [flow, freeWater ? 1 : ingredientCount] },
  };
}

module.exports = { mapRecipe };
