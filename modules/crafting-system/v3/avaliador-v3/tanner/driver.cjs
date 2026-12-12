'use strict';

const minimum = require('../minimums.cjs');
const { EventType } = require('../constants.cjs');

const warningEvent = 1201;
const stageEvent = 1202;
const stage = { treated: 3, sized: 4, stitched: 5, fitted: 6, riveted: 7 };
const gabaritos = {
  'T.tan': flow(1, ['treated']),
  'T.strips': flow(2, ['cut']),
  'T.sew': flow(3, ['cut', 'stitched', 'riveted']),
  'T.metal': flow(4, ['sized', 'quenched']),
  'T.assemble': flow(5, ['cut', 'stitched', 'sized', 'quenched', 'fitted', 'riveted']),
  'T.general': flow(6, ['cut', 'stitched', 'riveted']),
};

function flow(id, productSteps) {
  return { minRealMs: 800, physical: { recipeWords: [id] }, rules: [], productSteps };
}

function bindRecipeWords(words, physical) {
  const flowId = words[0];
  return [flowId, flowId === 4 || flowId === 5 ? Math.min(12, physical.charcoal) : 0];
}

function validateAction(op, a, b, c) {
  const zero = a === 0 && b === 0 && c === 0;
  switch (op) {
    case 1200: case 1204: return a >= 0 && a <= 3 && b === 0 && c === 0;
    case 1206: return a >= 0 && a <= 2 && b === 0 && c === 0;
    case 1201: case 1202: case 1203: case 1205:
    case 1221: case 1223: case 1226: case 1233: case 1251: case 1252:
    case 1255: case 1256: case 1257: return zero;
    case 1224: return a === 1 && (b === 0 || b === 1) && c === 0;
    case 1225: return [0, 1, 3, 4, 5].includes(a) && b === 0 && c === 0;
    case 1230: return (a === 0 || a === 2) && (b === 4 || b === 8) && c === 0;
    case 1232: return Math.abs(a) <= 150 && Math.abs(b) <= 120 && c === 0;
    case 1234: return a >= 0 && a <= 3 && b === 0 && c === 0;
    case 1253: case 1254: return Math.abs(a) <= 1000 && Math.abs(b) <= 1000 && c === 0;
    case 1261: return Math.abs(a) <= minimum.TraceDelta && Math.abs(b) <= minimum.TraceDelta && c === 0;
    default: return false;
  }
}

const warnings = new Set([
  warningEvent, EventType.BURNT, EventType.CRACKED,
  EventType.FORGE_OVERHEAT, EventType.COLD_STRIKE, EventType.OFF_STRIKE,
  EventType.OVER_STRIKE, EventType.STRONG_STRIKE, EventType.HAMMER_WEAK,
  EventType.HAMMER_HARD, EventType.QUENCH_SHORT, EventType.TRACE_JUMP,
  EventType.RATE,
]);

function evaluate(gabarito, state, events) {
  const completed = new Set();
  const quality = new Set();
  if (state[7] === 1) completed.add('quenched');
  for (const event of events) {
    if (warnings.has(event.type) && !(event.type === warningEvent && (event.b === 101 || event.c !== 0))) quality.add(event.type);
    if (event.type === EventType.CUT && event.a >= (gabarito.physical.recipeWords[0] === 2 ? minimum.StripsCoverage : 1) && event.b === 1) {
      completed.add('cut');
      if (event.a < 920 || event.c > 0) quality.add(EventType.CUT);
    }
    if (event.type === stageEvent) {
      for (const [step, value] of Object.entries(stage)) {
        if (event.a === value) completed.add(step);
      }
    }
  }
  const failedRules = gabarito.productSteps
    .filter(step => !completed.has(step))
    .map(step => ({ id: `tanner.product.${step}`, hint: 'generica' }));
  const passed = failedRules.length === 0;
  const perfect = passed && quality.size === 0;
  return {
    passed,
    perfect,
    marks: perfect ? 3 : passed ? 1 : 0,
    failedRules,
    failedPerfectRules: [...quality].map(type => ({ id: `tanner.quality.${type}` })),
    earliestFailure: failedRules[0] ?? null,
    perfectPassed: Number(perfect),
    perfectTotal: 1,
    qualityMisses: quality.size,
  };
}

function pending(gabarito, state, events, tick) {
  const result = evaluate(gabarito, state, events);
  if (result.passed) return null;
  const ticks = state[1] && !state[5] ? Math.max(0, minimum.DryTicks - (tick - state[1] + 1)) : 0;
  return { ticks, message: ticks ? 'Aguarde a secagem da pele.' :
    result.earliestFailure.id.endsWith('.cut') ? 'Continue o traçado do contorno.' : 'Conclua as etapas do curtume.' };
}

module.exports = { pending, gabaritos, validateAction, evaluate, bindRecipeWords };
