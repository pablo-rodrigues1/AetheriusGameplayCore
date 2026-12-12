'use strict';

module.exports = {
  ...require('./servidor-v3/index.cjs'),
  ...require('./servidor-v3/profession-registry.cjs'),
  selectRecipe: require('./selection.cjs').selectRecipe,
  loadCatalog: require('./catalog.cjs').loadCatalog,
  artificer: require('./servidor-v3/recipe-mapper.cjs'),
};
