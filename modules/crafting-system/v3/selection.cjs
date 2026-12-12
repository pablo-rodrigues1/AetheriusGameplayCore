'use strict';

const { enablesRecipe } = require('./servidor-v3/profession-registry.cjs');
const { ANIMARIUM_RECIPE_ID, createAnimariumVirtualRecipe, isAnimariumRecipe } =
  require('./servidor-v3/recipe-mapper.cjs');

// Only pass rows already resolved and authorized by the host for this actor and station.
function selectRecipe(authorizedRows, profession, recipeId) {
  if (!Array.isArray(authorizedRows) || typeof recipeId !== 'string' || !recipeId) return null;
  const virtual = profession === 'artificer' && recipeId === ANIMARIUM_RECIPE_ID;
  const target = virtual ? 'artificer.soulgem.petty' : recipeId;
  const row = authorizedRows.find(r => r?.recipeId === target && r.profession === profession);
  if (!row || row.enabled === false || !enablesRecipe(row, profession)) return null;
  if (virtual) return { ...createAnimariumVirtualRecipe(row), alternatives: row.alternatives };
  if (profession === 'artificer' && isAnimariumRecipe(row)) return null;
  return row;
}

module.exports = { selectRecipe };
