'use strict';
const { randomUUID } = require('node:crypto');
const { createEvaluator, constants: { LIMITS, SIM_VERSION, MAX_TICKS } } = require('../avaliador-v3/index.cjs');
const { CHARCOAL_KEY, SALT_KEYS, animariumTierRecipes, findAnimariumTierRecipe } = require('./recipe-mapper.cjs');

const { mapRecipe, enablesRecipe } = require('./profession-registry.cjs');

const PREFIX = 'aetheriusArtificer:';
const LOCK = 'aetheriusProfessionInventoryLocked';
const ALLOWED = new Set(['select', 'actions', 'finish', 'cancel', 'focus']);
const CANCEL = new Set(['esc', 'focus', 'crash']);
function modelRef(key, name, count) {
  const match = typeof key === 'string' && /^([^|]+)\|([\da-f]{1,6})$/i.exec(key);
  if (!match) return { name, count };
  return { plugin: match[1], localFormId: Number.parseInt(match[2], 16), name, count };
}

const id = (value, limit) => typeof value === 'string' && value.length <= limit && /^[^\r\n\0]+$/.test(value);

async function createArtificerBench({ mp, benchPort: port, pendingFailures, deathHooks, evaluator,
  now = Date.now, log = console, intervalMs = 1000 }) {
  evaluator ??= await createEvaluator({ now });
  await pendingFailures.ready();
  if (port.recipes instanceof Map && typeof log.info === 'function') {
    const tiers = animariumTierRecipes();
    const ready = tiers.filter(t => {
      const row = port.recipes.get(t.recipeId);
      return row?.output?.key === t.output.key && enablesRecipe(row, 'artificer');
    });
    log.info('[profissoes-v3] Animarium ' + ready.length + '/' + tiers.length);
  }
  const actors = new Map(), characters = new Map(), results = new Map();
  const connections = new Map(), accounts = new Map();
  const recovery = new Map(), packetRates = new Map(), tasks = new Set();
  let stopped = false;

  function track(task) {
    tasks.add(task);
    void task.then(() => tasks.delete(task), () => tasks.delete(task));
    return task;
  }

  function send(c, type, data) {
    try {
      if (port.current(c)) mp.sendCustomPacket(c.userId, JSON.stringify({
        ...data, customPacketType: PREFIX + type, v: 2,
      }));
    } catch { /* disconnected during delivery */ }
  }

  function forget(s) {
    if (actors.get(s.context.actorId) === s) actors.delete(s.context.actorId);
    if (characters.get(s.context.characterId) === s) characters.delete(s.context.characterId);
    if (connections.get(s.context.userId) === s) connections.delete(s.context.userId);
    if (accounts.get(s.context.accountId) === s) accounts.delete(s.context.accountId);
  }

  function release(s) {
    forget(s);
    if (s.locked) port.unlock(s.context, s.sessionId);
  }

  function publish(c, result) {
    results.set(result.sessionId, { characterId: c.characterId, result, until: now() + LIMITS.RESULT_CACHE_MS });
    send(c, 'result', result);
  }

  async function debitPendingFailure(c, entry) {
    const charge = () => port.chargeFailure(c, { ...entry, lockOwner: entry.sessionId, reason: 'artificer-fail' });
    try {
      await charge();
    } catch (error) {
      // Only a terminal cancellation proves the prior journal operation cannot debit.
      if (error.code !== 'ARTIFICER_DEBIT_CANCELLED') throw error;
      const nextId = randomUUID();
      if (!await pendingFailures.rotateOperationId(entry.sessionId, entry.operationId, nextId)) {
        throw Object.assign(new Error('Debit intent changed'), { code: 'RESULT_UNKNOWN' });
      }
      entry.operationId = nextId;
      await charge();
    }
    await pendingFailures.markSettled(entry.sessionId, { operationId: entry.operationId });
  }

  function complete(s, result, reason, offline = false) {
    if (s.completion) return s.completion;
    if (reason && !offline) send(s.context, 'abort', { sessionId: s.sessionId, reason: reason === 'focus' ? 'lease' : reason });
    // Mark the session as settling before starting any asynchronous side effect.
    s.completion = track(Promise.resolve().then(async () => {
      const c = s.context;
      const client = result.clientResult;
      if (result.status === 'cancelled') {
        release(s);
        if (!offline) publish(c, client);
        return;
      }
      const extraCosts = result.costs.charcoal ? [{ key: CHARCOAL_KEY, count: result.costs.charcoal }] : [];
      const costsOverride = s.mapping.isAnimarium
        // The virtual recipe reserves a bottle and one set of salts. After
        // commitment even an early cancellation loses those base materials.
        ? [...SALT_KEYS.map((key, i) => ({ key, count: Math.max(1, result.costs.salts[i]) })),
          { key: s.bottle.key, count: 1 }]
        : null;
      async function settleFailure(clientResult, disconnected) {
        const entry = {
          sessionId: s.sessionId, characterId: c.characterId, actorId: c.actorId,
          recipeId: s.recipeId, definitionId: s.recipe.definitionId, operationId: randomUUID(),
          costs: [...(costsOverride || s.costs), ...extraCosts], hint: clientResult.hint,
          abortReason: disconnected ? 'disconnect' : result.abortReason, animarium: result.animarium,
          clientResult,
        };
        s.failure = entry;
        await pendingFailures.save(entry);
        if (disconnected || !port.current(c)) {
          // The debt belongs to the character, independent of the departed actor slot.
          forget(s);
          return;
        }
        await debitPendingFailure(c, entry);
        release(s);
        publish(c, clientResult);
      }
      if (result.status === 'fail') return settleFailure(client, offline);
      {
        const recipe = s.mapping.isAnimarium
          ? findAnimariumTierRecipe(result.animarium.grantedSize, port.recipes)
          : s.recipe;
        if (!recipe) throw Object.assign(new Error('Recipe unavailable'), { code: 'RECIPE_UNAVAILABLE' });
        s.craftOperationId = s.sessionId;
        s.craftResult = client;
        const outcome = await port.runCraft({
          context: c, stationBinding: s.station, recipe, definitionId: recipe.definitionId,
          operationId: s.sessionId, lockOwner: s.sessionId, perfect: result.status === 'perfect',
          preserved: result.preserved, rankBenefitsAllowed: result.rankBenefitsAllowed,
          costsOverride: costsOverride || s.costs, extraCosts,
        });
        if (!outcome.ok) {
          if (outcome.code === 'RESULT_UNKNOWN') throw Object.assign(new Error('Unknown outcome'), { code: outcome.code });
          s.craftOperationId = null;
          if (s.departed || !port.current(c)) {
            return settleFailure({
              sessionId: s.sessionId, outcome: 'fail',
              hint: 'O ofício guardou o segredo desta vez.',
            }, true);
          }
          release(s);
          send(c, 'abort', { sessionId: s.sessionId, reason: 'server' });
          return;
        }
        s.craftOperationId = null;
      }
      release(s);
      publish(c, client);
    }).catch(error => {
      // Any failure debit can be retried from its durable intent using the same operation ID.
      // Keep the session lock if settlement could have changed inventory.
      if (!s.failure && !s.craftOperationId) release(s);
      log.error('[artificer] Liquidação pendente ou indisponível.', error.code || error.name);
      send(s.context, 'abort', { sessionId: s.sessionId, reason: 'server' });
    }));
    return s.completion;
  }

  function abort(s, reason, offline = false) {
    if (!s.opened || s.completion) return s.completion;
    const result = evaluator.abortSession(s.sessionId, { reason, nowMs: now() });
    return complete(s, result, reason, offline);
  }

  function signal(s, checkHealth) {
    const c = s.context;
    if (!port.current(c)) return abort(s, 'lease', true);
    if (mp.get(c.actorId, 'isDead')) return abort(s, 'death');
    if (!port.inRange(s.station)) return abort(s, 'distance');
    if (checkHealth && port.health(c.actorId) < s.health) return abort(s, 'damage');
  }

  async function select(c, packet) {
    const reject = message => {
      if (!port.current(c)) return;
      if (message) port.notice(c.actorId, message);
      send(c, 'abort', { sessionId: '', reqId: packet.reqId, reason: 'server' });
    };
    if (!id(packet.reqId, 64) || !id(packet.recipeId, 160)) return;
    if (packet.simVersion !== SIM_VERSION) return reject('Atualize o cliente.');
    if (actors.has(c.actorId) || characters.has(c.characterId) || recovery.has(c.characterId) ||
        connections.has(c.userId) || accounts.has(c.accountId)) return reject();
    const s = { context: c, sessionId: randomUUID(), recipeId: packet.recipeId, gapThroughSeq: 0 };
    actors.set(c.actorId, s);
    characters.set(c.characterId, s);
    connections.set(c.userId, s);
    if (c.accountId != null) accounts.set(c.accountId, s);
    try {
      if (await pendingFailures.hasPending(c.characterId)) return reject('O inventário está em recuperação.');
      const selection = await port.prepare(c, s.recipeId);
      Object.assign(s, selection);
      s.mapping = mapRecipe(s.recipe);
      if (!s.mapping) return reject('Receita indisponível na bancada.');
      if (s.mapping.requiredGuild && !await port.isWinterholdMember(c)) return reject('Esta receita exige filiação ao Colégio de Winterhold.');
      if (stopped || s.departed || !port.current(c)) return;
      Object.assign(s, port.acquire(c, selection, s.sessionId, s.mapping));
      s.locked = true;
      s.health = port.health(c.actorId);
      if (!Number.isFinite(s.health) || s.health <= 0 || mp.get(c.actorId, 'isDead')) return reject();
      const displayInputs = s.mapping.profession && s.recipe.alternatives?.length && s.costs
        ? s.costs.map(cost => {
          const item = s.recipe.inputs.find(i => i.key === cost.key) ||
            s.recipe.alternatives.flatMap(group => group.allowed).find(i => i.key === cost.key);
          return { ...item, ...cost };
        })
        : s.recipe.inputs;
      const physicalOverride = s.mapping.profession === 1 && s.recipe.alternatives?.length
        ? { ...s.mapping.physicalOverride, recipeWords: [s.mapping.physicalOverride.recipeWords[0], displayInputs.length] }
        : s.mapping.physicalOverride;
      const opened = evaluator.openSession({
        sessionId: s.sessionId, recipeId: s.recipeId, flowId: s.mapping.flowId, rank: selection.rank,
        simVersion: SIM_VERSION, charcoalAvailable: s.mapping.usesCharcoal ? s.charcoal : 0,
        profession: s.mapping.profession || 0, physicalOverride,
        saltsAvailable: s.salts, bottleFull: s.bottle?.full, nowMs: now(),
      });
      if (!opened.ok) return reject();
      s.opened = true;
      const recipeOutput = s.recipe.output;
      const outputName = s.recipe.displayName || recipeOutput.editorId || 'Produto';
      const output = modelRef(recipeOutput.key, outputName, recipeOutput.count);
      const presentation = s.mapping.profession ? {
        outputName,
        outputPlugin: output.plugin,
        outputLocalFormId: output.localFormId,
        inputs: s.mapping.flowId === 'cook.water' && displayInputs.length === 0
          ? [modelRef(recipeOutput.key, 'Garrafa da bancada', 1)]
          : displayInputs.map(item => modelRef(item.key, item.sourceDisplayName || item.editorId || 'Ingrediente', item.count)),
      } : undefined;
      send(c, 'open', { ...opened.openPayload, presentation, sceneProps: {
        charcoal: opened.openPayload.physical.charcoal, salts: opened.openPayload.physical.salts,
      } });
    } catch (error) {
      reject(error.publicMessage || 'Não foi possível abrir a bancada.');
    } finally {
      if (!s.opened) release(s);
    }
  }

  async function handlePacket(actorId, userId, packet, bytes) {
    const type = typeof packet?.customPacketType === 'string' && packet.customPacketType.slice(PREFIX.length);
    if (stopped || !type || !packet.customPacketType.startsWith(PREFIX) || !ALLOWED.has(type) || packet.v !== 2) return;
    let c;
    try { c = port.context(actorId); } catch { return; }
    if (c.userId !== userId || !port.current(c)) return;
    const s = actors.get(actorId);
    const owned = s?.opened && s.context.characterId === c.characterId && port.current(s.context) && packet.sessionId === s.sessionId;
    if (type !== 'select' && !id(packet.sessionId, 96)) return;
    const size = bytes ?? Buffer.byteLength(JSON.stringify(packet));
    // Same inclusive wire limit as the client: UTF-8 JSON with type and version.
    if (size > (type === 'actions' ? LIMITS.MAX_BATCH_BYTES : 2048)) {
      if (owned) await abort(s, 'implausible');
      return;
    }
    const t = now();
    let rate = packetRates.get(c.characterId);
    if (!rate || t - rate.start >= 1000) {
      rate = { start: t, total: 0 };
      packetRates.set(c.characterId, rate);
    }
    if (++rate.total > 12) {
      if (owned) await abort(s, 'implausible');
      return;
    }
    if (type === 'select') return select(c, packet);
    const terminal = type === 'finish' || type === 'cancel';
    if (terminal) {
      if (!Number.isSafeInteger(packet.seq) || packet.seq < 0) return;
      const cached = results.get(packet.sessionId);
      if (cached?.until > t && cached.characterId === c.characterId) return send(c, 'result', cached.result);
    }
    if (!owned) return;
    if (s.completion) {
      if (terminal) await s.completion;
      return;
    }
    const interrupted = signal(s, type === 'actions' || type === 'finish');
    if (interrupted) return interrupted;
    if (type === 'focus') {
      if (typeof packet.lost === 'boolean') evaluator.notifyFocus(s.sessionId, { lost: packet.lost }, t);
      return;
    }
    if (type === 'actions') {
      const { seq, fromTick, toTick, acts, trace, hash } = packet;
      const ack = evaluator.pushBatch(s.sessionId, { seq, fromTick, toTick, acts, trace, hash }, t);
      if (ack.code === 'GAP') s.gapThroughSeq = Math.max(s.gapThroughSeq, seq);
      if (ack.ok && seq >= s.gapThroughSeq) s.gapThroughSeq = 0;
      if (ack.result && seq <= s.gapThroughSeq && (ack.detail === 'CLOCK_LAG' || ack.detail === 'CLOCK_LAG_RECOVERY')) {
        // Preserve the evaluator's outcome and costs. The result closes the scene with the connection notice.
        return complete(s, {
          ...ack.result,
          clientResult: { ...ack.result.clientResult, reason: 'UNSTABLE_CONNECTION' },
        });
      }
      if (ack.result) return complete(s, ack.result, ack.result.abortReason || 'implausible');
      return send(c, 'ack', {
        sessionId: s.sessionId, seq, ok: ack.ok, leaseUntil: ack.leaseUntil,
        committed: ack.committed, refused: ack.refused, code: ack.code, expect: ack.expect, idempotent: ack.idempotent,
      });
    }
    if (type === 'finish') {
      if (!Number.isSafeInteger(packet.finalTick) || packet.finalTick < 0 || packet.finalTick > MAX_TICKS) return;
      const state = evaluator.getSessionState(s.sessionId);
      if (packet.seq === state.lastSeq && packet.seq === s.refusal?.seq && packet.finalTick === s.refusal.finalTick)
        return send(c, 'ack', s.refusal);
      if (packet.seq < state.lastSeq + 1) return;
      if (packet.seq !== state.lastSeq + 1) {
        s.gapThroughSeq = Math.max(s.gapThroughSeq, packet.seq - 1);
        return send(c, 'ack', {
          sessionId: s.sessionId, seq: packet.seq, ok: false, code: 'GAP', expect: state.lastSeq + 1,
        });
      }
      const result = evaluator.finishSession(s.sessionId, { finalTick: packet.finalTick, nowMs: t });
      if (result.status === 'refused') {
        const { code, message, remainingMs, finalTick } = result;
        s.refusal = { sessionId: s.sessionId, seq: packet.seq, ok: false, code, message, remainingMs, finalTick };
        return send(c, 'ack', s.refusal);
      }
      return complete(s, result, result.abortReason);
    }
    if (CANCEL.has(packet.reason)) {
      return complete(s, evaluator.cancelSession(s.sessionId, { reason: packet.reason, nowMs: t }));
    }
  }

  function characterLeft(actorId) {
    const s = actors.get(actorId);
    if (!s) return;
    s.departed = true;
    actors.delete(actorId);
    if (!s.opened) return;
    return abort(s, 'lease', true);
  }

  function recoverCharacter(c) {
    if (recovery.has(c.characterId)) return recovery.get(c.characterId);
    const task = track((async () => {
      const s = characters.get(c.characterId);
      if (s?.completion) await s.completion;
      if (!port.current(c)) return;
      if (s?.opened && !s.completion) return;
      if (s?.craftOperationId) {
        const outcome = await port.recoverCraft(c, s.craftOperationId);
        if (!outcome.ok) throw Object.assign(new Error('Unknown outcome'), { code: outcome.code });
        if (!port.current(c)) return;
        release(s);
        port.unlock(c, s.sessionId);
        if (outcome.result?.status === 'settled') publish(c, { ...s.craftResult, reloginDelivery: true });
      }
      if (s?.failure) await pendingFailures.save(s.failure);
      for (const entry of await pendingFailures.listPendingByCharacter(c.characterId)) {
        if (!port.current(c)) return;
        port.lockRecovery(c, entry.sessionId);
        await debitPendingFailure(c, entry);
        // World recovery owns the inventory lock until every debt has settled.
        port.unlock(c, entry.sessionId);
        if (s?.sessionId === entry.sessionId) release(s);
        publish(c, { ...entry.clientResult, reloginDelivery: true });
      }
    })());
    recovery.set(c.characterId, task);
    const clear = () => recovery.delete(c.characterId);
    void task.then(clear, clear);
    return task;
  }

  function pruneExpired() {
    const active = new Map();
    for (const s of actors.values()) {
      if (s.opened && !s.completion) {
        try { signal(s, false); } catch { abort(s, 'lease', true); }
        if (!s.completion) active.set(s.sessionId, s);
      }
    }
    for (const s of characters.values()) {
      if ((s.craftOperationId || s.failure) && s.completion && !s.departed && !s.recovering
        && now() >= (s.retryAt || 0) && port.current(s.context)) {
        s.recovering = true;
        s.retryAt = now() + 5000;
        void recoverCharacter(s.context).catch(() => {}).finally(() => { s.recovering = false; });
      }
    }
    const t = now();
    for (const { sessionId, result } of evaluator.pruneExpired(t)) {
      const s = active.get(sessionId);
      if (s) complete(s, result, result.abortReason);
    }
    for (const [key, entry] of results) if (entry.until <= t) results.delete(key);
    for (const [key, entry] of packetRates) if (t - entry.start >= 1000) packetRates.delete(key);
  }

  const undoDeath = deathHooks.onDeath(mp, actor => {
    const s = actors.get(actor);
    if (s && port.current(s.context)) abort(s, 'death');
  });
  const priorHit = mp.onAetheriusHit;
  function hit(aggressor, target, source, blocked, bash, damage) {
    try { return priorHit?.apply(this, arguments); }
    finally {
      const s = actors.get(target);
      if (s && damage > 0 && port.current(s.context)) {
        try { abort(s, 'damage'); } catch { log.error('[artificer] Falha ao interromper a bancada após dano.'); }
      }
    }
  }
  mp.onAetheriusHit = hit;
  const timer = intervalMs > 0 ? setInterval(pruneExpired, intervalMs) : null;
  timer?.unref?.();
  return {
    enablesRecipe,
    handlePacket: (...args) => track(handlePacket(...args)),
    characterLeft, recoverCharacter, pruneExpired,
    isActiveActor: actorId => {
      const s = actors.get(actorId);
      return !!s && port.current(s.context) && !s.departed;
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
      undoDeath();
      if (mp.onAetheriusHit === hit) mp.onAetheriusHit = priorHit;
      for (const s of actors.values()) abort(s, 'lease', !port.current(s.context));
      await Promise.allSettled([...tasks]);
    },
  };
}

module.exports = { createArtificerBench, PREFIX };
