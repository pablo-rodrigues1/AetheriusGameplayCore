'use strict';

// Mapeamento autoritativo de receitas do Artifice -> fluxos A-F do avaliador,
// grupo alternativo de garrafa (APRENDIZ.md), entrada unica do Animarium (P13)
// e gate de filiacao ao Colegio de Winterhold (ADEPTO.md §7).
//
// Regra 8 (AGENTES.md): apenas chaves estaveis (Plugin|FormID local),
// nunca FormID de runtime nem indice de load order.

const { ANIMARIUM_TIERS } = require('../avaliador-v3/constants.cjs');

const CHARCOAL_KEY = 'Skyrim.esm|033760';
const FIREWOOD_KEY = 'Skyrim.esm|06F993';
const SALT_KEYS = Object.freeze([
  'Skyrim.esm|03AD5E', // Fire Salts
  'Skyrim.esm|03AD5F', // Frost Salts
  'Skyrim.esm|03AD60', // Void Salts
]);

const ANIMARIUM_RECIPE_ID = 'artificer:animarium_soul_gem';
const ANIMARIUM_DISPLAY_NAME = 'Pedra da Alma (Animarium)';
const WINTERHOLD_GUILD_ID = 'college-of-winterhold';
const VISION_OF_SKYRIM_PLUGIN = 'Vision of Skyrim II.esp';

// Grupo alternativo de garrafa (APRENDIZ.md §1): Nord Mead ou vinho, cheia ou vazia.
// Excluidas explicitamente garrafas unicas de missao (Vinho da Jessica, Mead with Juniper Berry).
const ANIMARIUM_BOTTLE_ITEMS = Object.freeze([
  Object.freeze({ key: 'Skyrim.esm|034C5D', stableFormKey: 'Skyrim.esm|034C5D', editorId: 'FoodMead', displayName: 'Hidromel Nord', full: true, type: 'ALCH' }),
  Object.freeze({ key: 'DEG_DontEatGlass.esp|00080A', stableFormKey: 'DEG_DontEatGlass.esp|00080A', editorId: 'DEG_EmptyNordMeadBottle', displayName: 'Garrafa de Hidromel Nord Vazia', full: false, type: 'MISC' }),
  Object.freeze({ key: 'Skyrim.esm|03133C', stableFormKey: 'Skyrim.esm|03133C', editorId: 'FoodWineAlto', displayName: 'Vinho Tinto da Vila', full: true, type: 'ALCH' }),
  Object.freeze({ key: 'Skyrim.esm|0C5348', stableFormKey: 'Skyrim.esm|0C5348', editorId: 'FoodWineBottle02', displayName: 'Vinho Branco da Vila', full: true, type: 'ALCH' }),
  Object.freeze({ key: 'Skyrim.esm|0F2012', stableFormKey: 'Skyrim.esm|0F2012', editorId: 'WineBottleEmpty01', displayName: 'Garrafa de Vinho Vazia', full: false, type: 'MISC' }),
  Object.freeze({ key: 'Skyrim.esm|0F2013', stableFormKey: 'Skyrim.esm|0F2013', editorId: 'WineBottleEmpty02', displayName: 'Garrafa de Vinho Vazia', full: false, type: 'MISC' }),
  Object.freeze({ key: 'Skyrim.esm|0F2014', stableFormKey: 'Skyrim.esm|0F2014', editorId: 'WineBottleEmpty03', displayName: 'Garrafa de Vinho Vazia', full: false, type: 'MISC' }),
  Object.freeze({ key: 'Skyrim.esm|0F2015', stableFormKey: 'Skyrim.esm|0F2015', editorId: 'WineBottleEmpty04', displayName: 'Garrafa de Vinho Vazia', full: false, type: 'MISC' }),
]);

const ANIMARIUM_BOTTLE_GROUP = Object.freeze({
  id: 'artificer.bottle',
  displayName: 'Garrafa (Hidromel Nord ou Vinho)',
  count: 1,
  preservationEligible: false,
  allowed: ANIMARIUM_BOTTLE_ITEMS,
});

// 50 itens de Vision of Skyrim II.esp (ADEPTO.md §7) — todos exigem filiacao ao Colegio de Winterhold.
const VISION_OF_SKYRIM_FORM_KEYS = Object.freeze(new Set([
  'Vision of Skyrim II.esp|000807',
  'Vision of Skyrim II.esp|00088F', 'Vision of Skyrim II.esp|000890', 'Vision of Skyrim II.esp|000891',
  'Vision of Skyrim II.esp|000892', 'Vision of Skyrim II.esp|000893', 'Vision of Skyrim II.esp|000894',
  'Vision of Skyrim II.esp|000895', 'Vision of Skyrim II.esp|000896', 'Vision of Skyrim II.esp|000897',
  'Vision of Skyrim II.esp|000898', 'Vision of Skyrim II.esp|000899', 'Vision of Skyrim II.esp|00089A',
  'Vision of Skyrim II.esp|00089B', 'Vision of Skyrim II.esp|00089C', 'Vision of Skyrim II.esp|00089D',
  'Vision of Skyrim II.esp|00089E', 'Vision of Skyrim II.esp|00089F', 'Vision of Skyrim II.esp|0008A0',
  'Vision of Skyrim II.esp|0008A1', 'Vision of Skyrim II.esp|0008A2', 'Vision of Skyrim II.esp|0008A3',
  'Vision of Skyrim II.esp|0008A4', 'Vision of Skyrim II.esp|0008A5', 'Vision of Skyrim II.esp|0008A6',
  'Vision of Skyrim II.esp|0008A7', 'Vision of Skyrim II.esp|0008A8', 'Vision of Skyrim II.esp|0008A9',
  'Vision of Skyrim II.esp|0008AA', 'Vision of Skyrim II.esp|0008AB', 'Vision of Skyrim II.esp|0008AC',
  'Vision of Skyrim II.esp|0008AD', 'Vision of Skyrim II.esp|0008AE', 'Vision of Skyrim II.esp|0008AF',
  'Vision of Skyrim II.esp|0008B0', 'Vision of Skyrim II.esp|0008B1', 'Vision of Skyrim II.esp|0008B2',
  'Vision of Skyrim II.esp|0008B3', 'Vision of Skyrim II.esp|0008B4', 'Vision of Skyrim II.esp|0008B5',
  'Vision of Skyrim II.esp|0008B6', 'Vision of Skyrim II.esp|0008B7', 'Vision of Skyrim II.esp|0008B8',
  'Vision of Skyrim II.esp|0008B9', 'Vision of Skyrim II.esp|0008BA', 'Vision of Skyrim II.esp|0008BB',
  'Vision of Skyrim II.esp|0008BC', 'Vision of Skyrim II.esp|0008BD', 'Vision of Skyrim II.esp|0008BE',
  'Vision of Skyrim II.esp|0008BF',
]));

// Chaves estaveis de saidas especiais conhecidas (NOVATO..MESTRE)
const PICKAXE_KEYS = new Set(['Skyrim.esm|0E3C16', 'Skyrim.esm|06A707', 'Dragonborn.esm|0398E6', 'Dragonborn.esm|0206F2'].map(normalizeKey));
const FISHING_ROD_KEY = normalizeKey('ccBGSSSE001-Fish.esm|00084F');
const PITCHFORK_KEYS = Object.freeze(new Set(['Skyrim.esm|0F5D07', 'Skyrim.esm|0F5D08']));
const ARROW_KEYS = Object.freeze(new Set(['Skyrim.esm|01397D']));
const TORCH_KEYS = Object.freeze(new Set(['Skyrim.esm|01D4EC', 'Dawnguard.esm|015374']));
const SOUL_GEM_OUTPUT_KEYS = Object.freeze(new Set(
  ANIMARIUM_TIERS.filter(Boolean).map(t => t.outputFormKey.toUpperCase())
));

// Insumos classificados por chave estavel (NOVATO..MESTRE)
const GOLD_INGOT_KEYS = Object.freeze(new Set(['Skyrim.esm|05AD9E']));
const METAL_INGOT_KEYS = Object.freeze(new Set([
  'Skyrim.esm|05ACE4', // IngotIron
  'Skyrim.esm|05AD93', // IngotCorundum
  'Skyrim.esm|05AD99', // IngotOrichalcum
  'Skyrim.esm|05ACE3', // ingotSilver
  'Skyrim.esm|05AD9E', // IngotGold
  'Skyrim.esm|05ADA0', // IngotQuicksilver
  'Skyrim.esm|05AD9F', // IngotIMoonstone
  'Skyrim.esm|05ADA1', // IngotMalachite
  'Skyrim.esm|05AD9D', // IngotEbony
  'Skyrim.esm|0DB8A2', // IngotDwarven
]));
const GEM_INPUT_KEYS = Object.freeze(new Set([
  // Comuns
  'Skyrim.esm|063B42', 'Skyrim.esm|063B43', 'Skyrim.esm|063B44',
  'Skyrim.esm|063B45', 'Skyrim.esm|063B46', 'Skyrim.esm|063B47',
  // Sem falhas
  'Skyrim.esm|06851E', 'Skyrim.esm|06851F', 'Skyrim.esm|068520',
  'Skyrim.esm|068521', 'Skyrim.esm|068522', 'Skyrim.esm|068523',
  // Perola / po brilhante / pedras da alma usadas em lanternas e colares
  'Skyrim.esm|0854FE', 'Skyrim.esm|03AD73',
  'Skyrim.esm|02E4E3', 'Skyrim.esm|02E4E5', 'Skyrim.esm|02E4F3',
  'Skyrim.esm|02E4FB', 'Skyrim.esm|02E4FF',
]));
const TEXTILE_OR_LEATHER_KEYS = Object.freeze(new Set([
  'Skyrim.esm|0DB5D2', // Leather01
  'Skyrim.esm|0800E4', // LeatherStrips
  'Skyrim.esm|034CD6', // RuinsLinenPile01
]));
const SEWING_OUTPUT_PLUGINS = Object.freeze(new Set([
  'evgnnsmpaccessories.esp',
  'facemasksofskyrim.esp',
  'eli_leatherbackpack.esp',
  'alchemist outfit variations.esp',
  'cloaks&capes.esp',
]));
const SEWING_EXPLICIT_KEYS = Object.freeze(new Set([
  'Skyrim.esm|08895A', // ClothesWeddingWreath
  'Skyrim.esm|04F000', // ClothesHeadBandages
  'AETHERIUS - Armor and Weapons Pack.esp|00112B', // Travel Pack I
  'AETHERIUS - Armor and Weapons Pack.esp|000DF7', // Artificer Cape
  'AETHERIUS - Armor and Weapons Pack.esp|000919', // Short Fur Mantle
  'AETHERIUS - Armor and Weapons Pack.esp|00091B', // Brown Fur Mantle
  'AETHERIUS - Armor and Weapons Pack.esp|00091D', // White Fur Mantle
  'AETHERIUS - Armor and Weapons Pack.esp|000808', // Dark Apprentice Mantle
  'AETHERIUS - Armor and Weapons Pack.esp|00080D',
  'AETHERIUS - Armor and Weapons Pack.esp|00082A',
  'AETHERIUS - Armor and Weapons Pack.esp|000CE7', // Kestrel Cape
  'AETHERIUS - Armor and Weapons Pack.esp|000CE8', // Kestrel Scarf
  'AETHERIUS - Armor and Weapons Pack.esp|000D27', // Templar Assassin Cape
  'AETHERIUS - Armor and Weapons Pack.esp|000D2D',
  'AETHERIUS - Armor and Weapons Pack.esp|000D2E',
  'AETHERIUS - Armor and Weapons Pack.esp|000C40', // Lifesworn Cape
  'AETHERIUS - Armor and Weapons Pack.esp|000AA6', // Wine Duchess Cloak
  'AETHERIUS - Armor and Weapons Pack.esp|000836', // Gryphonknight Furs
  'AETHERIUS - Armor and Weapons Pack.esp|000DC0', 'AETHERIUS - Armor and Weapons Pack.esp|000DC1',
  'AETHERIUS - Armor and Weapons Pack.esp|000DC2', 'AETHERIUS - Armor and Weapons Pack.esp|000DC3',
  'AETHERIUS - Armor and Weapons Pack.esp|000DC4', 'AETHERIUS - Armor and Weapons Pack.esp|000DC5',
  'AETHERIUS - Armor and Weapons Pack.esp|000DC6', 'AETHERIUS - Armor and Weapons Pack.esp|000DC7',
  'AETHERIUS - Armor and Weapons Pack.esp|000DC8',
  'AETHERIUS - Armor and Weapons Pack.esp|000D6B', 'AETHERIUS - Armor and Weapons Pack.esp|000B24',
  'AETHERIUS - Armor and Weapons Pack.esp|000B25', 'AETHERIUS - Armor and Weapons Pack.esp|000B26',
  'AETHERIUS - Armor and Weapons Pack.esp|00083F',
  'Apachii_DivineEleganceStore.esm|02E4C9', // Riding Satchel
  'Apachii_DivineEleganceStore.esm|031B2F', // Riding Satchel Green
  'Apachii_DivineEleganceStore.esm|0320AD', // Lingerie Choker Black (linen+leather)
  'Apachii_DivineEleganceStore.esm|0320AA', // Lingerie Choker White (linen+leather)
]));

function normalizeKey(key) {
  if (typeof key !== 'string') return '';
  const m = /^([^|:/\\\x00-\x1f]{1,128})[|:]([0-9a-f]{1,6})$/i.exec(key.trim());
  if (!m) return '';
  return `${m[1]}|${m[2].padStart(6, '0').toUpperCase()}`;
}

function keyUpper(key) {
  return normalizeKey(key).toUpperCase();
}

function pluginOf(key) {
  const norm = normalizeKey(key);
  const idx = norm.indexOf('|');
  return idx > 0 ? norm.slice(0, idx) : '';
}

function extractOutputKey(recipe) {
  if (!recipe) return '';
  return normalizeKey(recipe.output?.key || recipe.output?.stableFormKey || '');
}

function extractInputKeys(recipe) {
  if (!recipe || !Array.isArray(recipe.inputs)) return [];
  return recipe.inputs.map(i => normalizeKey(i.key || i.itemKey || '')).filter(Boolean);
}

/**
 * Indica se a receita pertence ao conjunto de 50 Visions (Vision of Skyrim II.esp)
 * que exigem filiacao ao Colegio de Winterhold (ADEPTO.md §7).
 */
function isWinterholdRecipe(recipe) {
  if (!recipe) return false;
  if (Array.isArray(recipe.requiredMemberships) && recipe.requiredMemberships.includes(WINTERHOLD_GUILD_ID)) {
    return true;
  }
  const outKey = extractOutputKey(recipe);
  if (!outKey) return false;
  if (VISION_OF_SKYRIM_FORM_KEYS.has(outKey)) return true;
  return pluginOf(outKey).toLowerCase() === VISION_OF_SKYRIM_PLUGIN.toLowerCase();
}

/**
 * Indica se a receita e uma das Pedras da Alma do Animarium (entrada unica ou tier individual).
 */
function isAnimariumRecipe(recipe) {
  if (!recipe) return false;
  if (recipe.recipeId === ANIMARIUM_RECIPE_ID) return true;
  if (typeof recipe.recipeId === 'string' && recipe.recipeId.startsWith('artificer.soulgem.')) return true;
  const outUpper = keyUpper(extractOutputKey(recipe));
  return outUpper !== '' && SOUL_GEM_OUTPUT_KEYS.has(outUpper);
}

/**
 * Mapeia uma receita do catalogo do Artifice para o flowId do avaliador + flags de integracao.
 */
function resolveRecipeMapping(recipe) {
  if (!recipe || typeof recipe !== 'object') return null;

  const outKey = extractOutputKey(recipe);
  const outPlugin = pluginOf(outKey).toLowerCase();
  const inputKeys = extractInputKeys(recipe);
  const kind = String(recipe.itemKind || '').toLowerCase();
  const slot = String(recipe.slot || '').toLowerCase();
  const requiredGuild = isWinterholdRecipe(recipe) ? WINTERHOLD_GUILD_ID : null;

  // F. Animarium (Pedra da Alma — entrada unica P13 ou tier individual)
  if (isAnimariumRecipe(recipe)) {
    return {
      flowId: 'F.animarium',
      isAnimarium: true,
      freeHandle: false,
      requiredGuild: null,
      usesCharcoal: true,
    };
  }

  // A. Ferramentas (Picareta / Forcado — cabo gratis P15)
  if (PICKAXE_KEYS.has(outKey) || outKey === FISHING_ROD_KEY) {
    return {
      flowId: 'A.pickaxe',
      isAnimarium: false,
      freeHandle: outKey !== FISHING_ROD_KEY,
      requiredGuild,
      usesCharcoal: true,
    };
  }
  if (PITCHFORK_KEYS.has(outKey)) {
    return {
      flowId: 'A.pitchfork',
      isAnimarium: false,
      freeHandle: true,
      requiredGuild,
      usesCharcoal: true,
    };
  }

  // B. Flechas (20 pontas na fundicao)
  if (ARROW_KEYS.has(outKey) || kind === 'ammunition' || kind === 'ammo') {
    return {
      flowId: 'B.arrows',
      isAnimarium: false,
      freeHandle: false,
      requiredGuild,
      usesCharcoal: true,
    };
  }

  // C. Tochas
  if (TORCH_KEYS.has(outKey) || kind === 'torch' || slot === 'torch') {
    return {
      flowId: 'C.torch',
      isAnimarium: false,
      freeHandle: false,
      requiredGuild,
      usesCharcoal: true,
    };
  }

  const hasGold = inputKeys.some(k => GOLD_INGOT_KEYS.has(k));
  const hasAnyMetal = inputKeys.some(k => METAL_INGOT_KEYS.has(k));
  const hasGem = inputKeys.some(k => GEM_INPUT_KEYS.has(k));
  const hasTextile = inputKeys.some(k => TEXTILE_OR_LEATHER_KEYS.has(k));

  // E. Costura / Bolsas / Mochilas / Mascaras / Capas / Mantos
  const isSewingExplicit =
    SEWING_EXPLICIT_KEYS.has(outKey) ||
    SEWING_OUTPUT_PLUGINS.has(outPlugin) ||
    kind === 'bag' ||
    kind === 'backpack' ||
    kind === 'mask-bandana' ||
    slot === 'backpack' ||
    slot === 'mask-bandana' ||
    slot === 'cloak';

  if (isSewingExplicit) {
    return {
      flowId: hasAnyMetal ? 'E.sewing' : 'E.sewing_plain',
      isAnimarium: false,
      freeHandle: false,
      requiredGuild,
      usesCharcoal: hasAnyMetal,
    };
  }

  // D. Joias / Lanternas / Visions / Amuletos / Tiaras / Brincos
  const isJewelryOrDevice =
    kind === 'jewelry' ||
    kind === 'device' ||
    kind === 'lantern' ||
    slot === 'ring' ||
    slot === 'earrings' ||
    slot === 'necklace-amulet' ||
    slot === 'tiara-circlet' ||
    slot === 'insignia' ||
    outPlugin === VISION_OF_SKYRIM_PLUGIN.toLowerCase() ||
    outPlugin === 'qwibnewlanterns.esp' ||
    hasAnyMetal;

  if (isJewelryOrDevice) {
    // Se nao tem metal algum mas tem tecido/couro (ex.: gargantilha de tecido), vai para costura simples
    if (!hasAnyMetal && hasTextile) {
      return {
        flowId: 'E.sewing_plain',
        isAnimarium: false,
        freeHandle: false,
        requiredGuild,
        usesCharcoal: false,
      };
    }
    const flowId = hasGold
      ? (hasGem ? 'D.jewelry_gold' : 'D.jewelry_gold_plain')
      : (hasGem ? 'D.jewelry' : 'D.jewelry_plain');
    return {
      flowId,
      isAnimarium: false,
      freeHandle: false,
      requiredGuild,
      usesCharcoal: true,
    };
  }

  if (hasTextile) {
    return {
      flowId: 'E.sewing_plain',
      isAnimarium: false,
      freeHandle: false,
      requiredGuild,
      usesCharcoal: false,
    };
  }

  return null;
}

/**
 * Monta a receita virtual unica do Animarium para o Crafting Menu e validacao inicial (P13).
 * Exige: 1 garrafa (grupo alternativo Nord Mead/vinho) + pelo menos 1 sal de cada tipo.
 */
function createAnimariumVirtualRecipe({ stationKey = 'Skyrim.esm|088105', stationId = null, definitionId = null } = {}) {
  return {
    recipeId: ANIMARIUM_RECIPE_ID,
    profession: 'artificer',
    displayName: ANIMARIUM_DISPLAY_NAME,
    itemKind: 'soul-gem',
    slot: 'soul-gem',
    requiredRank: 'novice',
    catalogTag: 'artificer.animarium-petty', // rank novice; liquidacao real usa a receita do tier efetivo (P5+P13)
    stationKey,
    stationId,
    definitionId,
    output: { key: ANIMARIUM_TIERS[1].outputFormKey, editorId: ANIMARIUM_TIERS[1].editorId, count: 1 },
    inputs: [
      { key: SALT_KEYS[0], itemKey: SALT_KEYS[0], editorId: 'FireSalts', name: 'Sais de Fogo', count: 1, preservationEligible: false },
      { key: SALT_KEYS[1], itemKey: SALT_KEYS[1], editorId: 'FrostSalts', name: 'Sais de Gelo', count: 1, preservationEligible: false },
      { key: SALT_KEYS[2], itemKey: SALT_KEYS[2], editorId: 'VoidSalts', name: 'Sais Nulos', count: 1, preservationEligible: false },
    ],
    alternatives: [ANIMARIUM_BOTTLE_GROUP],
    requiredMemberships: [],
    isAnimariumVirtual: true,
  };
}

/**
 * Monta a especificacao de custos reais do Animarium a partir dos sais efetivamente inseridos
 * no replay (P5 + P13): sais inseridos + 1 garrafa do grupo alternativo.
 * (Carvao usado entra em extraCosts.)
 */
function buildAnimariumCostsSpec(saltsUsed = [0, 0, 0]) {
  const inputs = [];
  for (let i = 0; i < 3; ++i) {
    const qty = Math.max(0, Math.trunc(Number(saltsUsed[i]) || 0));
    if (qty > 0) {
      inputs.push({ key: SALT_KEYS[i], count: qty, preservationEligible: false });
    }
  }
  return {
    inputs,
    alternatives: [ANIMARIUM_BOTTLE_GROUP],
  };
}

function animariumTierRecipes() {
  const ranks = ['novice', 'apprentice', 'adept', 'expert', 'master'];
  return ANIMARIUM_TIERS.slice(1).map(tier => ({
    ...createAnimariumVirtualRecipe(),
    recipeId: tier.definitionId,
    isAnimariumVirtual: false,
    displayName: `Pedra da Alma ${tier.tier} (preenchida)`,
    requiredRank: ranks[tier.size - 1],
    catalogTag: `artificer.animarium-${tier.tier}`,
    output: { key: tier.outputFormKey, editorId: tier.editorId, count: 1 },
    inputs: createAnimariumVirtualRecipe().inputs.map(input => ({ ...input, count: tier.size })),
  }));
}

/**
 * Detecta a primeira garrafa disponivel no inventario do jogador dentro do grupo alternativo
 * e informa se ela esta cheia (Nord Mead / Vinho -> exige esvaziar antes de quebrar) ou vazia.
 */
function detectBottleInInventory(inventory, resolveItem) {
  if (!inventory || !Array.isArray(inventory.entries) || typeof resolveItem !== 'function') {
    return null;
  }
  const plainCounts = new Map();
  for (const e of inventory.entries) {
    if (!e || !Object.keys(e).every(k => k === 'baseId' || k === 'count')) continue;
    plainCounts.set(e.baseId, (plainCounts.get(e.baseId) || 0) + (Number(e.count) || 0));
  }
  for (const item of ANIMARIUM_BOTTLE_ITEMS) {
    try {
      const resolved = resolveItem(item.key);
      if (resolved && (plainCounts.get(resolved.id) || 0) >= 1) {
        return { key: item.key, id: resolved.id, full: item.full, editorId: item.editorId };
      }
    } catch {
      // plugin opcional (ex.: DEG_DontEatGlass.esp) pode nao estar carregado em todos os ambientes
    }
  }
  return null;
}

/**
 * Resolve a receita concreta de Pedra da Alma no catalogo do servidor para um tamanho (1..5),
 * usada na liquidacao do governador (`definitionId` + `output`) conforme P5 + P13.
 */
function findAnimariumTierRecipe(grantedSize, catalogRecipes) {
  const tier = ANIMARIUM_TIERS[grantedSize];
  if (!tier) return null;
  if (!catalogRecipes) return null;

  // 1. Por recipeId canonico (`artificer.soulgem.petty`..`grand`)
  if (typeof catalogRecipes.get === 'function') {
    const direct = catalogRecipes.get(tier.definitionId);
    if (direct) return direct;
  }
  // 2. Por chave estavel de saida (`Skyrim.esm|02E4E3`..`02E4FF`)
  const targetOut = tier.outputFormKey.toUpperCase();
  const list = typeof catalogRecipes.values === 'function' ? catalogRecipes.values() : catalogRecipes;
  for (const r of list) {
    if (r && r.profession === 'artificer' && keyUpper(extractOutputKey(r)) === targetOut) {
      return r;
    }
  }
  return null;
}

/**
 * Transforma a lista de receitas nativas do Artifice enviadas no pacote `aetheriusProfessionNative`:
 * - Colapsa receitas individuais de Pedra da Alma numa entrada unica `artificer:animarium_soul_gem` (P13).
 * - Opcionalmente oculta Visions se o filtro visual souber que o jogador nao e membro do Colegio.
 */
function transformArtificerNativeCatalog(entries, { includeAnimarium = true, isWinterholdMember = null } = {}) {
  const filtered = [];
  for (const entry of entries) {
    const outKey = normalizeKey(Array.isArray(entry.out) ? entry.out[0] : '');
    if (SOUL_GEM_OUTPUT_KEYS.has(outKey.toUpperCase()) || String(entry.id || '').startsWith('artificer.soulgem.')) {
      continue;
    }
    if (isWinterholdMember === false && (VISION_OF_SKYRIM_FORM_KEYS.has(outKey) || pluginOf(outKey).toLowerCase() === VISION_OF_SKYRIM_PLUGIN.toLowerCase())) {
      continue;
    }
    filtered.push(entry);
  }
  if (includeAnimarium) {
    filtered.push({
      id: ANIMARIUM_RECIPE_ID,
      rank: 0,
      name: ANIMARIUM_DISPLAY_NAME,
      out: [ANIMARIUM_TIERS[1].outputFormKey, 1],
      in: [
        [SALT_KEYS[0], 1],
        [SALT_KEYS[1], 1],
        [SALT_KEYS[2], 1],
      ],
      cobj: null,
    });
  }
  return filtered;
}

/** The host must inject an authoritative membership adapter. */
function createWinterholdChecker({ guildChecker } = {}) {
  return async function isWinterholdMember(context) {
    if (!context || typeof guildChecker !== 'function') return false;
    try {
      return await guildChecker(context, WINTERHOLD_GUILD_ID) === true;
    } catch {
      return false;
    }
  };
}
module.exports = {
  CHARCOAL_KEY,
  FIREWOOD_KEY,
  SALT_KEYS,
  ANIMARIUM_RECIPE_ID,
  ANIMARIUM_DISPLAY_NAME,
  ANIMARIUM_BOTTLE_ITEMS,
  ANIMARIUM_BOTTLE_GROUP,
  WINTERHOLD_GUILD_ID,
  VISION_OF_SKYRIM_PLUGIN,
  VISION_OF_SKYRIM_FORM_KEYS,
  normalizeKey,
  isWinterholdRecipe,
  isAnimariumRecipe,
  resolveRecipeMapping,
  createAnimariumVirtualRecipe,
  animariumTierRecipes,
  buildAnimariumCostsSpec,
  detectBottleInInventory,
  findAnimariumTierRecipe,
  transformArtificerNativeCatalog,
  createWinterholdChecker,
};
