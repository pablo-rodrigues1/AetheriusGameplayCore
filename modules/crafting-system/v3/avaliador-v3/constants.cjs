'use strict';

// Constantes espelhadas do nucleo sim-v3 e parametros
// do protocolo/anti-trapaca (DESIGN_MINIGAME.md v2 §5.2, §5.3, §5.5, §6.1, §12.1, §13).

const SIM_VERSION = 5;
const TICKS_PER_S = 20;
const TICK_MS = 50;
const MAX_TICKS = 24000; // 20 min (§5.3)

// Limites de protocolo e anti-trapaca (§5.3, §5.5, §6.1, §12.1)
const { perfectPreserveChancePct } = require('../definitions/balance.json');
if (!Number.isInteger(perfectPreserveChancePct) || perfectPreserveChancePct < 0 || perfectPreserveChancePct > 100)
  throw new Error('Invalid perfectPreserveChancePct');
const LIMITS = Object.freeze({
  MAX_BATCH_BYTES: 8192,
  MAX_BATCH_ACTIONS: 256,
  MAX_BATCHES_PER_SEC: 3,
  MAX_TRACE_SAMPLES_PER_SEC: 30,
  MAX_SUSTAINED_ACTIONS_PER_SEC: 15,
  SUSTAINED_WINDOW_MS: 5000,
  MAX_SESSION_MS: 20 * 60 * 1000, // 20 min
  MAX_SESSION_TICKS: MAX_TICKS,
  MAX_SESSION_ACTIONS: 30000,
  MAX_LEAD_MS: 2000,              // teto janela bilateral (§6.1.1)
  MAX_LAG_MS: 4000,               // piso janela bilateral (§6.1.1)
  ACTION_LAG_MARGIN_MS: 1500,     // margem para 1o tick com acao/trace em lote normal (evita retencao 5-9.9 s)
  ALT_TAB_GAP_MS: 10000,          // emenda §12.1: lote apos >10 s sem lotes
  FOCUS_TIMEOUT_MS: 60000,        // P6: 60 s fora de foco -> cancel{focus}
  LEASE_MS: 75000,                // §5.5.5: 75 s sem lote -> abort{lease}
  RESULT_CACHE_MS: 5 * 60 * 1000, // §5.4: cache de 5 min para idempotencia
  PERFECT_PRESERVE_CHANCE_PCT: perfectPreserveChancePct, // BANCADA §5.4 + P14
  INT32_MIN: -2147483648,
  INT32_MAX: 2147483647,
  INT16_MIN: -32768,
  INT16_MAX: 32767,
});

// Enums espelhados de sim-v3/include/sim/sim.h e constants.h.
const Op = Object.freeze({
  NOP: 0,
  CHARCOAL_ADD: 1,
  IGNITE: 2,
  BELLOWS: 3,
  GRAB: 4,
  PLACE: 5,
  RELEASE: 6,
  STRIKE: 7,
  POUR: 8,
  DEMOLD: 9,
  MOLD_MOVE: 10,
  MOLD_CHECK: 11,
  CUT_BEGIN: 12,
  CUT_END: 13,
  STRETCH: 14,
  STITCH: 15,
  POLISH: 16,
  DEBURR: 17,
  VALVE: 18,
  SALT_INSERT: 19,
  EMPTY: 20,
  TURN: 21,
  FIT_HANDLE: 22,
  PREP_HANDLE: 23,
  APPLY_POWDER: 24,
  GEM_PLACE: 25,
  ASSEMBLE: 26,
  HARVEST: 27,
  FINISH: 28,
  CUT_SHAFTS: 29,
  ATTACH_HEADS: 30,
  BELLOWS_BEGIN: 31,
  BELLOWS_END: 32,
  HAMMER_BEGIN: 33,
  HAMMER_RELEASE: 34,
  HAMMER_CANCEL: 35,
  QUENCH_BEGIN: 36,
  QUENCH_RELEASE: 37,
  VISE_SAMPLE: 38,
  VISE_CANCEL: 39,
  COUNT_: 40,
  TRACE: 200,
});

const Obj = Object.freeze({
  PIECE: 1,
  TORCH: 2,
});

const Tool = Object.freeze({
  HAND: 0,
  TONGS: 1,
});

const Loc = Object.freeze({
  BOX: 0,
  FORGE: 1,
  SMELTER: 2,
  ANVIL: 3,
  BENCH: 4,
  BUCKET: 5,
  MOLD: 6,
  ANIMARIUM: 7,
  SHELF: 8,
  HELD: 9,
});

const FireId = Object.freeze({
  FORGE: 0,
  SMELTER: 1,
  ANIMARIUM: 2,
});

const Metal = Object.freeze({
  IRON: 0,
  SILVER: 1,
  GOLD: 2,
  GLASS: 3,
});

const MoldId = Object.freeze({
  JEWEL: 0,
  TOOLS: 1,
  BACKPACK: 2,
  GENERAL: 3,
});

const StrikeTarget = Object.freeze({
  PIECE: 0,
  WEDGE: 1,
  CHARCOAL: 2,
  GEM: 3,
  BUCKLE: 4,
  BOTTLE: 5,
});

const Valve = Object.freeze({
  CALICE: 0,
  IGNEA: 1,
  ALGENTE: 2,
  UMBRAL: 3,
  ZENITE: 4,
});

const Salt = Object.freeze({
  FIRE: 0,
  FROST: 1,
  VOID: 2,
});

const RecipeFlag = Object.freeze({
  THIN: 1,
  COLD_WORK: 2,
  DELICATE: 4,
  GEM: 8,
  BOTTLE: 16,
  BOTTLE_FULL: 32,
  LEATHER: 64,
  TORCH: 128,
  NO_PIECE: 256,
});

const EventType = Object.freeze({
  NONE: 0,
  CHARCOAL_ADD: 1,
  NO_CHARCOAL: 2,
  IGNITE: 3,
  IGNITE_FAILED: 4,
  FIRE_OUT: 5,
  BELLOWS: 6,
  GRAB: 7,
  PLACE: 8,
  HAND_CUT: 10,
  METAL_HEATED: 11,
  REHEAT_CYCLE: 12,
  STRIKE: 13,
  COLD_STRIKE: 14,
  OFF_STRIKE: 15,
  OVER_STRIKE: 16,
  STRONG_STRIKE: 17,
  CRACKED: 18,
  BURNT: 19,
  QUENCH: 20,
  MELTED: 21,
  POUR: 22,
  POUR_PARTIAL: 23,
  POUR_NO_MOLD: 24,
  SOLIDIFIED: 25,
  DEMOLD: 26,
  MOLD_MOVE: 27,
  MOLD_CHECK: 28,
  CUT_BEGIN: 29,
  TRACE_JUMP: 30,
  CUT: 31,
  STRETCH: 32,
  STRETCH_DONE: 33,
  STITCH_EDGE: 34,
  STITCH_TEAR: 35,
  STITCH_REPEAT: 36,
  POLISH: 37,
  DEBURR: 38,
  GEM_PLACE: 39,
  GEM_STRIKE: 40,
  GEM_STRESS: 41,
  GEM_CRACK: 42,
  FIT_HANDLE: 43,
  HANDLE_SCORCHED: 44,
  WEDGE_STRIKE: 45,
  HANDLE_PREPARED: 46,
  GRIND: 47,
  POWDER: 48,
  TORCH_PASS: 49,
  TORCH_CONSUMED: 50,
  BOTTLE_EMPTY: 51,
  BREAK: 52,
  TURN: 53,
  VESSEL_INSERT: 54,
  VESSEL_CRACK: 55,
  VESSEL_SEATED: 56,
  VALVE: 57,
  SALT_INSERT: 58,
  SALTS_TOGETHER: 59,
  NO_SALT: 60,
  CONJ_START: 61,
  DECANT: 62,
  ZENITE_EARLY: 63,
  SEALED: 64,
  HARVEST: 65,
  ASSEMBLE: 66,
  BUCKLE_FIX: 67,
  RATE: 68,
  INVALID: 69,
  FINISH: 70,
  SHAFTS_CUT: 71,
  HEADS_ATTACHED: 72,
  FORGE_HEATED: 73,
  FORGE_OVERHEAT: 74,
  COAL_LOW: 75,
  HAMMER_WEAK: 76,
  HAMMER_HARD: 77,
  QUENCH_SHORT: 78,
  VISE_WARNING: 79,
  VISE_STEP: 80,
  PROCESS_WARNING: 81,
});

// Nomes amigaveis usados nos JSONs de gabarito -> EventType
const EVENT_NAME_TO_TYPE = Object.freeze({
  CharcoalAdd: EventType.CHARCOAL_ADD,
  NoCharcoal: EventType.NO_CHARCOAL,
  Ignite: EventType.IGNITE,
  IgniteFailed: EventType.IGNITE_FAILED,
  FireOut: EventType.FIRE_OUT,
  BellowsPump: EventType.BELLOWS,
  Grab: EventType.GRAB,
  Place: EventType.PLACE,
  HandCut: EventType.HAND_CUT,
  MetalHeated: EventType.METAL_HEATED,
  ReheatCycle: EventType.REHEAT_CYCLE,
  Strike: EventType.STRIKE,
  ColdStrike: EventType.COLD_STRIKE,
  OffStrike: EventType.OFF_STRIKE,
  OverStrike: EventType.OVER_STRIKE,
  StrongStrike: EventType.STRONG_STRIKE,
  Cracked: EventType.CRACKED,
  Burnt: EventType.BURNT,
  Quench: EventType.QUENCH,
  Melted: EventType.MELTED,
  Pour: EventType.POUR,
  PourPartial: EventType.POUR_PARTIAL,
  PourNoMold: EventType.POUR_NO_MOLD,
  Solidified: EventType.SOLIDIFIED,
  Demold: EventType.DEMOLD,
  MoldMove: EventType.MOLD_MOVE,
  MoldCheck: EventType.MOLD_CHECK,
  CutBegin: EventType.CUT_BEGIN,
  TraceJump: EventType.TRACE_JUMP,
  Cut: EventType.CUT,
  Stretch: EventType.STRETCH,
  StretchDone: EventType.STRETCH_DONE,
  StitchEdge: EventType.STITCH_EDGE,
  StitchTear: EventType.STITCH_TEAR,
  StitchRepeat: EventType.STITCH_REPEAT,
  Polish: EventType.POLISH,
  Deburr: EventType.DEBURR,
  GemPlace: EventType.GEM_PLACE,
  GemStrike: EventType.GEM_STRIKE,
  GemStress: EventType.GEM_STRESS,
  GemCrack: EventType.GEM_CRACK,
  FitHandle: EventType.FIT_HANDLE,
  HandleScorched: EventType.HANDLE_SCORCHED,
  WedgeStrike: EventType.WEDGE_STRIKE,
  HandlePrepared: EventType.HANDLE_PREPARED,
  Grind: EventType.GRIND,
  Powder: EventType.POWDER,
  TorchPass: EventType.TORCH_PASS,
  TorchConsumed: EventType.TORCH_CONSUMED,
  BottleEmpty: EventType.BOTTLE_EMPTY,
  Break: EventType.BREAK,
  Turn: EventType.TURN,
  VesselInsert: EventType.VESSEL_INSERT,
  VesselCrack: EventType.VESSEL_CRACK,
  VesselSeated: EventType.VESSEL_SEATED,
  Valve: EventType.VALVE,
  SaltInsert: EventType.SALT_INSERT,
  SaltsTogether: EventType.SALTS_TOGETHER,
  NoSalt: EventType.NO_SALT,
  ConjStart: EventType.CONJ_START,
  Decant: EventType.DECANT,
  ZeniteEarly: EventType.ZENITE_EARLY,
  Sealed: EventType.SEALED,
  Harvest: EventType.HARVEST,
  Assemble: EventType.ASSEMBLE,
  BuckleFix: EventType.BUCKLE_FIX,
  Rate: EventType.RATE,
  Invalid: EventType.INVALID,
  Finish: EventType.FINISH,
  ShaftsCut: EventType.SHAFTS_CUT,
  HeadsAttached: EventType.HEADS_ATTACHED,
});

// Ordem fixa de sim_final_metrics() em sim_c.cpp:98-108
const SIM_METRIC_NAMES = Object.freeze([
  'shapeMin',
  'deform',
  'crack',
  'burnt',
  'cycles',
  'polish',
  'gemSet',
  'deburred',
  'coverage',
  'stretched',
  'sealed',
  'harvested',
  'finished',
  'tick',
  'committedTick',
  'shaftsCut',
]);

// Pedras da Alma do Animarium — chave estavel (AGENTES regra 8, BANCADA §5.3, P5/P13)
const ANIMARIUM_TIERS = Object.freeze([
  null,
  Object.freeze({ size: 1, tier: 'petty',   definitionId: 'artificer.soulgem.petty',   outputFormKey: 'Skyrim.esm|02E4E3', editorId: 'SoulGemPettyFilled' }),
  Object.freeze({ size: 2, tier: 'lesser',  definitionId: 'artificer.soulgem.lesser',  outputFormKey: 'Skyrim.esm|02E4E5', editorId: 'SoulGemLesserFilled' }),
  Object.freeze({ size: 3, tier: 'common',  definitionId: 'artificer.soulgem.common',  outputFormKey: 'Skyrim.esm|02E4F3', editorId: 'SoulGemCommonFilled' }),
  Object.freeze({ size: 4, tier: 'greater', definitionId: 'artificer.soulgem.greater', outputFormKey: 'Skyrim.esm|02E4FB', editorId: 'SoulGemGreaterFilled' }),
  Object.freeze({ size: 5, tier: 'grand',   definitionId: 'artificer.soulgem.grand',   outputFormKey: 'Skyrim.esm|02E4FF', editorId: 'SoulGemGrandFilled' }),
]);

const RANK_TO_MAX_SOUL_SIZE = Object.freeze(Object.assign(Object.create(null), {
  1: 1, novice: 1, novato: 1,
  2: 2, apprentice: 2, aprendiz: 2,
  3: 3, adept: 3, adepto: 3,
  4: 4, expert: 4, especialista: 4,
  5: 5, master: 5, mestre: 5,
}));

function resolveRankMaxSoulSize(rank) {
  if (rank == null) return 1;
  const key = typeof rank === 'string' ? rank.trim().toLowerCase() : rank;
  if (!Object.hasOwn(RANK_TO_MAX_SOUL_SIZE, key)) return 1;
  return RANK_TO_MAX_SOUL_SIZE[key];
}

// Razoes validas de cancelamento (cliente) e aborto (servidor) (§5.2, §5.5)
const CANCEL_REASONS = Object.freeze(new Set(['esc', 'focus', 'crash']));
const ABORT_REASONS = Object.freeze(new Set(['damage', 'distance', 'death', 'lease', 'implausible', 'server']));

module.exports = {
  SIM_VERSION,
  TICKS_PER_S,
  TICK_MS,
  MAX_TICKS,
  LIMITS,
  Op,
  Obj,
  Tool,
  Loc,
  FireId,
  Metal,
  MoldId,
  StrikeTarget,
  Valve,
  Salt,
  RecipeFlag,
  EventType,
  EVENT_NAME_TO_TYPE,
  SIM_METRIC_NAMES,
  ANIMARIUM_TIERS,
  RANK_TO_MAX_SOUL_SIZE,
  resolveRankMaxSoulSize,
  CANCEL_REASONS,
  ABORT_REASONS,
};
