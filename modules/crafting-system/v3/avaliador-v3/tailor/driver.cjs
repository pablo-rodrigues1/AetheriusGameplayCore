'use strict';

const { FLOW, FLOW_IDS } = require('./flows.cjs');
const statusWord = 6;
const penaltyWord = 8;
const gabaritos = Object.fromEntries(Object.entries(FLOW_IDS).map(([mask, flowId]) => {
  const flows = Number(mask);
  return [flowId, {
    minRealMs: 1200,
    physical: { recipeWords: [flows, flows & FLOW.dye ? 3 : 0, 4, 8, 1] },
    rules: [],
  }];
}));

function validateAction(op, a, b, c) {
  if (op < 1100 || op > 1119 || c !== 0) return false;
  if (op === 1108) return Math.abs(a) <= 1000 && Math.abs(b) <= 1000;
  if (b !== 0) return false;
  if (op === 1103) return a >= 1 && a <= 9;
  if (op === 1106) return a >= 1 && a <= 4;
  if (op === 1113) return a >= 0 && a <= 1000;
  if (op === 1114) return a === 1 || a === 2;
  return a === 0;
}

function evaluate(_gabarito, state) {
  const passed = state[statusWord] === 1;
  const penalty = state[penaltyWord];
  const perfect = passed && penalty === 0;
  const failedRules = passed ? [] : [{ id: 'tailor.product', hint: 'alfaiate.produto' }];
  const failedPerfectRules = penalty > 0 ? [{ id: 'tailor.quality', penalty }] : [];
  return {
    passed, perfect, marks: perfect ? 3 : passed ? 1 : 0,
    earliestFailure: failedRules[0] || null, failedRules, failedPerfectRules,
    perfectPassed: Number(perfect), perfectTotal: 1, qualityMisses: Number(penalty > 0),
  };
}

function pending(_gabarito, state) {
  return state[statusWord] === 0 ? {message:'Conclua e apresente a peça.'} : null;
}

module.exports = { pending, gabaritos, validateAction, evaluate };
