'use strict';

const { resolveRecipeMapping } = require('./recipe-mapper.cjs');

const mappers = new Map([
  ['artificer', resolveRecipeMapping],
  ['tailor', require('./tailor/recipe-mapper.cjs').mapRecipe],
  ['tanner', require('./tanner/recipe-mapper.cjs').mapRecipe],
  ['cook', require('./cook/recipe-mapper.cjs').mapRecipe],
]);

function mapRecipe(recipe) {
  return mappers.get(recipe?.profession ?? 'artificer')?.(recipe) ?? null;
}

function enablesRecipe(recipe, profession) {
  return recipe?.profession === profession && mapRecipe(recipe) !== null;
}

module.exports = { mapRecipe, enablesRecipe };
