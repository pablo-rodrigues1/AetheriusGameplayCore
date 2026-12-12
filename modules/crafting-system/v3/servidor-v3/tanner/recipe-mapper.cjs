'use strict';

const { normalizeKey } = require('../recipe-mapper.cjs');
const LEATHER = 'SKYRIM.ESM|0DB5D2';
const STRIPS = 'SKYRIM.ESM|0800E4';
const LEATHER_KEYS = new Set([LEATHER, STRIPS, 'DRAGONBORN.ESM|01CD7C']);
const METAL_MATERIAL = /(?:ingot|chitinplate|stalhrim)/i;
const FLOW_WORD = Object.freeze({
  'T.tan': 1, 'T.strips': 2, 'T.sew': 3, 'T.metal': 4, 'T.assemble': 5, 'T.general': 6,
});

const formKey = value => normalizeKey(value).toUpperCase();

function resolveTannerRecipe(recipe) {
  if (recipe?.profession !== 'tanner') return null;
  const output = recipe.output;
  const key = formKey(recipe.outputFormKey ?? output?.key ?? output?.stableFormKey ?? output?.itemKey ?? output?.formKey);
  if (!key) return null;
  const inputs = Array.isArray(recipe.inputs) ? recipe.inputs : [];
  if (inputs.length === 0) return null;

  const hasMetal = inputs.some(input => METAL_MATERIAL.test(input.editorId || ''));
  const hasLeather = inputs.some(input =>
    LEATHER_KEYS.has(formKey(input.key ?? input.itemKey ?? input.formKey ?? input.stableFormKey)) ||
    /leather|pelt|hide/i.test(input.editorId || ''));
  const kind = recipe.itemKind ?? recipe.recipeCategory ?? '';
  const outputEditorId = recipe.outputEditorId ?? output?.editorId ?? '';
  let flowId;
  if (key === LEATHER) flowId = 'T.tan';
  else if (key === STRIPS) flowId = 'T.strips';
  else if (hasMetal && hasLeather) flowId = 'T.assemble';
  else if (hasMetal || /buckle|rivet|fivela|rebite/i.test(outputEditorId)) flowId = 'T.metal';
  else if (hasLeather || /armor|shield|backpack|bag|pouch/i.test(kind)) flowId = 'T.sew';
  else flowId = 'T.general';

  return {
    flowId,
    isAnimarium: false,
    freeHandle: false,
    requiredGuild: null,
    usesCharcoal: flowId === 'T.metal' || flowId === 'T.assemble',
  };
}

function mapRecipe(recipe) {
  const mapping = resolveTannerRecipe(recipe);
  if (!mapping) return null;
  return {
    ...mapping,
    profession: 3,
    physicalOverride: { recipeWords: [FLOW_WORD[mapping.flowId]] },
  };
}

module.exports = { mapRecipe, FLOW_WORD };
