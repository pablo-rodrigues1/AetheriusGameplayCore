'use strict';

const minimum = require('./minimums.cjs');
const fs = require('node:fs');
const path = require('node:path');
const {
  SIM_VERSION,
  EventType,
  EVENT_NAME_TO_TYPE,
  ANIMARIUM_TIERS,
  resolveRankMaxSoulSize,
} = require('./constants.cjs');

const DEFAULT_GABARITOS_DIR = path.join(__dirname, 'data', 'gabaritos');

/**
 * Decodifica um evento cru {tick, type, a, b, c} em campos nomeados de acordo com sim.h.
 */
function decodeEvent(ev, seqIndex = 0) {
  const d = { tick: ev.tick, seqIndex, type: ev.type, a: ev.a, b: ev.b, c: ev.c };
  switch (ev.type) {
    case EventType.CHARCOAL_ADD: d.fire = ev.a; d.fuelG = ev.b; break;
    case EventType.NO_CHARCOAL: d.fire = ev.a; break;
    case EventType.IGNITE: d.fire = ev.a; break;
    case EventType.IGNITE_FAILED: d.fire = ev.a; d.fuelG = ev.b; break;
    case EventType.FIRE_OUT: d.fire = ev.a; break;
    case EventType.BELLOWS: d.ember = ev.a; break;
    case EventType.GRAB: d.obj = ev.a; d.tool = ev.b; d.from = ev.c; break;
    case EventType.PLACE: d.obj = ev.a; d.loc = ev.b; d.T = ev.c; break;
    case EventType.METAL_HEATED: d.peakT = ev.a; d.color = ev.b; d.fire = ev.c; break;
    case EventType.REHEAT_CYCLE: d.n = ev.a; d.T = ev.b; break;
    case EventType.STRIKE:
      d.zone = ev.a;
      d.T = ev.b;
      d.force = ev.c & 0xFF;
      d.result = ev.c >> 8;
      break;
    case EventType.COLD_STRIKE: d.zone = ev.a; d.T = ev.b; break;
    case EventType.OFF_STRIKE: d.zone = ev.a; d.activeZone = ev.b; break;
    case EventType.OVER_STRIKE: d.zone = ev.a; break;
    case EventType.STRONG_STRIKE: d.zone = ev.a; break;
    case EventType.CRACKED: d.crack = ev.a; break;
    case EventType.BURNT: d.T = ev.a; break;
    case EventType.QUENCH: d.T = ev.a; d.cracked = ev.b; d.metal = ev.c; break;
    case EventType.MELTED: d.T = ev.a; break;
    case EventType.POUR: d.mold = ev.a; d.meltFrac = ev.b; d.T = ev.c; break;
    case EventType.POUR_PARTIAL: d.meltFrac = ev.a; break;
    case EventType.POUR_NO_MOLD: d.mold = ev.a; break;
    case EventType.SOLIDIFIED: d.T = ev.a; break;
    case EventType.DEMOLD: d.solid = ev.a; d.ticks = ev.b; d.result = ev.c; break;
    case EventType.MOLD_MOVE: d.mold = ev.a; d.loc = ev.b; break;
    case EventType.MOLD_CHECK: d.mold = ev.a; d.shapeMin = ev.b; d.deform = ev.c; break;
    case EventType.CUT_BEGIN: d.moldOk = ev.a; break;
    case EventType.TRACE_JUMP: d.dx = ev.a; d.dy = ev.b; break;
    case EventType.CUT: d.coverage = ev.a; d.moldOk = ev.b; d.off = ev.c; break;
    case EventType.STRETCH: d.edge = ev.a; d.pulls = ev.b; break;
    case EventType.STITCH_EDGE: d.part = ev.a; d.index = ev.b; d.stretched = ev.c; break;
    case EventType.STITCH_TEAR: d.part = ev.a; break;
    case EventType.STITCH_REPEAT: d.part = ev.a; d.index = ev.b; break;
    case EventType.POLISH: d.polish = ev.a; break;
    case EventType.GEM_STRIKE: d.force = ev.a; d.set = ev.b; break;
    case EventType.GEM_STRESS: d.force = ev.a; break;
    case EventType.FIT_HANDLE: d.T = ev.a; break;
    case EventType.HANDLE_SCORCHED: d.T = ev.a; break;
    case EventType.WEDGE_STRIKE: d.n = ev.a; d.force = ev.b; break;
    case EventType.GRIND: d.grain = ev.a; d.force = ev.b; break;
    case EventType.POWDER: d.grain = ev.a; d.handlePrepared = ev.b; break;
    case EventType.TORCH_PASS: d.ticks = ev.a; d.emberMax = ev.b; d.consumed = ev.c; break;
    case EventType.TORCH_CONSUMED: d.reason = ev.a; break;
    case EventType.BREAK: d.cloudy = ev.a; break;
    case EventType.TURN: d.T = ev.a; d.result = ev.b; d.shape = ev.c; break;
    case EventType.VESSEL_INSERT: d.T = ev.a; d.shape = ev.b; break;
    case EventType.VESSEL_CRACK: d.reason = ev.a; break;
    case EventType.VESSEL_SEATED: d.pos = ev.a; break;
    case EventType.VALVE: d.valve = ev.a; d.pos = ev.b; break;
    case EventType.SALT_INSERT: d.salt = ev.a; d.total = ev.b; break;
    case EventType.SALTS_TOGETHER: d.salt = ev.a; break;
    case EventType.NO_SALT: d.salt = ev.a; break;
    case EventType.ZENITE_EARLY: d.stability = ev.a; break;
    case EventType.SEALED: d.avgStab = ev.a; d.conjTicks = ev.b; d.emberMin = ev.c; break;
    case EventType.HARVEST: d.n = ev.a; break;
    case EventType.ASSEMBLE: d.buckleReady = ev.a; break;
    case EventType.BUCKLE_FIX: d.force = ev.a; break;
    case EventType.RATE: d.op = ev.a; break;
    case EventType.INVALID: d.op = ev.a; d.reason = ev.b; break;
    case EventType.SHAFTS_CUT: d.count = ev.a; break;
    case EventType.HEADS_ATTACHED: d.shaftsCut = ev.a; d.shapeMin = ev.b; d.T = ev.c; break;
    default: break;
  }
  return d;
}

/**
 * Testa um mapa de condicoes { campo: valor | { eq, ne, min, max, in } } contra um objeto.
 */
function matchesCond(obj, cond) {
  if (!cond) return true;
  for (const [field, spec] of Object.entries(cond)) {
    const val = obj[field];
    if (val === undefined) return false;
    if (spec !== null && typeof spec === 'object' && !Array.isArray(spec)) {
      if (spec.eq !== undefined && val !== spec.eq) return false;
      if (spec.ne !== undefined && val === spec.ne) return false;
      if (spec.min !== undefined && val < spec.min) return false;
      if (spec.max !== undefined && val > spec.max) return false;
      if (Array.isArray(spec.in) && !spec.in.includes(val)) return false;
    } else {
      if (val !== spec) return false;
    }
  }
  return true;
}

function resolveEventType(name) {
  const t = EVENT_NAME_TO_TYPE[name];
  if (t === undefined) {
    throw new Error(`Evento desconhecido no gabarito: "${name}"`);
  }
  return t;
}

function selectEvents(decodedEvents, selector) {
  if (typeof selector === 'string') {
    const type = resolveEventType(selector);
    return decodedEvents.filter(e => e.type === type);
  }
  const type = resolveEventType(selector.event);
  return decodedEvents.filter(e => e.type === type && matchesCond(e, selector.where));
}

function compareEventOrder(x, y) {
  return (x.tick - y.tick) || (x.seqIndex - y.seqIndex);
}

function testNumericBounds(val, { eq, min, max }) {
  if (val === undefined || val === null) return false;
  if (eq !== undefined && val !== eq) return false;
  if (min !== undefined && val < min) return false;
  if (max !== undefined && val > max) return false;
  return true;
}

/**
 * Calcula os dados derivados do Animarium (P5 + P13):
 * tamanho pedido = min(sais inseridos), limitado por rankMax; excesso perdido.
 */
function computeAnimariumInfo(saltsUsed, rank) {
  const s = Array.isArray(saltsUsed) ? saltsUsed : [0, 0, 0];
  const requestedSize = Math.min(s[0] || 0, s[1] || 0, s[2] || 0);
  const rankMax = resolveRankMaxSoulSize(rank);
  const grantedSize = requestedSize > 0 ? Math.min(requestedSize, rankMax) : 0;
  const cappedByRank = requestedSize > rankMax;
  const balanced = requestedSize > 0 && s[0] === s[1] && s[1] === s[2];
  const excessLost = [
    Math.max(0, (s[0] || 0) - grantedSize),
    Math.max(0, (s[1] || 0) - grantedSize),
    Math.max(0, (s[2] || 0) - grantedSize),
  ];
  const tierInfo = grantedSize >= 1 && grantedSize <= 5 ? ANIMARIUM_TIERS[grantedSize] : null;
  return {
    requestedSize,
    grantedSize,
    rankMax,
    tier: tierInfo ? tierInfo.tier : null,
    definitionId: tierInfo ? tierInfo.definitionId : null,
    outputFormKey: tierInfo ? tierInfo.outputFormKey : null,
    outputEditorId: tierInfo ? tierInfo.editorId : null,
    cappedByRank,
    balanced,
    saltsUsed: [s[0] || 0, s[1] || 0, s[2] || 0],
    excessLost,
  };
}

function buildFinalContext(simMetrics, extra) {
  const ctx = Object.assign({}, simMetrics || {});
  if (extra && extra.animarium) {
    ctx.animariumCapped = extra.animarium.cappedByRank ? 1 : 0;
    ctx.animariumBalanced = extra.animarium.balanced ? 1 : 0;
    ctx.animariumRequestedSize = extra.animarium.requestedSize;
    ctx.animariumGrantedSize = extra.animarium.grantedSize;
  }
  return ctx;
}

/**
 * Avalia um gabarito completo sobre eventos e metricas finais do sim.
 * Retorna: { passed, perfect, marks, failedRules, failedPerfectRules, earliestFailure, perfectPassed, perfectTotal, animarium? }
 */
function evaluateRules(gabarito, rawEvents, simMetrics, context = {}) {
  const decoded = rawEvents.map((ev, idx) => decodeEvent(ev, idx));
  const finalTick = simMetrics && Number.isFinite(simMetrics.tick)
    ? simMetrics.tick
    : (decoded.length ? decoded[decoded.length - 1].tick : 0);

  const isAnimarium = Boolean(gabarito.animarium);
  const animarium = isAnimarium ? computeAnimariumInfo(context.saltsUsed, context.rank) : null;
  const finalCtx = buildFinalContext(simMetrics, { animarium });

  const failedRules = [];
  const failedPerfectRules = [];
  let perfectTotal = 0;
  let perfectPassed = 0;
  let qualityMisses = 0;
  const processWarnings = new Map([
    [EventType.HAMMER_WEAK, 'hammer_weak'],
    [EventType.HAMMER_HARD, 'hammer_hard'],
    [EventType.QUENCH_SHORT, 'quench_short'],
    [EventType.FORGE_OVERHEAT, 'forge_overheat'],
    [EventType.VISE_WARNING, 'vise_warning'],
    [EventType.POUR_NO_MOLD, 'pour_no_mold'],
    [EventType.POUR_PARTIAL, 'pour_partial'],
    [EventType.STITCH_TEAR, 'stitch_tear'],
  ]);
  for (const [eventType, id] of processWarnings) {
    if (rawEvents.some(event => event.type === eventType)) {
      ++qualityMisses;
      ++perfectTotal;
      failedPerfectRules.push({ id });
    }
  }

  const rules = gabarito.rules || [];
  for (let idx = 0; idx < rules.length; ++idx) {
    const rule = rules[idx];
    const severity = rule.severity || 'fail';
    const isFailRule = severity === 'fail';
    // Politica 05-12: 'quality' nao encerra a sessao; violar so derruba a qualidade (conta como miss de perfeito).
    const isQuality = severity === 'quality';
    const countsFail = isFailRule || isQuality;
    let qualityMiss = false;
    let perfectRecorded = false;
    const isPerfectOnly = severity === 'perfect';
    const priority = rule.priority !== undefined ? rule.priority : idx;

    const recordFail = (tick) => {
      if (isQuality) { qualityMiss = true; return; }
      failedRules.push({
        id: rule.id,
        hint: rule.hint || 'generica',
        tick: tick !== undefined && tick !== null ? tick : finalTick,
        priority,
      });
    };

    const recordPerfect = (ok) => {
      perfectRecorded = true;
      if (qualityMiss) ok = false;
      perfectTotal += 1;
      if (ok) perfectPassed += 1;
      else failedPerfectRules.push({ id: rule.id });
    };

    switch (rule.type) {
      case 'sewing': {
        const parts = new Map();
        for (const ev of selectEvents(decoded, rule.event)) {
          if (ev.stretched !== 1) continue;
          if (!parts.has(ev.part)) parts.set(ev.part, new Set());
          parts.get(ev.part).add(ev.index);
        }
        const done = [...parts.values()].filter(points => points.size >= minimum.SewingPoints);
        if (done.length < minimum.SewingParts) recordFail(finalTick);
        recordPerfect(done.filter(points => points.size > minimum.SewingPoints).length >= minimum.SewingParts);
        break;
      }
      case 'require': {
        let matches = selectEvents(decoded, { event: rule.event, where: rule.where });
        if (rule.after) {
          const afterEvs = selectEvents(decoded, rule.after);
          const afterTick = afterEvs.length ? afterEvs[0].tick : Infinity;
          matches = matches.filter(e => e.tick >= afterTick);
        }
        let chosen = null;
        if (matches.length > 0) {
          if (rule.pick === 'last') chosen = matches[matches.length - 1];
          else if (rule.pick === 'any') chosen = matches.find(e => matchesCond(e, rule.cond)) || matches[0];
          else chosen = matches[0];
        }
        const ok = chosen !== null && matchesCond(chosen, rule.cond);
        if (countsFail && !ok) {
          recordFail(chosen ? chosen.tick : finalTick);
        }
        if (isPerfectOnly) {
          recordPerfect(ok);
        } else if (rule.perfectCond) {
          let pChosen = chosen;
          if (rule.pick === 'any' && matches.length > 0) {
            pChosen = matches.find(e => matchesCond(e, rule.cond) && matchesCond(e, rule.perfectCond)) || chosen;
          }
          recordPerfect(ok && pChosen !== null && matchesCond(pChosen, rule.perfectCond));
        }
        break;
      }

      case 'forbid': {
        const matches = selectEvents(decoded, { event: rule.event, where: rule.where });
        const max = rule.max !== undefined ? rule.max : 0;
        const ok = matches.length <= max;
        if (countsFail && !ok) {
          recordFail(matches[max].tick);
        }
        if (isPerfectOnly) {
          recordPerfect(ok);
        } else if (rule.perfectMax !== undefined) {
          recordPerfect(matches.length <= rule.perfectMax);
        }
        break;
      }

      case 'before': {
        const aEvs = selectEvents(decoded, rule.a);
        const bEvs = selectEvents(decoded, rule.b);
        const mode = rule.mode || 'first_before_first';
        let ok = false;
        let failTick = finalTick;

        if (aEvs.length === 0) {
          ok = false;
          failTick = bEvs.length ? bEvs[0].tick : finalTick;
        } else if (bEvs.length === 0) {
          ok = false;
          failTick = finalTick;
        } else if (mode === 'strict_before') {
          ok = aEvs[0].tick < bEvs[0].tick;
          failTick = bEvs[0].tick;
        } else if (mode === 'all_before_first') {
          const lastA = aEvs[aEvs.length - 1];
          const firstB = bEvs[0];
          ok = compareEventOrder(lastA, firstB) <= 0;
          failTick = firstB.tick;
        } else {
          ok = compareEventOrder(aEvs[0], bEvs[0]) <= 0;
          failTick = bEvs[0].tick;
        }

        if (countsFail && !ok) recordFail(failTick);
        if (isPerfectOnly) recordPerfect(ok);
        break;
      }

      case 'count': {
        const matches = selectEvents(decoded, { event: rule.event, where: rule.where });
        const n = matches.length;
        const ok = testNumericBounds(n, { eq: rule.eq, min: rule.min, max: rule.max });
        if (countsFail && !ok) {
          const tick = (rule.max !== undefined && n > rule.max) ? matches[rule.max].tick : finalTick;
          recordFail(tick);
        }
        if (isPerfectOnly) {
          recordPerfect(ok);
        } else if (rule.perfectMin !== undefined || rule.perfectMax !== undefined || rule.perfectEq !== undefined) {
          recordPerfect(ok && testNumericBounds(n, {
            eq: rule.perfectEq,
            min: rule.perfectMin,
            max: rule.perfectMax,
          }));
        }
        break;
      }

      case 'every': {
        const matches = selectEvents(decoded, { event: rule.event, where: rule.where });
        const bad = matches.find(e => !matchesCond(e, rule.cond));
        const ok = !bad && (!rule.requireNonEmpty || matches.length > 0);
        if (countsFail && !ok) {
          recordFail(bad ? bad.tick : finalTick);
        }
        if (isPerfectOnly) {
          recordPerfect(ok);
        } else if (rule.perfectCond) {
          const pBad = matches.find(e => !matchesCond(e, rule.perfectCond));
          recordPerfect(ok && !pBad && (!rule.requireNonEmpty || matches.length > 0));
        }
        break;
      }

      case 'distinct': {
        const matches = selectEvents(decoded, { event: rule.event, where: rule.where });
        const set = new Set();
        for (const e of matches) {
          if (e[rule.field] !== undefined) set.add(e[rule.field]);
        }
        const n = set.size;
        const ok = testNumericBounds(n, { eq: rule.eq, min: rule.min, max: rule.max });
        if (countsFail && !ok) recordFail(finalTick);
        if (isPerfectOnly) recordPerfect(ok);
        break;
      }

      case 'final': {
        const val = finalCtx[rule.field];
        const ok = testNumericBounds(val, { eq: rule.eq, min: rule.min, max: rule.max });
        if (countsFail && !ok) recordFail(finalTick);
        if (isPerfectOnly) {
          recordPerfect(ok);
        } else if (rule.perfectMin !== undefined || rule.perfectMax !== undefined || rule.perfectEq !== undefined) {
          recordPerfect(ok && testNumericBounds(val, {
            eq: rule.perfectEq,
            min: rule.perfectMin,
            max: rule.perfectMax,
          }));
        }
        break;
      }

      default:
        throw new Error(`Tipo de regra desconhecido no gabarito: "${rule.type}"`);
    }
    if (isQuality && !perfectRecorded) recordPerfect(!qualityMiss);
    if (qualityMiss) qualityMisses += 1;
  }

  // Ordenar falhas cronologicamente (menor tick primeiro; desempate por priority) (§4.1 regra 1)
  failedRules.sort((x, y) => (x.tick - y.tick) || (x.priority - y.priority));

  const passed = failedRules.length === 0;
  const perfect = passed && failedPerfectRules.length === 0;
  let marks = 0;
  if (perfect) {
    marks = 3;
  } else if (passed && qualityMisses > 0) {
    // Politica 05-12: desvio de processo corrigido nao encerra, mas a peca sai com qualidade minima
    marks = 1;
  } else if (passed) {
    const ratio = perfectTotal > 0 ? (perfectPassed / perfectTotal) : 0;
    marks = ratio >= 0.5 ? 2 : 1;
  }

  return {
    passed,
    perfect,
    marks,
    failedRules,
    failedPerfectRules,
    earliestFailure: failedRules.length ? failedRules[0] : null,
    perfectPassed,
    perfectTotal,
    qualityMisses,
    animarium,
  };
}

/**
 * Para cancelamento/aborto apos compromisso (P2' / P7): encontra somente erros
 * ja cometidos de fato ate o momento (eventos proibidos, condicoes violadas em
 * eventos ja ocorridos, ou b ocorrido antes de a). Se nao houver erro ainda,
 * retorna null (o chamador usa a dica 'generica', §5.5 item 4).
 */
function findEarlyViolation(gabarito, rawEvents) {
  const decoded = rawEvents.map((ev, idx) => decodeEvent(ev, idx));
  const violations = [];
  const rules = gabarito.rules || [];

  for (let idx = 0; idx < rules.length; ++idx) {
    const rule = rules[idx];
    if ((rule.severity || 'fail') !== 'fail') continue;
    const priority = rule.priority !== undefined ? rule.priority : idx;

    if (rule.type === 'forbid') {
      const matches = selectEvents(decoded, { event: rule.event, where: rule.where });
      const max = rule.max !== undefined ? rule.max : 0;
      if (matches.length > max) {
        violations.push({ id: rule.id, hint: rule.hint || 'generica', tick: matches[max].tick, priority });
      }
    } else if (rule.type === 'every') {
      const matches = selectEvents(decoded, { event: rule.event, where: rule.where });
      const bad = matches.find(e => !matchesCond(e, rule.cond));
      if (bad) {
        violations.push({ id: rule.id, hint: rule.hint || 'generica', tick: bad.tick, priority });
      }
    } else if (rule.type === 'before') {
      const aEvs = selectEvents(decoded, rule.a);
      const bEvs = selectEvents(decoded, rule.b);
      if (bEvs.length > 0) {
        const mode = rule.mode || 'first_before_first';
        if (aEvs.length === 0) {
          violations.push({ id: rule.id, hint: rule.hint || 'generica', tick: bEvs[0].tick, priority });
        } else if (mode === 'strict_before' && !(aEvs[0].tick < bEvs[0].tick)) {
          violations.push({ id: rule.id, hint: rule.hint || 'generica', tick: bEvs[0].tick, priority });
        } else if (mode === 'all_before_first' && !(compareEventOrder(aEvs[aEvs.length - 1], bEvs[0]) <= 0)) {
          violations.push({ id: rule.id, hint: rule.hint || 'generica', tick: bEvs[0].tick, priority });
        } else if (mode === 'first_before_first' && !(compareEventOrder(aEvs[0], bEvs[0]) <= 0)) {
          violations.push({ id: rule.id, hint: rule.hint || 'generica', tick: bEvs[0].tick, priority });
        }
      }
    } else if (rule.type === 'require' && rule.cond) {
      const matches = selectEvents(decoded, { event: rule.event, where: rule.where });
      if (matches.length > 0 && rule.pick !== 'last' && rule.pick !== 'any') {
        if (!matchesCond(matches[0], rule.cond)) {
          violations.push({ id: rule.id, hint: rule.hint || 'generica', tick: matches[0].tick, priority });
        }
      }
    }
  }

  violations.sort((x, y) => (x.tick - y.tick) || (x.priority - y.priority));
  return violations.length ? violations[0] : null;
}

function validateGabarito(gab, hintsMap = null, srcName = '') {
  if (!gab || typeof gab.flow !== 'string' || !gab.flow) {
    throw new Error(`Gabarito sem campo "flow" (${srcName})`);
  }
  if (gab.simVersion !== SIM_VERSION) {
    throw new Error(`Gabarito ${gab.flow} tem simVersion=${gab.simVersion}, esperado ${SIM_VERSION}`);
  }
  if (!gab.physical || typeof gab.physical !== 'object') {
    throw new Error(`Gabarito ${gab.flow} sem bloco "physical"`);
  }
  if (!Number.isFinite(gab.minRealMs) || gab.minRealMs < 0) {
    throw new Error(`Gabarito ${gab.flow} com minRealMs invalido`);
  }
  if (!Array.isArray(gab.rules) || gab.rules.length === 0) {
    throw new Error(`Gabarito ${gab.flow} sem regras`);
  }
  for (const r of gab.rules) {
    if (!r.id || !r.type) throw new Error(`Regra invalida em ${gab.flow}`);
    if (r.event) resolveEventType(r.event);
    if (r.a) resolveEventType(typeof r.a === 'string' ? r.a : r.a.event);
    if (r.b) resolveEventType(typeof r.b === 'string' ? r.b : r.b.event);
    if (r.after) resolveEventType(typeof r.after === 'string' ? r.after : r.after.event);
    if ((r.severity || 'fail') === 'fail' && hintsMap && r.hint && !hintsMap.has(r.hint)) {
      throw new Error(`Gabarito ${gab.flow} regra ${r.id} referencia dica inexistente "${r.hint}"`);
    }
  }
}

function loadGabaritos(dirPath = DEFAULT_GABARITOS_DIR, hintsMap = null) {
  const files = fs.readdirSync(dirPath).filter(f => f.endsWith('.json')).sort();
  const map = new Map();
  for (const f of files) {
    const full = path.join(dirPath, f);
    const gab = JSON.parse(fs.readFileSync(full, 'utf8'));
    validateGabarito(gab, hintsMap, f);
    if (map.has(gab.flow)) {
      throw new Error(`Fluxo duplicado nos gabaritos: "${gab.flow}"`);
    }
    map.set(gab.flow, Object.freeze(gab));
  }
  return map;
}

module.exports = {
  DEFAULT_GABARITOS_DIR,
  decodeEvent,
  computeAnimariumInfo,
  evaluateRules,
  findEarlyViolation,
  validateGabarito,
  loadGabaritos,
};
