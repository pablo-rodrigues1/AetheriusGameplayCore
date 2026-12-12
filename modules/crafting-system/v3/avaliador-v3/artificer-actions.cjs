'use strict';

const { Op, StrikeTarget: Target, RecipeFlag: Flag, Loc, MoldId: Mold, FireId: Fire } = require('./constants.cjs');

// Intenções da cena. A força do golpe só existe depois da carga no sim.
// Cancelamentos também podem vir da limpeza de foco da DLL.
function validAction({ flowId, physical }, op, a, b, c) {
  const family = flowId[0];
  const sewing = family === 'E';
  const metal = !(physical.flags & Flag.NO_PIECE);
  const casting = metal && family !== 'A';
  const gem = !!(physical.flags & Flag.GEM);
  const anim = family === 'F';
  const forge = metal || family === 'C';
  const zero = !a && !b && !c;
  const single = !b && !c;
  switch (op) {
    case Op.CHARCOAL_ADD: case Op.IGNITE: case Op.BELLOWS:
      return single && ((a === Fire.FORGE && forge && op !== Op.IGNITE) ||
        (a === Fire.SMELTER && casting) || (a === Fire.ANIMARIUM && anim && op !== Op.BELLOWS));
    case Op.BELLOWS_BEGIN: return forge && zero;
    case Op.BELLOWS_END: return zero;
    case Op.GRAB: return !c && (metal && a === 1 && (b === 0 || b === 1) || family === 'C' && a === 2 && !b);
    case Op.PLACE: return single && (family === 'C' ? [Loc.BENCH, Loc.FORGE, Loc.BOX].includes(a) :
      metal && ([Loc.BOX, Loc.FORGE, Loc.BENCH, Loc.ANVIL, Loc.BUCKET].includes(a) ||
      casting && a === Loc.SMELTER || anim && a === Loc.ANIMARIUM));
    case Op.RELEASE: return forge && zero;
    case Op.POUR: return casting && single && a === (family === 'D' ? Mold.JEWEL : Mold.GENERAL);
    case Op.DEMOLD: return casting && single && (a === 0 || a === 1);
    case Op.MOLD_MOVE: return !c && b === Loc.BENCH &&
      (sewing && a === Mold.BACKPACK || family === 'A' && a === Mold.TOOLS ||
       casting && a === (family === 'D' ? Mold.JEWEL : Mold.GENERAL));
    case Op.MOLD_CHECK: return family === 'A' && single && a === Mold.TOOLS;
    case Op.CUT_BEGIN: return sewing && !c && Math.abs(a) <= 150 && Math.abs(b) <= 120;
    case Op.CUT_END: return sewing && zero;
    case Op.STRETCH: return sewing && single && a >= 0 && a < 4;
    case Op.STITCH: return sewing && !c && a >= 0 && a < 4 && b >= 0 && b < 32;
    case Op.ASSEMBLE: return sewing && metal && zero;
    case Op.GEM_PLACE: return gem && zero;
    case Op.FIT_HANDLE: return family === 'A' && zero;
    case Op.PREP_HANDLE: case Op.APPLY_POWDER: return family === 'C' && zero;
    case Op.CUT_SHAFTS: case Op.ATTACH_HEADS: return family === 'B' && zero;
    case Op.SALT_INSERT: return anim && single && a >= 0 && a <= 2;
    case Op.VALVE: return anim && !c && a >= 0 && a < 5 && b >= 0 && b <= 1000;
    case Op.EMPTY: case Op.HARVEST: return anim && zero;
    case Op.QUENCH_BEGIN: case Op.QUENCH_RELEASE: case Op.TURN: case Op.DEBURR:
    case Op.VISE_CANCEL: return metal && zero;
    case Op.VISE_SAMPLE: return metal; // posição, botões e frequência validados no lote
    case Op.HAMMER_CANCEL: return forge && zero;
    case Op.HAMMER_BEGIN: case Op.HAMMER_RELEASE:
      if (op === Op.HAMMER_BEGIN && (a || b) || Math.abs(a) > 1000 || Math.abs(b) > 1000) return false;
      return c === Target.PIECE && metal || c === Target.WEDGE && family === 'A' ||
        c === Target.GEM && gem || c === Target.CHARCOAL && family === 'C' ||
        c === Target.BUCKLE && sewing && metal || c === Target.BOTTLE && anim;
    default: return false;
  }
}

module.exports = { validAction };
