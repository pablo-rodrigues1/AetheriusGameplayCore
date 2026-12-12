'use strict';

// CJS runs directly. Verify every data dependency before making a deployment copy.
const { loadCatalog } = require('./index.cjs');
const { createEvaluatorSync } = require('./avaliador-v3/index.cjs');
const { cpSync } = require('node:fs');
const path = require('node:path');

const catalog = loadCatalog();
createEvaluatorSync();
cpSync(__dirname, path.join(__dirname, '../dist/v3'), {
  recursive: true,
  filter: file => !file.endsWith('.test.cjs') && file !== __filename,
});
console.log('V3 server definitions enabled:', catalog.size);
