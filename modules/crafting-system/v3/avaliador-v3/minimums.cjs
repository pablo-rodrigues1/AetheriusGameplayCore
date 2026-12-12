'use strict';
const source = require('node:fs').readFileSync(
  require('node:path').join(__dirname, '../sim-v3/include/sim/minimums.h'), 'utf8');
const entries = [...source.matchAll(/^constexpr int (\w+) = (\d+);/gm)];
if (entries.length !== 18 || new Set(entries.map(m => m[1])).size !== entries.length)
  throw new Error('Tabela de mínimos V3 inválida');
module.exports = Object.freeze(Object.fromEntries(entries.map(([, key, value]) => [key, Number(value)])));
