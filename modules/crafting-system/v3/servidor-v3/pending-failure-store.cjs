'use strict';

// Persistencia autoritativa de `pendingFailure` (DESIGN_MINIGAME.md §5.5 item 7 + P10).
//
// Decisao arquitetural (Northstar):
// - Persistido no PostgreSQL na tabela `"<schema>".gc_artificer_pending_failures`,
//   alinhado ao ProfessionJournal (`gc_profession_world_*`, migration 0015) e ao
//   runner de migrations do Core. O boot apenas verifica a tabela.
// - Nao usa dynamic fields do ator (`mp.set`), pois o SkyMP reaproveita slots de
//   actorId entre desconexoes e falhas pendentes pertencem ao `characterId` (UUID),
//   sendo liquidadas atomicamente dentro de `world.recoverCharacter(actorId, characterId)`
//   antes da liberacao de `aetheriusProfessionInventoryLocked`.
// - Inclui implementacao em memoria com a mesma interface assincrona para testes
//   sem banco PostgreSQL.

const SCHEMA_RE = /^[a-z_][a-z0-9_]{0,62}$/;

function assertSchema(schema) {
  if (typeof schema !== 'string' || !SCHEMA_RE.test(schema)) {
    throw Object.assign(new Error('INVALID_SCHEMA'), { code: 'INVALID_SCHEMA' });
  }
}

function normalizeEntry(entry, now) {
  if (!entry || typeof entry !== 'object') {
    throw Object.assign(new Error('INVALID_PENDING_FAILURE'), { code: 'INVALID_PENDING_FAILURE' });
  }
  const {
    sessionId,
    characterId,
    actorId = null,
    recipeId,
    definitionId,
    costs,
    hint,
    abortReason = 'disconnect',
    animarium = null,
    clientResult,
    operationId,
    createdAtMs = now(),
  } = entry;

  if (typeof sessionId !== 'string' || !sessionId) {
    throw Object.assign(new Error('INVALID_SESSION_ID'), { code: 'INVALID_SESSION_ID' });
  }
  if (typeof characterId !== 'string' || !characterId) {
    throw Object.assign(new Error('INVALID_CHARACTER_ID'), { code: 'INVALID_CHARACTER_ID' });
  }
  if (typeof recipeId !== 'string' || !recipeId) {
    throw Object.assign(new Error('INVALID_RECIPE_ID'), { code: 'INVALID_RECIPE_ID' });
  }
  if (typeof definitionId !== 'string' || !definitionId) {
    throw Object.assign(new Error('INVALID_DEFINITION_ID'), { code: 'INVALID_DEFINITION_ID' });
  }
  if (typeof operationId !== 'string' || !operationId) {
    throw Object.assign(new Error('INVALID_OPERATION_ID'), { code: 'INVALID_OPERATION_ID' });
  }
  if (!costs || typeof costs !== 'object') {
    throw Object.assign(new Error('INVALID_COSTS'), { code: 'INVALID_COSTS' });
  }
  if (!clientResult || typeof clientResult !== 'object') {
    throw Object.assign(new Error('INVALID_CLIENT_RESULT'), { code: 'INVALID_CLIENT_RESULT' });
  }

  return {
    sessionId,
    characterId,
    actorId: Number.isSafeInteger(actorId) ? actorId : null,
    recipeId,
    definitionId,
    costs: structuredClone(costs),
    hint: typeof hint === 'string' ? hint : '',
    abortReason: typeof abortReason === 'string' ? abortReason : 'disconnect',
    animarium: animarium ? structuredClone(animarium) : null,
    clientResult: structuredClone(clientResult),
    createdAtMs: Number.isSafeInteger(createdAtMs) ? createdAtMs : now(),
    settledAtMs: null,
    operationId,
  };
}

function createPgPendingFailureStore({ pool, schema = 'public', now = Date.now }) {
  assertSchema(schema);
  if (!pool || typeof pool.query !== 'function') {
    throw Object.assign(new Error('PG_POOL_REQUIRED'), { code: 'PG_POOL_REQUIRED' });
  }
  const table = `"${schema}".gc_artificer_pending_failures`;

  function mapRow(row) {
    if (!row) return null;
    return {
      sessionId: row.session_id,
      characterId: row.character_id,
      actorId: row.actor_id === null ? null : Number(row.actor_id),
      recipeId: row.recipe_id,
      definitionId: row.definition_id,
      costs: typeof row.costs === 'string' ? JSON.parse(row.costs) : row.costs,
      hint: row.hint,
      abortReason: row.abort_reason,
      animarium: row.animarium ? (typeof row.animarium === 'string' ? JSON.parse(row.animarium) : row.animarium) : null,
      clientResult: typeof row.client_result === 'string' ? JSON.parse(row.client_result) : row.client_result,
      createdAtMs: Number(row.created_at_ms),
      settledAtMs: row.settled_at_ms === null ? null : Number(row.settled_at_ms),
      operationId: row.operation_id || null,
    };
  }

  return {
    kind: 'postgres',
    table,

    async ready() {
      await pool.query(`SELECT session_id, character_id, operation_id, settled_at_ms FROM ${table} LIMIT 0`);
    },

    async save(entry) {
      const n = normalizeEntry(entry, now);
      await pool.query(
        `INSERT INTO ${table}
          (session_id, character_id, actor_id, recipe_id, definition_id, costs, hint, abort_reason, animarium, client_result, created_at_ms, operation_id)
         VALUES ($1, $2::uuid, $3, $4, $5, $6::jsonb, $7, $8, $9::jsonb, $10::jsonb, $11, $12::uuid)
         ON CONFLICT (session_id) DO NOTHING`,
        [
          n.sessionId,
          n.characterId,
          n.actorId,
          n.recipeId,
          n.definitionId,
          JSON.stringify(n.costs),
          n.hint,
          n.abortReason,
          n.animarium ? JSON.stringify(n.animarium) : null,
          JSON.stringify(n.clientResult),
          n.createdAtMs,
          n.operationId,
        ],
      );
      return n;
    },

    async listPendingByCharacter(characterId) {
      const res = await pool.query(
        `SELECT * FROM ${table}
         WHERE character_id = $1::uuid AND settled_at_ms IS NULL
         ORDER BY created_at_ms ASC`,
        [characterId],
      );
      return (res.rows || []).map(mapRow);
    },

    async hasPending(characterId) {
      const res = await pool.query(
        `SELECT 1 FROM ${table}
         WHERE character_id = $1::uuid AND settled_at_ms IS NULL
         LIMIT 1`,
        [characterId],
      );
      return (res.rows || []).length > 0;
    },

    async rotateOperationId(sessionId, previousId, nextId) {
      const res = await pool.query(
        `UPDATE ${table}
         SET operation_id = $3::uuid
         WHERE session_id = $1 AND operation_id = $2::uuid AND settled_at_ms IS NULL`,
        [sessionId, previousId, nextId],
      );
      return (res.rowCount || 0) > 0;
    },

    async markSettled(sessionId, { operationId, settledAtMs = now() }) {
      const res = await pool.query(
        `UPDATE ${table}
         SET settled_at_ms = $2
         WHERE session_id = $1 AND operation_id = $3::uuid AND settled_at_ms IS NULL`,
        [sessionId, settledAtMs, operationId],
      );
      return (res.rowCount || 0) > 0;
    },
  };
}

function createMemoryPendingFailureStore({ now = Date.now } = {}) {
  const rows = new Map(); // sessionId -> entry

  return {
    kind: 'memory',
    async ready() {},

    async save(entry) {
      const n = normalizeEntry(entry, now);
      if (!rows.has(n.sessionId)) {
        rows.set(n.sessionId, n);
      }
      return structuredClone(rows.get(n.sessionId));
    },

    async listPendingByCharacter(characterId) {
      return [...rows.values()]
        .filter(r => r.characterId === characterId && r.settledAtMs === null)
        .sort((a, b) => a.createdAtMs - b.createdAtMs)
        .map(r => structuredClone(r));
    },

    async hasPending(characterId) {
      for (const r of rows.values()) {
        if (r.characterId === characterId && r.settledAtMs === null) return true;
      }
      return false;
    },

    async rotateOperationId(sessionId, previousId, nextId) {
      const row = rows.get(sessionId);
      if (!row || row.operationId !== previousId || row.settledAtMs !== null) return false;
      row.operationId = nextId;
      return true;
    },

    async markSettled(sessionId, { operationId, settledAtMs = now() }) {
      const r = rows.get(sessionId);
      if (!r || r.operationId !== operationId || r.settledAtMs !== null) return false;
      r.settledAtMs = settledAtMs;
      return true;
    },

    // Utilitario de inspecao para testes
    _all() {
      return [...rows.values()].map(r => structuredClone(r));
    },
  };
}

function createPendingFailureStore({ pool = null, schema = 'public', now = Date.now } = {}) {
  return pool
    ? createPgPendingFailureStore({ pool, schema, now })
    : createMemoryPendingFailureStore({ now });
}

module.exports = {
  createPgPendingFailureStore,
  createMemoryPendingFailureStore,
  createPendingFailureStore,
};
