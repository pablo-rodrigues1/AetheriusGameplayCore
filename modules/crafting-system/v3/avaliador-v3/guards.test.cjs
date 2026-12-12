'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { createEvaluatorSync, WasmPool, constants:{Op, EventType} } = require('./index.cjs');
const { evaluateRules } = require('./rules-engine.cjs');

test('rede recusa atalhos e parâmetros malformados', () => {
  const ev=createEvaluatorSync();
  for (const [seq,tuple] of [
    [Op.STRIKE,0,1,1],[Op.NOP],[Op.FINISH],[Op.POLISH],[Op.GEM_PLACE,1],
    [Op.STITCH,4],[Op.HAMMER_BEGIN,0,0,9],[Op.HAMMER_RELEASE,1001,0,1]
  ].entries()) {
    const id='guard'+seq;
    ev.openSession({sessionId:id,flowId:'A.pickaxe',nowMs:0});
    const [op,a=0,b=0,c=0]=tuple;
    const ack=ev.pushBatch(id,{seq:1,fromTick:0,toTick:1,acts:[[0,op,a,b,c]]},50);
    assert.equal(ack.detail,'INVALID_ACTION');
  }
});

test('gestos incompatíveis não iniciam a confecção nem gastam insumos', () => {
  const ev = createEvaluatorSync();
  ev.openSession({ sessionId:'a', flowId:'A.pickaxe', nowMs:0 });
  const ack = ev.pushBatch('a', { seq:1, fromTick:0, toTick:2, acts:[
    [0,Op.STITCH,0,0,0], [0,Op.GEM_PLACE,0,0,0], [1,Op.CHARCOAL_ADD,2,0,0],
    [1,Op.HAMMER_BEGIN,0,0,3], [2,Op.PLACE,4,0,0],
  ] },100);
  assert.equal(ack.ok,true);
  assert.equal(ack.refused,4);
  assert.equal(ack.committed,false);
  const result = ev.cancelSession('a', { reason:'esc', nowMs:110 });
  assert.equal(result.consume,false);
  assert.equal(result.costs.charcoal,0);
});

test('traçado não pode repetir tick entre lotes nem exceder delta ou orçamento total', () => {
  const m=require('./minimums.cjs');
  const ev=createEvaluatorSync();
  for(const id of ['delta','tick','budget']){
    ev.openSession({sessionId:id,flowId:'T.strips',profession:3,nowMs:0});
    const send=(seq,fromTick,toTick,acts)=>ev.pushBatch(id,{seq,fromTick,toTick,acts},toTick*50);
    const sample=tick=>[tick,1261,0,0,0];
    if(id==='delta') assert.equal(send(1,0,1,[[0,1261,41,0,0]]).ok,false);
    if(id==='tick'){
      assert.equal(send(1,0,1,[sample(1)]).ok,true);
      assert.equal(send(2,1,2,[sample(1)]).detail,'TRACE_RATE_LIMIT');
    }
    if(id==='budget'){
      let seq=0;
      for(let tick=0;tick<m.TraceTicks;tick+=20){
        const end=Math.min(tick+20,m.TraceTicks);
        assert.ok(send(++seq,tick,end,Array.from({length:end-tick},(_,i)=>sample(tick+i))).ok);
      }
      assert.equal(send(++seq,m.TraceTicks,m.TraceTicks+1,[sample(m.TraceTicks)]).detail,'TRACE_RATE_LIMIT');
    }
  }
});

test('pontos antes de esticar não contam e repetir uma parte não completa a costura', () => {
  const pool=WasmPool.loadSync();
  const g=require('./data/gabaritos/E.sewing_plain.json');
  pool.open('sew',{...g.physical,rankTier:1},7);
  const events=[];
  const act=(op,a=0,b=0)=>{pool.apply('sew',0,op,a,b,0);pool.takeEvents('sew',events);};
  act(Op.MOLD_MOVE,2,4);act(Op.CUT_BEGIN);act(Op.CUT_END);act(Op.STITCH);
  assert.ok(!events.some(e=>e.type===EventType.STITCH_EDGE));
  for(let edge=0;edge<4;edge++)for(let i=0;i<3;i++)act(Op.STRETCH,edge);
  for(let i=0;i<4;i++)act(Op.STITCH,0,i);
  const check=()=>evaluateRules({rules:g.rules.filter(r=>r.type==='sewing')},events,{tick:0});
  assert.equal(check().passed,false);
  for(let part=1;part<4;part++)act(Op.STITCH,part,0);
  assert.equal(check().passed,true);
  assert.equal(check().perfect,false);
});
