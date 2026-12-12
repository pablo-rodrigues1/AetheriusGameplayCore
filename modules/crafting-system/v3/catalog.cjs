'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { enablesRecipe } = require('./servidor-v3/profession-registry.cjs');

const professions = ['artificer', 'cook', 'tailor', 'tanner', 'blacksmith'];
const ranks = ['novice', 'apprentice', 'adept', 'expert', 'master'];
const validKey = key => typeof key === 'string' && /^[^|\r\n]+\|[a-f0-9]{1,6}$/i.test(key);
const positive = n => Number.isSafeInteger(n) && n > 0;

function checkEnabled(row) {
  const { recipeId, profession, output, inputs, inputAlternatives = [] } = row;
  const water = recipeId === 'cook.aetherius-food-water' && profession === 'cook' &&
    row.requiredRank === 'novice' && row.cookBenchFlow === 'water' &&
    output?.stableFormKey === 'AETHERIUS - PROFISSOES.esp|000800' && output.count === 1 &&
    !inputAlternatives.length;
  if (!validKey(output?.stableFormKey) || !positive(output.count) || !validKey(row.station?.stableFormKey) ||
      !Array.isArray(inputs) || (!inputs.length && !water) ||
      inputs.some(i => !validKey(i.itemKey) || !positive(i.count)) ||
      !Array.isArray(inputAlternatives) || inputAlternatives.some(g => !positive(g.count) ||
        !Array.isArray(g.allowed) || !g.allowed.length || g.allowed.some(i => !validKey(i.stableFormKey)))) {
    throw new Error('Invalid costs or output: ' + recipeId);
  }
  if (profession !== 'blacksmith' && !enablesRecipe(row, profession)) {
    throw new Error('Missing V3 mapping: ' + recipeId);
  }
}

// Boot only. Return server definitions, never a grant or a client authorization.
function loadCatalog() {
  const directory = path.join(__dirname, 'definitions/catalog');
  const groups = new Set();
  const ids = new Set();
  const enabled = new Map();
  for (const file of fs.readdirSync(directory).filter(name => name.endsWith('.json')).sort()) {
    const doc = JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
    const { profession, rank, recipes } = doc;
    const group = profession + ':' + rank;
    if (doc.schemaVersion !== 1 || !professions.includes(profession) || !ranks.includes(rank) ||
        groups.has(group) || !Array.isArray(recipes) || !recipes.length) throw new Error('Invalid catalog: ' + file);
    groups.add(group);
    for (const row of recipes) {
      const id = row.recipeId;
      if (typeof id !== 'string' || !id.trim() || ids.has(id) || row.profession !== profession ||
          row.requiredRank !== rank || typeof row.enabled !== 'boolean') throw new Error('Invalid recipe: ' + id);
      ids.add(id);
      if (!row.enabled) continue;
      checkEnabled(row);
      enabled.set(id, row);
    }
  }
  if (groups.size !== professions.length * ranks.length) throw new Error('Incomplete catalog');
  return enabled;
}

module.exports = { loadCatalog, checkEnabled };
