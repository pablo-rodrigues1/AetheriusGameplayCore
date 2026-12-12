'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_HINTS_PATH = path.join(__dirname, 'data', 'dicas.json');

function loadHints(filePath = DEFAULT_HINTS_PATH) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!raw || typeof raw.hints !== 'object' || !Array.isArray(raw.hints.generica) || raw.hints.generica.length === 0) {
    throw new Error(`Catalogo de dicas invalido em ${filePath}`);
  }
  const map = new Map();
  for (const [key, variants] of Object.entries(raw.hints)) {
    if (!Array.isArray(variants) || variants.length === 0 || !variants.every(v => typeof v === 'string' && v.trim().length > 0)) {
      throw new Error(`Variantes invalidas para a dica "${key}"`);
    }
    map.set(key, Object.freeze([...variants]));
  }
  return map;
}

/**
 * Seleciona uma variante aleatoria (ou deterministica via rng) para a chave de dica.
 * Se a chave nao existir, recorre a 'generica' (§4.1 regra 5).
 */
function pickHint(hintsMap, key, rng = null) {
  const resolvedKey = (key && hintsMap.has(key)) ? key : 'generica';
  const variants = hintsMap.get(resolvedKey);
  let idx = 0;
  if (variants.length > 1) {
    if (typeof rng === 'function') {
      const v = Math.floor(Math.abs(Number(rng(variants.length)))) % variants.length;
      idx = Number.isFinite(v) ? v : 0;
    } else {
      idx = crypto.randomInt(0, variants.length);
    }
  }
  return { key: resolvedKey, text: variants[idx] };
}

module.exports = {
  DEFAULT_HINTS_PATH,
  loadHints,
  pickHint,
};
