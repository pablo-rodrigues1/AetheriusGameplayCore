// Feed the native transcripts through the actual server handler with a local
// inventory double. The client cannot pick the rank, granted tier or costs.
import assert from 'node:assert/strict';
import evaluator from '../../avaliador-v3/index.cjs';
import mapper from '../../servidor-v3/recipe-mapper.cjs';
import handler from '../../servidor-v3/index.cjs';
import stores from '../../servidor-v3/pending-failure-store.cjs';

export async function checkAnimarium(replays, wasmPath) {
  const { Op, SIM_VERSION } = evaluator.constants;
  const tiers = mapper.animariumTierRecipes();
  const recipe = mapper.createAnimariumVirtualRecipe({definitionId:tiers[0].recipeId});
  const recipes = new Map(tiers.map(t => [t.recipeId, {...t, definitionId:t.recipeId}]));
  assert.equal(recipes.size, 5);
  assert.deepEqual(mapper.transformArtificerNativeCatalog(tiers.map(t => ({
    id:t.recipeId, out:[t.output.key,1],
  }))).map(r => r.id), [recipe.recipeId]);
  const c = {actorId:1,userId:2,characterId:'local',accountId:'local'};
  const bottle = mapper.ANIMARIUM_BOTTLE_ITEMS[0];
  let now = 1000, size, rank, packet;
  const deliveries = [], charges = [];
  const server = await handler.createArtificerBench({
    now:()=>now, intervalMs:0, deathHooks:{onDeath:()=>()=>{}},
    evaluator:evaluator.createEvaluatorSync({wasmPath,now:()=>now}),
    pendingFailures:stores.createMemoryPendingFailureStore({now:()=>now}),
    mp:{get:()=>false,sendCustomPacket:(_,body)=>{ packet = JSON.parse(body); }},
    benchPort:{
      context:()=>c, current:()=>true, health:()=>100, inRange:()=>true, unlock(){}, notice(){},
      recipes, prepare:async()=>({recipe, rank:tiers[rank-1].requiredRank}),
      acquire:()=>({bottle, salts:[size,size,size], charcoal:20, costs:recipe.inputs}),
      runCraft:async job=>{ deliveries.push(job); return {ok:true}; },
      chargeFailure:async (_,entry)=>{ charges.push(entry); },
    },
  });
  const send = (type,payload)=>server.handlePacket(1,2,{customPacketType:handler.PREFIX+type,v:2,...payload});
  try {
    for (const mode of [1,2,3,4,5,'cap','cancel','early','incomplete']) {
      size = typeof mode === 'number' ? mode : 5;
      rank = mode === 'cap' ? 1 : size;
      const scenario = replays.find(r => r.physical[10] === size);
      const actions = scenario.log.filter(a => mode !== 'incomplete' || a[1] !== Op.HARVEST);
      assert.equal(new Set(actions.filter(a=>a[1]===Op.VALVE).map(a=>a[2])).size,5);
      const before = deliveries.length, debits = charges.length;
      const start = now += 2000;
      await send('select',{reqId:String(mode),recipeId:recipe.recipeId,simVersion:SIM_VERSION});
      assert.equal(packet.customPacketType,handler.PREFIX+'open');
      assert.equal(packet.physical.rankTier,rank);
      assert.equal(packet.rules,undefined);
      const {sessionId} = packet;
      let seq = 0, cursor = 0;
      for (let fromTick=0; fromTick<scenario.finalTick; fromTick+=20) {
        const toTick = Math.min(fromTick+20,scenario.finalTick);
        const first = cursor;
        while (cursor < actions.length && actions[cursor][0] <= toTick) ++cursor;
        now = start + toTick*50;
        await send('actions',{sessionId,seq:++seq,fromTick,toTick,acts:actions.slice(first,cursor)});
        assert.equal(packet.ok,true, JSON.stringify(packet));
        if (mode === 'early') break;
      }
      const terminal = mode === 'early' || mode === 'cancel' ? 'cancel' : 'finish';
      const payload = {sessionId,seq:++seq,finalTick:scenario.finalTick,reason:'esc',animariumSize:5,outcome:'perfect'};
      await send(terminal,payload);
      await send(terminal,payload);
      const failed = terminal === 'cancel' || mode === 'incomplete';
      assert.equal(deliveries.length,before+Number(!failed));
      assert.equal(charges.length,debits+Number(failed));
      if (failed) {
        assert.equal(packet.outcome,'fail');
        assert.ok(packet.hint);
      } else {
        assert.equal(packet.animariumSize,rank);
        assert.equal(deliveries.at(-1).recipe.recipeId,tiers[rank-1].recipeId);
      }
      const costs = failed ? charges.at(-1).costs : deliveries.at(-1).costsOverride;
      assert.equal(costs.find(i=>i.key===bottle.key).count,1);
      for (const key of mapper.SALT_KEYS) assert.equal(costs.find(i=>i.key===key).count,mode === 'early' ? 1 : size);
    }
    console.log('Animarium: cinco entregas, limite por rank, cancelamento e falha final sem duplicatas.');
  } finally { await server.stop(); }
}
