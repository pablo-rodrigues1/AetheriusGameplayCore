'use strict';

const { FLOW, FLOW_IDS } = require('../../avaliador-v3/tailor/flows.cjs');
const CLOTH_ID = 'tailor.material.tundra-cotton-cloth';
const CLOTH_KEY = 'aetherius - profissoes.esp|000801';
const inputKey = input => String(input.key ?? input.itemKey ?? input.stableFormKey).toLowerCase();
const PIGMENTS = [
  ['black', 'preto', 'preta', 'negro', 'negra', 'ebony', 'charcoal'],
  ['white', 'branco', 'branca', 'ivory'],
  ['red', 'vermelho', 'vermelha', 'crimson'],
  ['blue', 'azul', 'indigo'],
  ['green', 'verde'],
  ['yellow', 'amarelo', 'amarela', 'golden'],
  ['purple', 'roxo', 'roxa', 'violet', 'violeta'],
  ['brown', 'marrom', 'tan'],
  ['orange', 'laranja'],
];

function words(value) {
  return String(value || '').replace(/([a-z])([A-Z])/g, '$1 $2')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/);
}

function mapTailorRecipe(recipe) {
  if (!recipe || recipe.profession !== 'tailor') return null;
  const id = recipe.recipeId || recipe.id;
  const output = recipe.output;
  const outputKey = output?.stableFormKey || output?.itemKey || output?.key || recipe.outputFormKey;
  if (!id || !outputKey || !Array.isArray(recipe.inputs) || !recipe.inputs.length) return null;
  // O material termina dobrado após a tecelagem. Peças feitas com ele seguem o fluxo de vestuário.
  if (id === CLOTH_ID || String(outputKey).toLowerCase() === CLOTH_KEY) {
    if (id !== CLOTH_ID || String(outputKey).toLowerCase() !== CLOTH_KEY || output?.count !== 1 ||
        recipe.inputs.length !== 1 || inputKey(recipe.inputs[0]) !== 'skyrim.esm|03f7f8' ||
        recipe.inputs[0].count !== 3) return null;
    return {
      profession: 2, flowId: FLOW_IDS[FLOW.weave], recipeId: id, outputKey,
      physicalOverride: { recipeWords: [FLOW.weave, 0, 4, 8, 0] },
    };
  }
  const names = words(output?.editorId || recipe.outputEditorId);
  names.push(...words(recipe.displayName), ...words(recipe.recipeCategory));
  const matches = (...values) => values.some(value => names.includes(value));
  const inputs = recipe.inputs.map(input => String(input.editorId || '').toLowerCase());
  const fiber = inputs.some(input => ['mag_tundracotton', 'tundracotton', 'cottonfiber', 'rawsilk', 'woolfiber'].includes(input));
  const cloth = fiber || inputs.some(input => input === 'ruinslinenpile01' || input === 'ruinslinenwrap01') ||
    recipe.inputs.some(input => inputKey(input) === CLOTH_KEY);
  const pigment = PIGMENTS.findIndex(aliases => matches(...aliases)) + 1;
  const bandage = id === 'tailor.material.bandage' || matches('atadura', 'bandage');
  const head = recipe.slot === 'head' || matches('hood', 'capuz', 'mask', 'mascara', 'hat');
  const accessory = recipe.slot === 'hands' || recipe.slot === 'feet' ||
    matches('boots', 'botas', 'gloves', 'luvas', 'scarf', 'gola');
  const shape = bandage ? 1 : head ? 2 : accessory ? 3 : 4;
  const coloredTextile = recipe.catalogTextile && pigment > 0;
  const flows = FLOW.sew | FLOW.press | (fiber || recipe.catalogTextile ? FLOW.weave : 0) | ((cloth || coloredTextile) && pigment ? FLOW.dye : 0);
  return {
    profession: 2,
    flowId: FLOW_IDS[flows],
    recipeId: id,
    outputKey,
    physicalOverride: {
      recipeWords: [flows, flows & FLOW.dye ? pigment : 0, shape, shape * 2, Number(shape === 4)],
    },
  };
}

module.exports = { FLOW, mapRecipe: mapTailorRecipe };
