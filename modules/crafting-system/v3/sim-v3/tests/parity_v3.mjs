import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { checkAnimarium } from './animarium.mjs';
import evaluator from '../../avaliador-v3/index.cjs';

const [wasmPath, nativePath] = process.argv.slice(2);
const mod = await WebAssembly.compile(await readFile(wasmPath));
assert.deepEqual(WebAssembly.Module.imports(mod), []);
const { exports: x } = await WebAssembly.instantiate(mod, {});
assert.equal(x.sim_version(), 5);
const expected = execFileSync(nativePath, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim().split(/\r?\n/);
const hex = n => (n >>> 0).toString(16).padStart(8, '0');
const hash = slot => hex(x.sim_hash_hi(slot)) + hex(x.sim_hash_lo(slot));
const observed = [];
let snapshots = 0;
for (const line of expected) {
  const [kind, ...values] = line.split(' ');
  const fields = values.map(Number);
  if (kind === 'S') {
    const size = x.sim_save(0);
    const actual = Buffer.from(x.memory.buffer, x.sim_buffer(), size);
    const expectedBytes = Buffer.from(values[0], 'hex');
    const diffs = [];
    for (let offset = 0; offset < size; ++offset) {
      if (actual[offset] !== expectedBytes[offset]) diffs.push([offset, actual[offset], expectedBytes[offset]]);
    }
    assert.deepEqual(diffs, []);
    continue;
  }
  if (kind === 'R') assert.equal(x.sim_open(0, ...fields), 1);
  else if (kind === 'T') x.sim_run_to(0, fields[0]);
  else if (kind === 'A') x.sim_apply(0, ...fields);
  else continue;

  observed.push(line);
  const count = x.sim_take_events(0);
  assert.ok(count >= 0);
  const events = new Int32Array(x.memory.buffer, x.sim_buffer(), 5 * count);
  for (let i = 0; i < count; ++i) {
    observed.push('E ' + events.subarray(5 * i, 5 * (i + 1)).join(' '));
  }
  const stateHash = hash(0);
  observed.push('H ' + stateHash);
  const snapshotSize = x.sim_save(0);
  assert.ok(snapshotSize > 0);
  assert.equal(x.sim_load(1, snapshotSize), 1);
  assert.equal(hash(1), stateHash);
  ++snapshots;
}
const expectedReplay = expected.filter(line => !line.startsWith('S ') && !line.startsWith('F '));
assert.equal(observed.length, expectedReplay.length, 'Quantidade de linhas do replay');
for (let i = 0; i < expectedReplay.length; ++i) {
  assert.equal(observed[i], expectedReplay[i], `Divergência na linha ${i + 1}`);
}
console.log(`SIM_VERSION 5, zero imports, ${snapshots} pontos com eventos e estados iguais em MSVC e WASM bare.`);

const { Op, TICK_MS } = evaluator.constants;
const engine = evaluator.createEvaluatorSync({ wasmPath, randomInt: (min) => min });
const recipes = [];
let recipe;
for (const line of expected) {
  const [kind, ...parts] = line.split(' ');
  if (kind === 'F') {
    recipe = { flowId: parts[0], expectation: parts[1], log: [] };
    recipes.push(recipe);
  } else if (recipe && kind === 'R') {
    recipe.physical = parts.map(Number);
  } else if (recipe && kind === 'A') {
    const action = parts.map(Number);
    if (action[1] === Op.FINISH) recipe.finalTick = action[0];
    else recipe.log.push(action);
  } else if (recipe && kind === 'H') {
    recipe.hash = parts[0];
  }
}

for (const [index, scenario] of recipes.entries()) {
  const [metal, zones, work, flags, massG, charcoal, s0, s1, s2, seed, rank] = scenario.physical;
  const sessionId = `fixture-${index}`;
  const nowMs = 1000;
  const open = engine.openSession({
    sessionId, flowId: scenario.flowId, rank, seed, nowMs,
    charcoalAvailable: charcoal, saltsAvailable: [s0, s1, s2],
  });
  assert.equal(open.ok, true, scenario.flowId);
  assert.deepEqual(open.openPayload.physical,
    { metal, zones, work, flags, massG, charcoal, salts: [s0, s1, s2], rankTier: rank });

  let cursor = 0;
  let seq = 1;
  for (let fromTick = 0; fromTick < scenario.finalTick; fromTick += 20) {
    const toTick = Math.min(fromTick + 20, scenario.finalTick);
    const acts = [];
    const samples = [];
    while (cursor < scenario.log.length && (scenario.log[cursor][0] < toTick || toTick === scenario.finalTick)) {
      const entry = scenario.log[cursor++];
      if (entry[1] === Op.TRACE) samples.push(entry);
      else acts.push(entry);
    }
    let trace;
    if (samples.length) {
      assert.ok(samples.every((entry, i) => entry[0] === samples[0][0] + i));
      trace = { fromTick: samples[0][0], d: samples.flatMap(entry => [entry[2], entry[3]]) };
    }
    const ack = engine.pushBatch(sessionId, { seq: seq++, fromTick, toTick, acts, trace }, nowMs + toTick * TICK_MS);
    assert.equal(ack.ok, true, `${scenario.flowId} lote ${seq - 1} t=${toTick}: ${ack.code}/${ack.detail}`);
  }
  assert.equal(cursor, scenario.log.length);
  const result = engine.finishSession(sessionId, {
    finalTick: scenario.finalTick, nowMs: nowMs + scenario.finalTick * TICK_MS,
  });
  if (scenario.expectation === 'corrected') {
    const baseline = recipes.find(r => r.flowId === scenario.flowId && r.expectation === 'complete');
    assert.equal(result.status, baseline.status);
    assert.equal(result.marks, baseline.marks);
  } else if (scenario.expectation === 'wrong_product') {
    assert.equal(result.status, 'fail');
    assert.equal(result.consume, true);
    assert.equal(result.xpEligible, false);
    assert.ok(result.clientResult.hint);
    assert.deepEqual(Object.keys(result.clientResult).sort(), ['hint','outcome','sessionId']);
    assert.ok(result.debug.failedRules.some(rule => rule.id === 'heads_attached'));
  } else {
    assert.ok(['perfect', 'success'].includes(result.status),
      `${scenario.flowId}: ${JSON.stringify(result.debug)}`);
  }
  scenario.status = result.status;
  scenario.marks = result.marks;
  assert.equal(result.metrics.serverHash, scenario.hash, scenario.flowId);
  if (scenario.flowId === 'F.animarium') assert.equal(result.animarium.grantedSize, rank);
  console.log(`Receita ${scenario.flowId} · rank ${rank} · ${result.status} · ${scenario.hash}`);
}
assert.equal(recipes.length, 17);
await checkAnimarium(recipes.filter(r => r.flowId === 'F.animarium'), wasmPath);
