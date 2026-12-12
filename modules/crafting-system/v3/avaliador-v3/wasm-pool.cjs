'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { SIM_VERSION, SIM_METRIC_NAMES } = require('./constants.cjs');

const DEFAULT_WASM_PATH = path.resolve(__dirname, '..', 'wasm', 'sim.wasm');

function verify(bytes) {
  const hash = require('node:crypto').createHash('sha256').update(bytes).digest('hex');
  const expected = fs.readFileSync(DEFAULT_WASM_PATH + '.sha256', 'utf8').split(/\s+/)[0];
  if (hash !== expected) throw new Error('Invalid sim.wasm SHA-256');
}

function hex64(hi, lo) {
  return (hi >>> 0).toString(16).padStart(8, '0') + (lo >>> 0).toString(16).padStart(8, '0');
}

/**
 * Pool de slots sobre uma unica instancia WebAssembly bare (0 imports) de sim.wasm.
 * Quando ha mais sessoes ativas do que sim_slots() (64), faz swap LRU automatico
 * via sim_save()/sim_load() sem perder nenhum estado.
 */
class WasmPool {
  constructor(instance, wasmBytesLen) {
    const ex = instance.exports;
    const ver = ex.sim_version();
    if (ver !== SIM_VERSION) {
      throw new Error(`sim.wasm SIM_VERSION=${ver}, esperado ${SIM_VERSION}`);
    }
    this._ex = ex;
    this._wasmBytesLen = wasmBytesLen;
    this._slotCount = ex.sim_slots();
    this._bufPtr = ex.sim_buffer();
    this._bufSize = ex.sim_buffer_size();

    this._freeSlots = [];
    for (let i = this._slotCount - 1; i >= 0; --i) this._freeSlots.push(i);

    // Map preserva ordem de insercao -> LRU em O(1)
    this._resident = new Map(); // sessionId -> slotIndex
    this._swapped = new Map();  // sessionId -> Uint8Array(snapshot)

    this._evictions = 0;
    this._reloads = 0;
  }

  static loadSync(wasmPath = DEFAULT_WASM_PATH) {
    const bytes = fs.readFileSync(wasmPath);
    verify(bytes);
    const mod = new WebAssembly.Module(bytes);
    const imports = WebAssembly.Module.imports(mod);
    if (imports.length !== 0) {
      throw new Error(`sim.wasm deve ser bare (0 imports), encontrados: ${imports.length}`);
    }
    const instance = new WebAssembly.Instance(mod, {});
    return new WasmPool(instance, bytes.length);
  }

  static async load(wasmPath = DEFAULT_WASM_PATH) {
    const bytes = await fs.promises.readFile(wasmPath);
    verify(bytes);
    const mod = await WebAssembly.compile(bytes);
    const imports = WebAssembly.Module.imports(mod);
    if (imports.length !== 0) {
      throw new Error(`sim.wasm deve ser bare (0 imports), encontrados: ${imports.length}`);
    }
    const instance = await WebAssembly.instantiate(mod, {});
    return new WasmPool(instance, bytes.length);
  }

  get version() { return SIM_VERSION; }
  get slotCount() { return this._slotCount; }
  get wasmBytesLen() { return this._wasmBytesLen; }

  stats() {
    return {
      totalSlots: this._slotCount,
      freeSlots: this._freeSlots.length,
      residentCount: this._resident.size,
      swappedCount: this._swapped.size,
      evictions: this._evictions,
      reloads: this._reloads,
    };
  }

  has(sessionId) {
    return this._resident.has(sessionId) || this._swapped.has(sessionId);
  }

  _acquireSlot() {
    if (this._freeSlots.length > 0) {
      return this._freeSlots.pop();
    }
    // Eviccao LRU: primeiro item do Map _resident
    const oldest = this._resident.entries().next();
    if (oldest.done) {
      throw new Error('WasmPool inconsistente: sem slots livres nem residentes');
    }
    const [victimId, victimSlot] = oldest.value;
    const len = this._ex.sim_save(victimSlot);
    if (len <= 0 || len > this._bufSize) {
      throw new Error(`Falha ao salvar slot ${victimSlot} da sessao ${victimId} (len=${len})`);
    }
    const snap = new Uint8Array(this._ex.memory.buffer, this._bufPtr, len).slice();
    this._resident.delete(victimId);
    this._swapped.set(victimId, snap);
    this._evictions += 1;
    return victimSlot;
  }

  _ensureResident(sessionId) {
    if (this._resident.has(sessionId)) {
      const slot = this._resident.get(sessionId);
      // Touch LRU
      this._resident.delete(sessionId);
      this._resident.set(sessionId, slot);
      return slot;
    }
    const snap = this._swapped.get(sessionId);
    if (!snap) {
      throw new Error(`Sessao inexistente no WasmPool: ${sessionId}`);
    }
    const slot = this._acquireSlot();
    new Uint8Array(this._ex.memory.buffer, this._bufPtr, snap.length).set(snap);
    const ok = this._ex.sim_load(slot, snap.length);
    if (ok !== 1) {
      this._freeSlots.push(slot);
      throw new Error(`Falha ao restaurar snapshot da sessao ${sessionId} no slot ${slot}`);
    }
    this._swapped.delete(sessionId);
    this._resident.set(sessionId, slot);
    this._reloads += 1;
    return slot;
  }

  open(sessionId, physical, seed) {
    if (this.has(sessionId)) {
      throw new Error(`Sessao ja aberta no WasmPool: ${sessionId}`);
    }
    const words = physical.recipeWords;
    if (physical.profession && (!Array.isArray(words) || words.length > 16 ||
        words.some(word => !Number.isInteger(word) || word < -2147483648 || word > 2147483647) ||
        !this._ex.sim_open_profession)) {
      throw new Error('Receita de profissão inválida ou WASM desatualizado');
    }
    const slot = this._acquireSlot();
    if (physical.profession) {
      new Int32Array(this._ex.memory.buffer, this._bufPtr, words.length).set(words);
      if (this._ex.sim_open_profession(slot, physical.profession, physical.rankTier, seed, words.length) !== 1) {
        this._freeSlots.push(slot);
        throw new Error('Receita recusada pelo sim');
      }
      this._resident.set(sessionId, slot);
      this.takeEvents(sessionId);
      return slot;
    }
    const salts = Array.isArray(physical.salts) ? physical.salts : [0, 0, 0];
    const ok = this._ex.sim_open(
      slot,
      physical.metal | 0,
      physical.zones | 0,
      physical.work | 0,
      physical.flags | 0,
      physical.massG | 0,
      physical.charcoal | 0,
      (salts[0] || 0) | 0,
      (salts[1] || 0) | 0,
      (salts[2] || 0) | 0,
      seed >>> 0,
      physical.rankTier || 1
    );
    if (ok !== 1) {
      this._freeSlots.push(slot);
      throw new Error(`sim_open falhou no slot ${slot} para sessao ${sessionId}`);
    }
    this._resident.set(sessionId, slot);
    // Drenar qualquer evento inicial (normalmente 0)
    this.takeEvents(sessionId);
    return slot;
  }

  apply(sessionId, tick, op, a, b, c) {
    const slot = this._ensureResident(sessionId);
    const pending = this._ex.sim_apply(slot, tick | 0, op | 0, a | 0, b | 0, c | 0);
    if (pending < 0) {
      throw new Error(`sim_apply retornou ${pending} para sessao ${sessionId}`);
    }
    return pending;
  }

  runTo(sessionId, tick) {
    const slot = this._ensureResident(sessionId);
    const pending = this._ex.sim_run_to(slot, tick | 0);
    if (pending < 0) {
      throw new Error(`sim_run_to retornou ${pending} para sessao ${sessionId}`);
    }
    return pending;
  }

  takeEvents(sessionId, outList = []) {
    const slot = this._ensureResident(sessionId);
    const raw = this._ex.sim_take_events(slot);
    if (raw === -2147483648) {
      throw new Error(`sim_take_events slot invalido para sessao ${sessionId}`);
    }
    const overflow = raw < 0;
    const count = overflow ? (-raw - 1) : raw;
    if (count > 0) {
      const view = new Int32Array(this._ex.memory.buffer, this._bufPtr, count * 5);
      for (let i = 0; i < count; ++i) {
        const base = i * 5;
        outList.push({
          tick: view[base],
          type: view[base + 1],
          a: view[base + 2],
          b: view[base + 3],
          c: view[base + 4],
        });
      }
    }
    return { events: outList, count, overflow };
  }

  tick(sessionId) {
    const slot = this._ensureResident(sessionId);
    return this._ex.sim_tick(slot);
  }

  committedTick(sessionId) {
    const slot = this._ensureResident(sessionId);
    return this._ex.sim_committed_tick(slot);
  }

  hashHex(sessionId) {
    const slot = this._ensureResident(sessionId);
    return hex64(this._ex.sim_hash_hi(slot), this._ex.sim_hash_lo(slot));
  }

  professionState(sessionId) {
    const slot = this._ensureResident(sessionId);
    const count = this._ex.sim_profession_state(slot);
    if (count !== 64) throw new Error('Estado de profissão inválido');
    return Array.from(new Int32Array(this._ex.memory.buffer, this._bufPtr, count));
  }

  finalMetrics(sessionId) {
    const slot = this._ensureResident(sessionId);
    const count = this._ex.sim_final_metrics(slot);
    if (count !== SIM_METRIC_NAMES.length) {
      throw new Error(`sim_final_metrics retornou ${count}, esperado ${SIM_METRIC_NAMES.length}`);
    }
    const view = new Int32Array(this._ex.memory.buffer, this._bufPtr, count);
    const metrics = {};
    for (let i = 0; i < count; ++i) {
      metrics[SIM_METRIC_NAMES[i]] = view[i];
    }
    return metrics;
  }

  close(sessionId) {
    if (this._resident.has(sessionId)) {
      const slot = this._resident.get(sessionId);
      this._resident.delete(sessionId);
      this._freeSlots.push(slot);
      return true;
    }
    if (this._swapped.has(sessionId)) {
      this._swapped.delete(sessionId);
      return true;
    }
    return false;
  }
}

module.exports = {
  WasmPool,
  DEFAULT_WASM_PATH,
  hex64,
};
