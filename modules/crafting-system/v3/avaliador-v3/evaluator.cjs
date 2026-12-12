'use strict';

const { validAction } = require('./artificer-actions.cjs');
const minimum = require('./minimums.cjs');
const crypto = require('node:crypto');
const { getDriver, firstOp } = require('./profession-registry.cjs');
const {
  SIM_VERSION,
  TICK_MS,
  MAX_TICKS,
  LIMITS,
  Op,
  Obj,
  EventType,
  CANCEL_REASONS,
  ABORT_REASONS,
  resolveRankMaxSoulSize,
} = require('./constants.cjs');
const { WasmPool, DEFAULT_WASM_PATH } = require('./wasm-pool.cjs');
const { loadHints, pickHint, DEFAULT_HINTS_PATH } = require('./hints.cjs');
const {
  loadGabaritos,
  evaluateRules,
  findEarlyViolation,
  computeAnimariumInfo,
  DEFAULT_GABARITOS_DIR,
} = require('./rules-engine.cjs');

function isInt32(n) {
  return Number.isInteger(n) && n >= LIMITS.INT32_MIN && n <= LIMITS.INT32_MAX;
}

function isInt16(n) {
  return Number.isInteger(n) && n >= LIMITS.INT16_MIN && n <= LIMITS.INT16_MAX;
}

function clampInt(n, min, max, fallback) {
  if (!Number.isFinite(n)) return fallback;
  const v = Math.trunc(n);
  return v < min ? min : (v > max ? max : v);
}

function defaultRandomInt(min, max) {
  return crypto.randomInt(min, max);
}

/**
 * Mescla acoes normais e amostras do canal `trace` em ordem de tick.
 * No mesmo tick: acoes normais (ex.: OP_CUT_BEGIN) < OP_TRACE < OP_CUT_END.
 */
function mergeActionsAndTrace(acts, trace) {
  const items = [];
  let cutEndTick = -1;
  for (let i = 0; i < acts.length; ++i) {
    const a = acts[i];
    if (a[1] === Op.CUT_END) cutEndTick = a[0];
    const order = (a[0] === cutEndTick) ? 2 : 0;
    items.push({ tick: a[0], order, idx: i, tuple: a });
  }
  if (trace && Array.isArray(trace.d) && trace.d.length > 0) {
    const count = trace.d.length / 2;
    for (let k = 0; k < count; ++k) {
      items.push({
        tick: trace.fromTick + k,
        order: 1,
        idx: k,
        tuple: [trace.fromTick + k, Op.TRACE, trace.d[k * 2], trace.d[k * 2 + 1], 0],
      });
    }
  }
  items.sort((x, y) => (x.tick - y.tick) || (x.order - y.order) || (x.idx - y.idx));
  return items;
}

/**
 * Avaliador do servidor da bancada do Artifice (Fase 3 — DESIGN_MINIGAME.md v2 + §12.1 + §13).
 * Modulo puro em Node.js sem dependencias dos repositorios oficiais.
 */
class ArtificerEvaluator {
  constructor({
    pool,
    gabaritos,
    hints,
    now = () => Date.now(),
    randomInt = defaultRandomInt,
    onDesync = null,
  }) {
    this._pool = pool;
    this._gabaritos = gabaritos;
    this._hints = hints;
    this._now = now;
    this._randomInt = randomInt;
    this._onDesync = onDesync;

    this._sessions = new Map();     // sessionId -> SessionState
    this._resultCache = new Map();  // sessionId -> { result, expiresAtMs }
  }

  get pool() { return this._pool; }
  get simVersion() { return SIM_VERSION; }
  listFlows() { return Array.from(this._gabaritos.keys()).sort(); }
  getGabarito(flowId) { return this._gabaritos.get(flowId) || null; }

  /**
   * Abre uma nova sessao de avaliacao (equivalente ao tratamento de aetheriusArtificer:select -> open).
   * Nunca retorna o gabarito, regras ou dicas no openPayload (§5.7).
   */
  openSession({
    sessionId,
    flowId,
    recipeId = null,
    profession = 0,
    rank = 'novice',
    simVersion = SIM_VERSION,
    seed = null,
    physicalOverride = null,
    charcoalAvailable = null,
    saltsAvailable = null,
    bottleFull = null,
    nowMs = null,
  }) {
    if (simVersion !== SIM_VERSION) {
      return {
        ok: false,
        code: 'SIM_VERSION_MISMATCH',
        message: 'Atualize o cliente.',
        expectedSimVersion: SIM_VERSION,
      };
    }
    if (!sessionId || typeof sessionId !== 'string') {
      return { ok: false, code: 'INVALID_SESSION_ID' };
    }
    if (this._sessions.has(sessionId)) {
      return { ok: false, code: 'SESSION_ALREADY_OPEN' };
    }
    const driver = getDriver(profession);
    const gabarito = profession ? driver?.gabaritos[flowId] : this._gabaritos.get(flowId);
    if (!gabarito) {
      return { ok: false, code: 'UNKNOWN_FLOW', flowId };
    }

    const openedAtMs = nowMs !== null ? nowMs : this._now();
    const basePhys = gabarito.physical;
    const ov = (physicalOverride && typeof physicalOverride === 'object') ? physicalOverride : {};

    let flags = ov.flags !== undefined ? (ov.flags | 0) : (basePhys.flags | 0);
    if (bottleFull === true) flags |= 32;  // RF_BOTTLE_FULL
    if (bottleFull === false) flags &= ~32;

    const baseSalts = Array.isArray(ov.salts) ? ov.salts : (Array.isArray(basePhys.salts) ? basePhys.salts : [0, 0, 0]);
    const rawSalts = Array.isArray(saltsAvailable) ? saltsAvailable : baseSalts;
    const salts = [
      clampInt(rawSalts[0], 0, 5, 0),
      clampInt(rawSalts[1], 0, 5, 0),
      clampInt(rawSalts[2], 0, 5, 0),
    ];

    const charcoal = charcoalAvailable !== null
      ? clampInt(charcoalAvailable, 0, 1000, 0)
      : clampInt(ov.charcoal !== undefined ? ov.charcoal : basePhys.charcoal, 0, 1000, 20);

    const physical = {
      metal: clampInt(ov.metal !== undefined ? ov.metal : basePhys.metal, 0, 3, 0),
      zones: clampInt(ov.zones !== undefined ? ov.zones : basePhys.zones, 1, 20, 1),
      work: clampInt(ov.work !== undefined ? ov.work : basePhys.work, 1, 100, 1),
      flags,
      massG: clampInt(ov.massG !== undefined ? ov.massG : basePhys.massG, 1, 100000, 100),
      charcoal,
      salts,
      rankTier: resolveRankMaxSoulSize(rank),
    };

    const resolvedSeed = (seed !== null && seed !== undefined)
      ? (seed >>> 0)
      : (this._randomInt(1, 0x7FFFFFFF) >>> 0);

    if (driver) {
      physical.profession = profession;
      const recipeWords = ov.recipeWords ?? basePhys.recipeWords;
      physical.recipeWords = driver.bindRecipeWords?.(recipeWords, physical) ?? recipeWords;
    }
    this._pool.open(sessionId, physical, resolvedSeed);

    const minRealMs = gabarito.minRealMs;

    const session = {
      sessionId,
      flowId,
      recipeId: recipeId || flowId,
      rank,
      gabarito,
      driver,
      physical,
      seed: resolvedSeed,
      minRealMs,
      openedAtMs,
      lastBatchAtMs: openedAtMs,
      leaseUntilMs: openedAtMs + LIMITS.LEASE_MS,
      focusLostAtMs: null,
      pendingFocusGap: null,
      lastSeq: 0,
      lastTick: 0,
      lastViseTick: -1, lastTraceTick: -1, traceCount: 0,
      lastAck: null,
      totalActions: 0,
      batchTimestamps: [],
      actionWindow: [], // [{ atMs, count }]
      events: [],
      charcoalUsed: 0,
      saltsUsed: [0, 0, 0],
      committed: false,
      committedTick: -1,
      desyncs: [],
      maxLagMs: 0,
      maxLeadMs: 0,
      recoveryBatches: 0,
      simFinished: false,
      closed: false,
    };

    this._sessions.set(sessionId, session);
    this._resultCache.delete(sessionId);

    return {
      ok: true,
      sessionId,
      openPayload: {
        sessionId,
        recipeId: session.recipeId,
        physical,
        seed: resolvedSeed,
        simVersion: SIM_VERSION,
        leaseMs: LIMITS.LEASE_MS,
        serverNowMs: openedAtMs,
      },
    };
  }

  getSessionState(sessionId) {
    const s = this._sessions.get(sessionId);
    if (!s) return null;
    return {
      sessionId: s.sessionId,
      flowId: s.flowId,
      committed: s.committed,
      committedTick: s.committedTick,
      lastSeq: s.lastSeq,
      lastTick: s.lastTick,
      leaseUntilMs: s.leaseUntilMs,
      focusLostAtMs: s.focusLostAtMs,
      charcoalUsed: s.charcoalUsed,
      saltsUsed: [...s.saltsUsed],
      desyncCount: s.desyncs.length,
    };
  }

  /**
   * Sinal leve de foco do Windows (REVISAO_01-12_design-minigame-v2.md Novo Achado 2 + P6).
   * Se foco perdido por >60 s, cancela com reason:'focus' (sujeito a P2').
   */
  notifyFocus(sessionId, opts = {}, nowMs = null) {
    const lost = Boolean(opts && opts.lost);
    const t = nowMs !== null ? nowMs : this._now();
    const cached = this._getCachedResult(sessionId, t);
    if (cached) return { ok: false, code: 'SESSION_CLOSED', result: cached };

    const s = this._sessions.get(sessionId);
    if (!s) return { ok: false, code: 'UNKNOWN_SESSION' };

    if (lost) {
      if (s.focusLostAtMs === null) s.focusLostAtMs = t;
      return { ok: true, focusLostAtMs: s.focusLostAtMs };
    }

    if (s.focusLostAtMs !== null) {
      if ((t - s.focusLostAtMs) > LIMITS.FOCUS_TIMEOUT_MS) {
        const result = this._finalizeAbortOrCancel(s, 'focus', 'FOCUS_TIMEOUT', t);
        return { ok: false, code: 'FOCUS_TIMEOUT', result };
      }
      const startMs = s.pendingFocusGap ? Math.min(s.pendingFocusGap.startMs, s.focusLostAtMs) : s.focusLostAtMs;
      s.pendingFocusGap = { startMs, endMs: t };
      s.focusLostAtMs = null;
    }
    return { ok: true, focusLostAtMs: null };
  }

  /**
   * Recebe e re-simula incrementalmente um lote aetheriusArtificer:actions (§5.2–§5.4, §6.1, §12.1).
   */
  pushBatch(sessionId, batch, nowMs = null) {
    const t = nowMs !== null ? nowMs : this._now();
    const cached = this._getCachedResult(sessionId, t);
    if (cached) return { ok: false, code: 'SESSION_CLOSED', result: cached };

    const s = this._sessions.get(sessionId);
    if (!s) return { ok: false, code: 'UNKNOWN_SESSION' };

    // 1. Verificar timeout de foco (P6) e lease (§5.5.5)
    if (s.focusLostAtMs !== null && (t - s.focusLostAtMs) > LIMITS.FOCUS_TIMEOUT_MS) {
      const result = this._finalizeAbortOrCancel(s, 'focus', 'FOCUS_TIMEOUT', t);
      return { ok: false, code: 'ABORTED', reason: 'focus', result };
    }
    if (t > s.leaseUntilMs) {
      const result = this._finalizeAbortOrCancel(s, 'lease', 'LEASE_EXPIRED', t);
      return { ok: false, code: 'ABORTED', reason: 'lease', result };
    }

    // 2. Validacao estrutural de entrada malformada (antes de mexer no WASM)
    if (!batch || typeof batch !== 'object' || Array.isArray(batch)) {
      const result = this._finalizeAbortOrCancel(s, 'implausible', 'MALFORMED_BATCH', t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: 'MALFORMED_BATCH', result };
    }

    // Checar limite de 8 KiB (§5.3)
    let rawBytes = 0;
    try {
      rawBytes = Buffer.byteLength(JSON.stringify(batch), 'utf8');
    } catch {
      const result = this._finalizeAbortOrCancel(s, 'implausible', 'UNSERIALIZABLE_BATCH', t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: 'UNSERIALIZABLE_BATCH', result };
    }
    if (rawBytes > LIMITS.MAX_BATCH_BYTES) {
      const result = this._finalizeAbortOrCancel(s, 'implausible', 'BATCH_TOO_LARGE', t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: 'BATCH_TOO_LARGE', result };
    }

    const { seq, fromTick, toTick, acts, trace, hash } = batch;
    if (!Number.isInteger(seq) || seq < 1) {
      const result = this._finalizeAbortOrCancel(s, 'implausible', 'INVALID_SEQ', t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: 'INVALID_SEQ', result };
    }

    // Idempotencia e deteccao de gap (§5.4)
    if (seq === s.lastSeq && s.lastAck) {
      return Object.assign({}, s.lastAck, { idempotent: true });
    }
    if (seq <= s.lastSeq) {
      return { ok: false, code: 'STALE_SEQ', expect: s.lastSeq + 1 };
    }
    if (seq > s.lastSeq + 1) {
      return { ok: false, code: 'GAP', expect: s.lastSeq + 1 };
    }
    if (s.simFinished) {
      const result = this._finalizeAbortOrCancel(s, 'implausible', 'BATCH_AFTER_FINISH', t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: 'BATCH_AFTER_FINISH', result };
    }

    // Validar ticks e contiguidade (§5.4)
    if (!Number.isInteger(fromTick) || !Number.isInteger(toTick) ||
        fromTick !== s.lastTick || toTick < fromTick || toTick > MAX_TICKS) {
      const result = this._finalizeAbortOrCancel(s, 'implausible', 'INVALID_TICK_RANGE', t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: 'INVALID_TICK_RANGE', result };
    }

    // Validar acts
    if (!Array.isArray(acts) || acts.length > LIMITS.MAX_BATCH_ACTIONS) {
      const result = this._finalizeAbortOrCancel(s, 'implausible', 'INVALID_ACTS', t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: 'INVALID_ACTS', result };
    }
    const incompatible = new Set();
    let prevActTick = fromTick;
    let lastViseTick = s.lastViseTick;
    let rateCount = acts.length;
    let { lastTraceTick, traceCount } = s;
    for (let i = 0; i < acts.length; ++i) {
      const item = acts[i];
      if (!Array.isArray(item) || item.length !== 5) {
        const result = this._finalizeAbortOrCancel(s, 'implausible', 'MALFORMED_ACTION', t);
        return { ok: false, code: 'IMPLAUSIBLE', detail: 'MALFORMED_ACTION', result };
      }
      const [at, op, a, b, c] = item;
      if (!isInt32(at) || !isInt32(op) || !isInt32(a) || !isInt32(b) || !isInt32(c)) {
        const result = this._finalizeAbortOrCancel(s, 'implausible', 'ACTION_NON_INT32', t);
        return { ok: false, code: 'IMPLAUSIBLE', detail: 'ACTION_NON_INT32', result };
      }
      if (op === Op.TRACE) {
        // Trace deve vir pelo canal dedicado `trace`, nunca injetado em `acts`
        const result = this._finalizeAbortOrCancel(s, 'implausible', 'TRACE_IN_ACTS', t);
        return { ok: false, code: 'IMPLAUSIBLE', detail: 'TRACE_IN_ACTS', result };
      }
      const first = firstOp(s.physical.profession);
      const validOp = s.driver
        ? op >= first && op < first + 100 && s.driver.validateAction(op, a, b, c)
        : validAction(s, op, a, b, c);
      // An intent valid for another family is a recoverable click. Never
      // dispatch it to this recipe; it still counts towards every rate limit.
      if (!validOp && !s.driver && [...this._gabaritos].some(([flowId, g]) =>
        validAction({ flowId, physical: g.physical }, op, a, b, c))) {
        incompatible.add(item);
      } else if (!validOp) {
        const result = this._finalizeAbortOrCancel(s, 'implausible', 'INVALID_ACTION', t);
        return { ok: false, code: 'IMPLAUSIBLE', detail: 'INVALID_ACTION', result };
      }
      if (at < fromTick || at > toTick || at < prevActTick) {
        const result = this._finalizeAbortOrCancel(s, 'implausible', 'ACTION_TICK_OUT_OF_RANGE', t);
        return { ok: false, code: 'IMPLAUSIBLE', detail: 'ACTION_TICK_OUT_OF_RANGE', result };
      }
      prevActTick = at;
      if (op === 1261 && s.physical.profession === 3) {
        if (at <= lastTraceTick || ++traceCount > minimum.TraceTicks) {
          const result = this._finalizeAbortOrCancel(s, 'implausible', 'TRACE_RATE_LIMIT', t);
          return { ok: false, code: 'IMPLAUSIBLE', detail: 'TRACE_RATE_LIMIT', result };
        }
        lastTraceTick = at;
        --rateCount;
      }
      if (op === Op.VISE_SAMPLE) {
        if (at <= lastViseTick || Math.abs(a) > 1000 || Math.abs(b) > 1000 || c < 0 || c > 3) {
          const result = this._finalizeAbortOrCancel(s, 'implausible', 'MALFORMED_VISE_SAMPLE', t);
          return { ok: false, code: 'IMPLAUSIBLE', detail: 'MALFORMED_VISE_SAMPLE', result };
        }
        lastViseTick = at;
        --rateCount;
      }
    }

    // Validar trace (se presente) (§2.5, §5.2, §5.3)
    if (trace !== undefined && trace !== null) {
      if (s.driver || !s.flowId.startsWith('E.') || typeof trace !== 'object' || Array.isArray(trace) ||
          !Number.isInteger(trace.fromTick) || !Array.isArray(trace.d) ||
          (trace.d.length % 2) !== 0) {
        const result = this._finalizeAbortOrCancel(s, 'implausible', 'MALFORMED_TRACE', t);
        return { ok: false, code: 'IMPLAUSIBLE', detail: 'MALFORMED_TRACE', result };
      }
      const samples = trace.d.length / 2;
      if (samples > 0) {
        if (trace.fromTick <= lastTraceTick || traceCount + samples > minimum.TraceTicks || trace.fromTick < fromTick || (trace.fromTick + samples - 1) > toTick) {
          const result = this._finalizeAbortOrCancel(s, 'implausible', 'TRACE_TICK_OUT_OF_RANGE', t);
          return { ok: false, code: 'IMPLAUSIBLE', detail: 'TRACE_TICK_OUT_OF_RANGE', result };
        }
        lastTraceTick = trace.fromTick + samples - 1;
        traceCount += samples;
        const batchSec = Math.max(1, ((toTick - fromTick) * TICK_MS) / 1000);
        if (samples > Math.ceil(LIMITS.MAX_TRACE_SAMPLES_PER_SEC * batchSec)) {
          const result = this._finalizeAbortOrCancel(s, 'implausible', 'TRACE_RATE_LIMIT', t);
          return { ok: false, code: 'IMPLAUSIBLE', detail: 'TRACE_RATE_LIMIT', result };
        }
        for (let k = 0; k < trace.d.length; ++k) {
          if (!isInt16(trace.d[k]) || Math.abs(trace.d[k]) > minimum.TraceDelta) {
            const result = this._finalizeAbortOrCancel(s, 'implausible', 'TRACE_DELTA_NON_INT16', t);
            return { ok: false, code: 'IMPLAUSIBLE', detail: 'TRACE_DELTA_NON_INT16', result };
          }
        }
      }
    }

    // 3. Limites de sessao e taxa (§5.3, §6.1.3)
    const serverElapsed = t - s.openedAtMs;
    if (serverElapsed < 0 || serverElapsed > LIMITS.MAX_SESSION_MS) {
      const result = this._finalizeAbortOrCancel(s, 'implausible', 'SESSION_TIME_LIMIT', t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: 'SESSION_TIME_LIMIT', result };
    }
    if (s.totalActions + acts.length > LIMITS.MAX_SESSION_ACTIONS) {
      const result = this._finalizeAbortOrCancel(s, 'implausible', 'SESSION_ACTION_LIMIT', t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: 'SESSION_ACTION_LIMIT', result };
    }

    // Taxa de lotes: <= 3 lotes/s (§5.3)
    s.batchTimestamps = s.batchTimestamps.filter(ts => (t - ts) < 1000);
    if (s.batchTimestamps.length >= LIMITS.MAX_BATCHES_PER_SEC) {
      const result = this._finalizeAbortOrCancel(s, 'implausible', 'BATCH_RATE_LIMIT', t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: 'BATCH_RATE_LIMIT', result };
    }

    // Taxa sustentada de acoes: <= 15 acoes/s na janela de 5 s (§6.1.3; trace nao conta)
    s.actionWindow = s.actionWindow.filter(entry => (t - entry.atMs) < LIMITS.SUSTAINED_WINDOW_MS);
    const windowActions = s.actionWindow.reduce((sum, entry) => sum + entry.count, 0) + rateCount;
    const maxWindowActions = LIMITS.MAX_SUSTAINED_ACTIONS_PER_SEC * (LIMITS.SUSTAINED_WINDOW_MS / 1000);
    if (windowActions > maxWindowActions) {
      const result = this._finalizeAbortOrCancel(s, 'implausible', 'SUSTAINED_ACTION_RATE', t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: 'SUSTAINED_ACTION_RATE', result };
    }

    // 4. Janela bilateral de relogio + emenda de Alt+Tab + anti-retencao de lotes (§6.1.1 + §12.1)
    const gapMs = t - s.lastBatchAtMs;
    const isRecoveryBatch = gapMs > LIMITS.ALT_TAB_GAP_MS;
    const clockCheck = this._checkClockWindow(s, toTick, serverElapsed, isRecoveryBatch);
    if (!clockCheck.ok) {
      const result = this._finalizeAbortOrCancel(s, 'implausible', clockCheck.detail, t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: clockCheck.detail, result };
    }

    const hasActs = acts.length > 0;
    const hasTrace = Boolean(trace && Array.isArray(trace.d) && trace.d.length > 0);
    const hasInput = hasActs || hasTrace;
    const firstActionTick = hasInput
      ? Math.min(hasActs ? acts[0][0] : Infinity, hasTrace ? trace.fromTick : Infinity)
      : null;

    const timingCheck = this._checkBatchActionTiming(
      s,
      toTick,
      serverElapsed,
      isRecoveryBatch,
      hasInput,
      firstActionTick,
    );
    if (!timingCheck.ok) {
      const result = this._finalizeAbortOrCancel(s, 'implausible', timingCheck.detail, t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: timingCheck.detail, result };
    }

    if (isRecoveryBatch) {
      s.recoveryBatches += 1;
    }
    // Recebimento de lote valido comprova foco ativo (§5.5 item 5)
    s.focusLostAtMs = null;
    s.pendingFocusGap = null;

    // 5. Replay incremental no sim.wasm
    const merged = mergeActionsAndTrace(acts.filter(item => !incompatible.has(item)), trace);
    const newEvents = [];
    let overflow = false;
    for (let i = 0; i < merged.length; ++i) {
      const [at, op, a, b, c] = merged[i].tuple;
      const pending = this._pool.apply(sessionId, at, op, a, b, c);
      if (pending >= 128) {
        const drained = this._pool.takeEvents(sessionId, newEvents);
        if (drained.overflow) overflow = true;
      }
    }
    this._pool.runTo(sessionId, toTick);
    const tail = this._pool.takeEvents(sessionId, newEvents);
    if (tail.overflow) overflow = true;

    // 6. Atualizar compromisso, uso de recursos e verificar eventos de implausibilidade fisica
    this._ingestEvents(s, newEvents);
    this._syncCommitment(s, newEvents);

    if (overflow) {
      const result = this._finalizeAbortOrCancel(s, 'implausible', 'EVENT_OVERFLOW', t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: 'EVENT_OVERFLOW', result };
    }

    const badEvent = this._findImplausibleEvent(newEvents);
    if (badEvent) {
      const result = this._finalizeAbortOrCancel(s, 'implausible', badEvent.detail, t);
      return { ok: false, code: 'IMPLAUSIBLE', detail: badEvent.detail, result };
    }

    // 7. Atualizar contadores e lease
    s.batchTimestamps.push(t);
    if (rateCount > 0) s.actionWindow.push({ atMs: t, count: rateCount });
    s.lastTraceTick = lastTraceTick;
    s.traceCount = traceCount;
    s.lastViseTick = lastViseTick;
    s.totalActions += acts.length;
    s.lastSeq = seq;
    s.lastTick = toTick;
    s.lastBatchAtMs = t;
    s.leaseUntilMs = t + LIMITS.LEASE_MS;

    // 8. Diagnostico de hash (§6.1.6: NUNCA pune, apenas registra)
    const serverHash = this._pool.hashHex(sessionId);
    if (typeof hash === 'string' && hash.length > 0 && hash.toLowerCase() !== serverHash) {
      const entry = { sessionId, seq, toTick, clientHash: hash, serverHash, simVersion: SIM_VERSION };
      s.desyncs.push(entry);
      if (typeof this._onDesync === 'function') {
        try { this._onDesync(entry); } catch { /* diagnostico nao interrompe fluxo */ }
      }
    }

    const ack = {
      ok: true,
      sessionId,
      seq,
      leaseUntil: s.leaseUntilMs,
      committed: s.committed,
      ...(incompatible.size ? { refused: incompatible.size } : {}),
      serverHash,
    };
    s.lastAck = ack;
    return ack;
  }

  /**
   * Conclui a sessao (aetheriusArtificer:finish): aplica janela bilateral, pre-filtro minRealMs,
   * finaliza replay, avalia gabarito, rola 20% do perfeito (P14) e resolve Animarium (P5/P13).
   */
  finishSession(sessionId, { finalTick, nowMs = null } = {}) {
    const t = nowMs !== null ? nowMs : this._now();
    const cached = this._getCachedResult(sessionId, t);
    if (cached) return cached;

    const s = this._sessions.get(sessionId);
    if (!s) {
      return { status: 'cancelled', consume: false, abortReason: 'unknown_session', metrics: null };
    }

    if (s.focusLostAtMs !== null && (t - s.focusLostAtMs) > LIMITS.FOCUS_TIMEOUT_MS) {
      return this._finalizeAbortOrCancel(s, 'focus', 'FOCUS_TIMEOUT', t);
    }
    if (t > s.leaseUntilMs) {
      return this._finalizeAbortOrCancel(s, 'lease', 'LEASE_EXPIRED', t);
    }

    if (!Number.isInteger(finalTick) || finalTick < s.lastTick || finalTick > MAX_TICKS) {
      return this._finalizeAbortOrCancel(s, 'implausible', 'INVALID_FINAL_TICK', t);
    }

    const serverElapsed = t - s.openedAtMs;
    if (serverElapsed < 0 || serverElapsed > LIMITS.MAX_SESSION_MS) {
      return this._finalizeAbortOrCancel(s, 'implausible', 'SESSION_TIME_LIMIT', t);
    }

    // Janela bilateral no finish (§6.1.1 + emenda §12.1)
    const isRecovery = (t - s.lastBatchAtMs) > LIMITS.ALT_TAB_GAP_MS;
    const clockCheck = this._checkClockWindow(s, finalTick, serverElapsed, isRecovery);
    if (!clockCheck.ok) {
      return this._finalizeAbortOrCancel(s, 'implausible', clockCheck.detail, t);
    }

    // O relógio e o replay avançam normalmente. Um Finish recusado consome
    // apenas a sequência. Não aplica OP_FINISH nem inicia liquidação.
    const newEvents = [];
    this._pool.runTo(sessionId, finalTick);
    const tail = this._pool.takeEvents(sessionId, newEvents);
    const preMetrics = this._pool.finalMetrics(sessionId);
    const pending = s.driver?.pending?.(s.gabarito, this._pool.professionState(sessionId), s.events, finalTick);
    const sewing = s.flowId.startsWith('E.') && !evaluateRules(s.gabarito, s.events, preMetrics).passed;
    const remainingMs = Math.ceil(Math.max(0, s.minRealMs - serverElapsed, (pending?.ticks || 0) * TICK_MS));
    if (!tail.overflow && !preMetrics.finished && (remainingMs || pending || sewing)) {
      this._ingestEvents(s, newEvents);
      this._syncCommitment(s, newEvents);
      s.lastTick = finalTick;
      ++s.lastSeq;
      s.lastAck = null;
      s.lastBatchAtMs = t;
      s.leaseUntilMs = t + LIMITS.LEASE_MS;
      const message = pending?.message || (sewing ? 'Conclua o corte, a costura e a montagem da peça.' :
        'Aguarde o tempo mínimo antes de finalizar.');
      return { status: 'refused', consume: false, code: 'FINISH_REFUSED', message, remainingMs, finalTick };
    }
    if (!preMetrics.finished) {
      this._pool.apply(sessionId, finalTick, Op.FINISH, 0, 0, 0);
      const finDrain = this._pool.takeEvents(sessionId, newEvents);
      if (finDrain.overflow) tail.overflow = true;
    }

    this._ingestEvents(s, newEvents);
    this._syncCommitment(s, newEvents);

    if (tail.overflow) {
      return this._finalizeAbortOrCancel(s, 'implausible', 'EVENT_OVERFLOW', t);
    }
    const badEvent = this._findImplausibleEvent(newEvents);
    if (badEvent) {
      return this._finalizeAbortOrCancel(s, 'implausible', badEvent.detail, t);
    }

    // Impede farming gratuito de dicas enviando `finish` sem ter tocado nenhum material
    if (!s.committed) {
      return this._finalizeAbortOrCancel(s, 'implausible', 'FINISH_WITHOUT_COMMIT', t);
    }

    const simMetrics = this._pool.finalMetrics(sessionId);
    const serverHash = this._pool.hashHex(sessionId);
    const evalRes = s.driver ? s.driver.evaluate(s.gabarito, this._pool.professionState(sessionId), s.events) : evaluateRules(s.gabarito, s.events, simMetrics, {
      rank: s.rank,
      saltsUsed: s.saltsUsed,
    });

    const metrics = this._buildMetrics(s, simMetrics, serverHash, serverElapsed, evalRes);
    const costs = this._buildCosts(s);

    let result;
    if (!evalRes.passed) {
      const hintKey = evalRes.earliestFailure ? evalRes.earliestFailure.hint : 'generica';
      const picked = pickHint(this._hints, hintKey, (len) => this._randomInt(0, len));
      result = {
        status: 'fail',
        consume: true,
        preserved: false,
        rankBenefitsAllowed: false,
        xpEligible: false, // P9: falha nao da XP
        hint: picked.text,
        costs,
        metrics,
        debug: {
          hintKey: picked.key,
          failedRules: evalRes.failedRules,
        },
        clientResult: {
          sessionId,
          outcome: 'fail',
          hint: picked.text,
        },
      };
      if (evalRes.animarium) result.animarium = evalRes.animarium;
    } else if (evalRes.perfect) {
      // BANCADA §5.4 + P14: perfeito = 20% de chance sem consumo, NAO soma com beneficios de rank
      const roll = this._randomInt(0, 100);
      const preserved = s.flowId !== 'cook.water' && roll < LIMITS.PERFECT_PRESERVE_CHANCE_PCT;
      result = {
        status: 'perfect',
        consume: !preserved,
        preserved,
        rankBenefitsAllowed: s.flowId !== 'cook.water' && !preserved, // P14: nao soma com beneficios de rank
        xpEligible: s.flowId !== 'cook.water',
        marks: 3,
        costs,
        metrics,
        debug: {
          perfectRoll: roll,
        },
        clientResult: {
          sessionId,
          outcome: 'success',
          marks: 3,
          preserved,
        },
      };
      if (evalRes.animarium) {
        result.animarium = evalRes.animarium;
        result.clientResult.animariumSize = evalRes.animarium.grantedSize;
      }
    } else {
      result = {
        status: 'success',
        consume: true,
        preserved: false,
        rankBenefitsAllowed: s.flowId !== 'cook.water',
        xpEligible: s.flowId !== 'cook.water',
        marks: evalRes.marks,
        costs,
        metrics,
        debug: {
          failedPerfectRules: evalRes.failedPerfectRules,
        },
        clientResult: {
          sessionId,
          outcome: 'success',
          marks: evalRes.marks,
          preserved: false,
        },
      };
      if (evalRes.animarium) {
        result.animarium = evalRes.animarium;
        result.clientResult.animariumSize = evalRes.animarium.grantedSize;
      }
    }

    this._closeAndCache(s, result, t);
    return result;
  }

  /**
   * Cancelamento iniciado pelo cliente (ESC, foco, crash) — aplica regra P2' (§5.5, §13).
   */
  cancelSession(sessionId, { reason = 'esc', nowMs = null } = {}) {
    const t = nowMs !== null ? nowMs : this._now();
    const cached = this._getCachedResult(sessionId, t);
    if (cached) return cached;

    const s = this._sessions.get(sessionId);
    if (!s) {
      return { status: 'cancelled', consume: false, abortReason: 'unknown_session', metrics: null };
    }
    const safeReason = CANCEL_REASONS.has(reason) ? reason : 'esc';
    return this._finalizeAbortOrCancel(s, safeReason, null, t);
  }

  /**
   * Aborto iniciado pelo servidor (damage, distance, death, lease, implausible, server) — aplica P2'.
   */
  abortSession(sessionId, { reason = 'server', detail = null, nowMs = null } = {}) {
    const t = nowMs !== null ? nowMs : this._now();
    const cached = this._getCachedResult(sessionId, t);
    if (cached) return cached;

    const s = this._sessions.get(sessionId);
    if (!s) {
      return { status: 'cancelled', consume: false, abortReason: 'unknown_session', metrics: null };
    }
    const safeReason = ABORT_REASONS.has(reason) ? reason : 'server';
    return this._finalizeAbortOrCancel(s, safeReason, detail, t);
  }

  /**
   * Limpa sessoes com lease/foco vencido e resultados expirados do cache de idempotencia.
   * Retorna lista de { sessionId, result } das sessoes expiradas (para a Fase 4 cobrar/notificar).
   */
  pruneExpired(nowMs = null) {
    const t = nowMs !== null ? nowMs : this._now();
    const expired = [];
    for (const [sessionId, s] of Array.from(this._sessions.entries())) {
      if (s.focusLostAtMs !== null && (t - s.focusLostAtMs) > LIMITS.FOCUS_TIMEOUT_MS) {
        expired.push({ sessionId, result: this._finalizeAbortOrCancel(s, 'focus', 'FOCUS_TIMEOUT', t) });
      } else if (t > s.leaseUntilMs) {
        expired.push({ sessionId, result: this._finalizeAbortOrCancel(s, 'lease', 'LEASE_EXPIRED', t) });
      }
    }
    for (const [sessionId, entry] of Array.from(this._resultCache.entries())) {
      if (t > entry.expiresAtMs) this._resultCache.delete(sessionId);
    }
    return expired;
  }

  // ---- Internos ------------------------------------------------------------

  _checkClockWindow(session, toTick, serverElapsed, isRecoveryBatch) {
    const simMs = toTick * TICK_MS;
    const lagMs = serverElapsed - simMs;
    const leadMs = simMs - serverElapsed;
    if (lagMs > session.maxLagMs) session.maxLagMs = lagMs;
    if (leadMs > session.maxLeadMs) session.maxLeadMs = leadMs;

    // Teto (anti speed-hack): vale sempre (§6.1.1 + §12.1)
    if (simMs > serverElapsed + LIMITS.MAX_LEAD_MS) {
      return { ok: false, detail: 'CLOCK_LEAD' };
    }
    // Piso (anti camera-lenta): vale no fim do lote, inclusive em lote de recuperacao Alt+Tab (§12.1 d)
    if (simMs < serverElapsed - LIMITS.MAX_LAG_MS) {
      return { ok: false, detail: isRecoveryBatch ? 'CLOCK_LAG_RECOVERY' : 'CLOCK_LAG' };
    }
    return { ok: true };
  }

  _checkBatchActionTiming(session, toTick, serverElapsed, isRecoveryBatch, hasInput, firstActionTick) {
    if (!hasInput) return { ok: true };

    // Em lotes de recuperacao (>10 s sem lotes), exigir lote vazio (§12.1 a: fora de foco so ha ticks vazios)
    if (isRecoveryBatch) {
      return { ok: false, detail: 'RECOVERY_BATCH_ACTIONS' };
    }

    // Enquanto foco perdido estiver ativo sem retorno previo, lote de retorno nao pode conter acoes/trace
    if (session.focusLostAtMs !== null) {
      return { ok: false, detail: 'FOCUS_LOSS_ACTIONS' };
    }

    // Apos retorno de foco curto (<=10 s), rejeitar acoes carimbadas durante o periodo fora de foco
    // ou alem do ultimo ~1 s pos-retorno antes de toTick
    if (session.pendingFocusGap !== null) {
      const returnElapsedMs = session.pendingFocusGap.endMs - session.openedAtMs;
      const firstActionMs = firstActionTick * TICK_MS;
      if (firstActionMs < returnElapsedMs || (toTick - firstActionTick) * TICK_MS > 1000) {
        return { ok: false, detail: 'FOCUS_LOSS_ACTIONS' };
      }
    }

    // Em lotes normais, impedir retencao de 5-9.9 s: 1o tick com acao/trace nao pode atrasar > MAX_LAG_MS + 1500
    const actionLagMs = serverElapsed - (firstActionTick * TICK_MS);
    if (actionLagMs > LIMITS.MAX_LAG_MS + LIMITS.ACTION_LAG_MARGIN_MS) {
      return { ok: false, detail: 'ACTION_CLOCK_LAG' };
    }

    return { ok: true };
  }

  _ingestEvents(session, newEvents) {
    for (let i = 0; i < newEvents.length; ++i) {
      const e = newEvents[i];
      session.events.push(e);
      if (e.type === EventType.CHARCOAL_ADD) {
        session.charcoalUsed += 1;
      } else if (e.type === EventType.SALT_INSERT && e.a >= 0 && e.a <= 2) {
        session.saltsUsed[e.a] += 1;
      } else if (e.type === EventType.FINISH) {
        session.simFinished = true;
      }
    }
  }

  _syncCommitment(session, newEvents) {
    if (session.committed) return;
    const cTick = this._pool.committedTick(session.sessionId);
    if (cTick >= 0) {
      session.committed = true;
      session.committedTick = cTick;
      return;
    }
    // Cobertura defensiva (REVISAO_01-12_fase1-sim.md §5.3 + REVISAO_01-12_fase3-avaliador.md Achado 4):
    // OP_GEM_PLACE, OP_GRAB(OBJ_TORCH), OP_APPLY_POWDER e OP_ASSEMBLE
    for (let i = 0; i < newEvents.length; ++i) {
      const e = newEvents[i];
      if (
        e.type === EventType.GEM_PLACE ||
        e.type === EventType.POWDER ||
        e.type === EventType.ASSEMBLE ||
        (e.type === EventType.GRAB && e.a === Obj.TORCH)
      ) {
        session.committed = true;
        session.committedTick = e.tick;
        return;
      }
    }
  }

  _findImplausibleEvent(newEvents) {
    for (let i = 0; i < newEvents.length; ++i) {
      const e = newEvents[i];
      if (e.type === EventType.TRACE_JUMP) {
        return { detail: `TRACE_JUMP(dx=${e.a},dy=${e.b})` };
      }
      if (e.type === EventType.INVALID) {
        return { detail: `INVALID_ACTION(op=${e.a},reason=${e.b})` };
      }
      if (e.type === EventType.RATE) {
        return { detail: `PHYSICAL_RATE_LIMIT(op=${e.a})` };
      }
    }
    return null;
  }

  _buildCosts(session) {
    const costs = { charcoal: session.charcoalUsed };
    if (session.gabarito.animarium) {
      costs.salts = [...session.saltsUsed];
    }
    if (session.gabarito.economics && session.gabarito.economics.freeHandle) {
      costs.freeHandle = true; // P15: cabo de picareta/forcado sai de graca
    }
    return costs;
  }

  _buildMetrics(session, simMetrics, serverHash, realElapsedMs, evalRes = null) {
    return {
      flow: session.flowId,
      simVersion: SIM_VERSION,
      finalTick: simMetrics ? simMetrics.tick : session.lastTick,
      realElapsedMs,
      committed: session.committed,
      committedTick: session.committedTick,
      serverHash,
      desyncCount: session.desyncs.length,
      maxLagMs: session.maxLagMs,
      maxLeadMs: session.maxLeadMs,
      recoveryBatches: session.recoveryBatches,
      sim: simMetrics,
      eventsCount: session.events.length,
      perfectPassed: evalRes ? evalRes.perfectPassed : 0,
      perfectTotal: evalRes ? evalRes.perfectTotal : 0,
    };
  }

  _finalizeAbortOrCancel(session, reason, detail, nowMs) {
    const simMetrics = this._pool.finalMetrics(session.sessionId);
    const serverHash = this._pool.hashHex(session.sessionId);
    const serverElapsed = Math.max(0, nowMs - session.openedAtMs);
    const metrics = this._buildMetrics(session, simMetrics, serverHash, serverElapsed, null);
    const costs = this._buildCosts(session);

    // Regra P2' (§5.5 + §13):
    // - Antes do compromisso (ou falha interna do servidor): cancelled, nada consumido.
    // - Depois do compromisso: QUALQUER cancelamento/aborto do jogador/mundo/anti-cheat e fail e consome.
    const shouldConsumeAsFail = session.committed && reason !== 'server';

    let result;
    if (!shouldConsumeAsFail) {
      result = {
        status: 'cancelled',
        consume: false,
        preserved: false,
        rankBenefitsAllowed: false,
        xpEligible: false,
        abortReason: reason,
        costs: { charcoal: 0 },
        metrics,
        debug: detail ? { abortDetail: detail } : undefined,
        clientResult: {
          sessionId: session.sessionId,
          outcome: 'cancelled',
        },
      };
    } else {
      // P7 + §5.5.4: se ja houve erro real na sessao, entrega a dica dele; senao, 'generica'
      const early = findEarlyViolation(session.gabarito, session.events);
      const hintKey = early?.hint || 'generica';
      const picked = pickHint(this._hints, hintKey, (len) => this._randomInt(0, len));
      result = {
        status: 'fail',
        consume: true,
        preserved: false,
        rankBenefitsAllowed: false,
        xpEligible: false, // P9
        abortReason: reason,
        hint: picked.text,
        costs,
        metrics,
        debug: {
          hintKey: picked.key,
          earlyViolation: early,
          abortDetail: detail,
        },
        clientResult: {
          sessionId: session.sessionId,
          outcome: 'fail',
          hint: picked.text,
        },
      };
      if (session.gabarito.animarium) {
        result.animarium = computeAnimariumInfo(session.saltsUsed, session.rank);
      }
    }

    this._closeAndCache(session, result, nowMs);
    return result;
  }

  _closeAndCache(session, result, nowMs) {
    session.closed = true;
    this._pool.close(session.sessionId);
    this._sessions.delete(session.sessionId);
    this._resultCache.set(session.sessionId, {
      result,
      expiresAtMs: nowMs + LIMITS.RESULT_CACHE_MS,
    });
  }

  _getCachedResult(sessionId, nowMs) {
    const entry = this._resultCache.get(sessionId);
    if (!entry) return null;
    if (nowMs > entry.expiresAtMs) {
      this._resultCache.delete(sessionId);
      return null;
    }
    return entry.result;
  }
}

function createEvaluatorSync({
  wasmPath = DEFAULT_WASM_PATH,
  gabaritosDir = DEFAULT_GABARITOS_DIR,
  hintsPath = DEFAULT_HINTS_PATH,
  now = () => Date.now(),
  randomInt = defaultRandomInt,
  onDesync = null,
} = {}) {
  const hints = loadHints(hintsPath);
  const gabaritos = loadGabaritos(gabaritosDir, hints);
  const pool = WasmPool.loadSync(wasmPath);
  return new ArtificerEvaluator({ pool, gabaritos, hints, now, randomInt, onDesync });
}

async function createEvaluator({
  wasmPath = DEFAULT_WASM_PATH,
  gabaritosDir = DEFAULT_GABARITOS_DIR,
  hintsPath = DEFAULT_HINTS_PATH,
  now = () => Date.now(),
  randomInt = defaultRandomInt,
  onDesync = null,
} = {}) {
  const hints = loadHints(hintsPath);
  const gabaritos = loadGabaritos(gabaritosDir, hints);
  const pool = await WasmPool.load(wasmPath);
  return new ArtificerEvaluator({ pool, gabaritos, hints, now, randomInt, onDesync });
}

module.exports = {
  ArtificerEvaluator,
  createEvaluator,
  createEvaluatorSync,
};
