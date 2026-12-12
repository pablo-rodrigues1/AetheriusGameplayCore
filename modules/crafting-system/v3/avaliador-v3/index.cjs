'use strict';

const constants = require('./constants.cjs');
const { WasmPool, DEFAULT_WASM_PATH, hex64 } = require('./wasm-pool.cjs');
const { loadHints, pickHint, DEFAULT_HINTS_PATH } = require('./hints.cjs');
const {
  DEFAULT_GABARITOS_DIR,
  decodeEvent,
  computeAnimariumInfo,
  evaluateRules,
  findEarlyViolation,
  validateGabarito,
  loadGabaritos,
} = require('./rules-engine.cjs');
const {
  ArtificerEvaluator,
  createEvaluator,
  createEvaluatorSync,
} = require('./evaluator.cjs');

module.exports = {
  constants,
  WasmPool,
  DEFAULT_WASM_PATH,
  hex64,
  loadHints,
  pickHint,
  DEFAULT_HINTS_PATH,
  DEFAULT_GABARITOS_DIR,
  decodeEvent,
  computeAnimariumInfo,
  evaluateRules,
  findEarlyViolation,
  validateGabarito,
  loadGabaritos,
  ArtificerEvaluator,
  createEvaluator,
  createEvaluatorSync,
};
