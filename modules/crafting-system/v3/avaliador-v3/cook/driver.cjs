'use strict';

const m = require('../minimums.cjs');
const { TICK_MS } = require('../constants.cjs');
const heating = [0, m.PotTicks, m.OvenTicks, m.GrillTicks, m.BrewTicks, m.StillHeatTicks, 0, 0];
const flows = ['pot', 'oven', 'grill', 'brew', 'still', 'prep', 'water'];
const gabaritos = Object.fromEntries(flows.map((id, index) => [`cook.${id}`, {
  physical: { recipeWords: [index + 1, 1] },
  minRealMs: (heating[index + 1] + (id === 'still' ? m.StillFermentTicks : 0)) * TICK_MS,
  rules: [],
}]));

function validateAction(op, a, b, c) {
  if (b !== 0 || c !== 0) return false;
  switch (op) {
    case 1000: return a >= 0 && a < 12;
    case 1001:
    case 1004:
    case 1006: return a === 0;
    case 1002: return a >= 0 && a <= 100;
    case 1003: return a >= 0 && a <= 3;
    case 1005:
    case 1008: return a >= 1 && a <= 7;
    case 1007: return a >= 0 && a <= 7;
    default: return false;
  }
}

function pending(gabarito, words) {
  const flow = gabarito.physical.recipeWords[0];
  const phase = words[3];
  if (phase === 4) return null;
  const ferment = flow === 5 && phase <= 1;
  let ticks = phase >= 3 ? 0 : Math.max(0, (ferment ? m.StillFermentTicks : heating[flow]) - words[9]);
  if (ferment) ticks += m.StillHeatTicks;
  if (flow === 3 && phase === 2)
    ticks = Math.max(ticks, words[11] ? m.GrillSideTicks - (words[9] - words[17]) : m.GrillSideTicks);
  const message = phase === 3 ? 'Sirva o preparo antes de finalizar.' :
    phase === 0 ? 'Complete os ingredientes e inicie o preparo.' :
    flow === 1 && words[7] < m.PotStirs ? 'Mexa a panela na faixa de temperatura.' :
    flow === 3 && !words[11] ? 'Aqueça os dois lados e vire a peça.' :
    'Conclua o preparo e retire com a ferramenta indicada.';
  return { message, ticks };
}

function evaluate(gabarito, words) {
  const penalty = words[13];
  const failed = words[3] !== 4 || words[14] !== 0;
  return {
    passed: !failed,
    perfect: !failed && penalty === 0,
    marks: !failed ? penalty < 150 ? 2 : 1 : 0,
    failedRules: failed ? ['cook.correct-product'] : [],
    failedPerfectRules: penalty ? ['cook.process'] : [],
    earliestFailure: failed ? { hint: 'cozinha.produto' } : null,
  };
}

module.exports = { pending, gabaritos, validateAction, evaluate };
