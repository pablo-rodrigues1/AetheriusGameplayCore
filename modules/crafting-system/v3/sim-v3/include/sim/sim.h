// Nucleo deterministico da bancada do Artifice (DESIGN_MINIGAME v2 §1.2, §2).
// Sem codigo de jogo, sem float, sem alocacao, sem libc: compila em MSVC x64,
// clang wasm32 bare e nos testes. O estado inteiro e POD (sem construtores),
// para poder viver num pool estatico de slots no wasm.
#pragma once
#include "constants.h"
#include "profession.h"
#include "ForgeSim.h"

namespace sim {

// ---- Entrada: log de acoes [tick, op, a, b, c] (§5.2) -----------------------
enum Op : uint8_t {
    OP_NOP = 0,
    OP_CHARCOAL_ADD = 1,  // a = FireId
    OP_IGNITE = 2,        // a = FireId
    OP_BELLOWS = 3,       // fole da forja
    OP_GRAB = 4,          // a = Obj, b = Tool
    OP_PLACE = 5,         // a = Loc destino do que esta na mao
    OP_RELEASE = 6,       // devolve o que esta na mao a bancada
    OP_STRIKE = 7,        // a = x em mm (zona), b = forca 0..2, c = StrikeTarget
    OP_POUR = 8,          // a = MoldId
    OP_DEMOLD = 9,        // a = Tool
    OP_MOLD_MOVE = 10,    // a = MoldId, b = Loc (LOC_BENCH | LOC_SHELF)
    OP_MOLD_CHECK = 11,   // a = MoldId
    OP_CUT_BEGIN = 12,    // a = x mm, b = y mm (posicao inicial da faca)
    OP_CUT_END = 13,
    OP_STRETCH = 14,      // a = borda 0..3
    OP_STITCH = 15,       // a = parte 0..3, b = indice do ponto 0..31
    OP_POLISH = 16,
    OP_DEBURR = 17,
    OP_VALVE = 18,        // a = Valve, b = posicao 0..1000
    OP_SALT_INSERT = 19,  // a = Salt
    OP_EMPTY = 20,        // esvaziar garrafa
    OP_TURN = 21,         // girar/assoprar o vidro na pinca (molda como golpe leve)
    OP_FIT_HANDLE = 22,
    OP_PREP_HANDLE = 23,  // preparar o cabo da tocha
    OP_APPLY_POWDER = 24,
    OP_GEM_PLACE = 25,
    OP_ASSEMBLE = 26,     // montar a fivela na peca de couro
    OP_HARVEST = 27,
    OP_FINISH = 28,
    OP_CUT_SHAFTS = 29,   // cortar as hastes da lenha (fluxo B.7)
    OP_ATTACH_HEADS = 30, // fixar as pontas nas hastes (fluxo B.7)
    OP_BELLOWS_BEGIN = 31,
    OP_BELLOWS_END = 32,
    OP_HAMMER_BEGIN = 33,
    OP_HAMMER_RELEASE = 34,
    OP_HAMMER_CANCEL = 35,
    OP_QUENCH_BEGIN = 36,
    OP_QUENCH_RELEASE = 37,
    OP_VISE_SAMPLE = 38,
    OP_VISE_CANCEL = 39,
    OP_COUNT_,
    // Canal `trace` (§2.5): no pacote vem separado; no log do sim e uma
    // pseudo-acao por tick com a = dx, b = dy (mm, int16).
    OP_TRACE = 200,
};

enum Obj : uint8_t { OBJ_PIECE = 1, OBJ_TORCH = 2 };
enum Tool : uint8_t { TOOL_HAND = 0, TOOL_TONGS = 1 };
enum Loc : uint8_t {
    LOC_BOX = 0, LOC_FORGE = 1, LOC_SMELTER = 2, LOC_ANVIL = 3, LOC_BENCH = 4,
    LOC_BUCKET = 5, LOC_MOLD = 6, LOC_ANIMARIUM = 7, LOC_SHELF = 8, LOC_HELD = 9,
};
enum MoldId : uint8_t { MOLD_JEWEL = 0, MOLD_TOOLS = 1, MOLD_BACKPACK = 2, MOLD_GENERAL = 3, MOLD_COUNT = 4 };
enum StrikeTarget : uint8_t {
    TGT_PIECE = 0, TGT_WEDGE = 1, TGT_CHARCOAL = 2, TGT_GEM = 3, TGT_BUCKLE = 4, TGT_BOTTLE = 5,
};
enum Form : uint8_t { FORM_NONE = 0, FORM_INGOT, FORM_MOLTEN, FORM_CAST, FORM_WORK, FORM_BOTTLE, FORM_SHARDS };
enum ViseGesture : uint8_t {
    VISE_TWIST, VISE_WRAP, VISE_SHARPEN, VISE_RIVET, VISE_TENSION,
    VISE_TRACE_RIM, VISE_GRIND_WHEEL, VISE_DONE
};

// ---- Saida: eventos semanticos (§1.2; regras da Fase 3 sao avaliadas sobre eles)
enum EventType : uint16_t {
    EV_NONE = 0,
    EV_CHARCOAL_ADD,    // a fire, b fuel(g)
    EV_NO_CHARCOAL,     // a fire
    EV_IGNITE,          // a fire
    EV_IGNITE_FAILED,   // a fire, b fuel(g)
    EV_FIRE_OUT,        // a fire
    EV_BELLOWS,         // a ember
    EV_GRAB,            // a obj, b tool, c loc de origem
    EV_PLACE,           // a obj, b loc, c T
    EV_HAND_CUT = 10,
    EV_METAL_HEATED,    // a pico T, b faixa de cor 0..5, c fire
    EV_REHEAT_CYCLE,    // a n, b T
    EV_STRIKE,          // a zona, b T, c forca | resultado<<8 (0 ok,1 frio,2 fora,3 excesso,4 forte demais)
    EV_COLD_STRIKE,     // a zona, b T
    EV_OFF_STRIKE,      // a zona, b zona ativa
    EV_OVER_STRIKE,     // a zona
    EV_STRONG_STRIKE,   // a zona (forte em peca fina/delicada)
    EV_CRACKED,         // a crack
    EV_BURNT,           // a T
    EV_QUENCH,          // a T, b rachou(0/1), c metal
    EV_MELTED,          // a T (meltFrac chegou a 1000)
    EV_POUR,            // a molde, b meltFrac, c T
    EV_POUR_PARTIAL,    // a meltFrac
    EV_POUR_NO_MOLD,    // a molde
    EV_SOLIDIFIED,      // a T (solid chegou a 1000)
    EV_DEMOLD,          // a solid, b ticks desde solid=1000, c resultado (0 ok,1 cedo,2 grudou)
    EV_MOLD_MOVE,       // a molde, b loc
    EV_MOLD_CHECK,      // a molde, b shape.min, c deform
    EV_CUT_BEGIN,       // a molde de mochila na bancada (0/1)
    EV_TRACE_JUMP,      // a |dx|, b |dy|
    EV_CUT,             // a coverage (permil), b molde ok, c amostras fora
    EV_STRETCH,         // a borda, b puxadas
    EV_STRETCH_DONE,
    EV_STITCH_EDGE,     // a parte, b indice, c esticado(0/1)
    EV_STITCH_TEAR,     // a parte
    EV_STITCH_REPEAT,   // a parte, b indice
    EV_POLISH,          // a polish
    EV_DEBURR,
    EV_GEM_PLACE,
    EV_GEM_STRIKE,      // a forca, b set
    EV_GEM_STRESS,      // a forca
    EV_GEM_CRACK,
    EV_FIT_HANDLE,      // a T
    EV_HANDLE_SCORCHED, // a T
    EV_WEDGE_STRIKE,    // a n, b forca
    EV_HANDLE_PREPARED,
    EV_GRIND,           // a grain, b forca
    EV_POWDER,          // a grain, b cabo preparado
    EV_TORCH_PASS,      // a ticks, b ember maximo, c consumida
    EV_TORCH_CONSUMED,  // a motivo (0 tempo, 1 fole)
    EV_BOTTLE_EMPTY,
    EV_BOTTLE_BREAK,           // a molhada (garrafa cheia)
    EV_TURN,            // a T, b resultado (0 ok,1 frio,2 quente demais,3 excesso), c shape
    EV_VESSEL_INSERT,   // a T, b shape
    EV_VESSEL_CRACK,    // a motivo (0 quente, 1 pressao)
    EV_VESSEL_SEATED,   // a posicao
    EV_VALVE,           // a valvula, b posicao
    EV_SALT_INSERT,     // a tipo, b total do tipo
    EV_SALTS_TOGETHER,  // a tipo
    EV_NO_SALT,         // a tipo
    EV_CONJ_START,
    EV_DECANT,
    EV_ZENITE_EARLY,    // a stability
    EV_SEALED,          // a stability media, b ticks de conjuncao, c ember minimo
    EV_HARVEST,         // a min(sais), b tamanho limitado pelo rank
    EV_ASSEMBLE,        // a fivela pronta(0/1)
    EV_BUCKLE_FIX,      // a forca
    EV_RATE,            // a op (ritmo abaixo do minimo fisico, §6.1.3)
    EV_INVALID,         // a op, b motivo (acao impossivel no estado; §6.1.4)
    EV_FINISH,
    EV_SHAFTS_CUT,      // a nº de vezes
    EV_HEADS_ATTACHED,  // a hastes cortadas(0/1), b shape.min, c T da peca
    EV_FORGE_HEATED,
    EV_FORGE_OVERHEAT,
    EV_COAL_LOW,
    EV_HAMMER_WEAK,
    EV_HAMMER_HARD,
    EV_QUENCH_SHORT,
    EV_VISE_WARNING,    // a gesto, b motivo
    EV_VISE_STEP,       // a gesto concluído, b passos concluídos
    EV_PROCESS_WARNING,// a operação, b motivo
    EV_COUNT_,
};

struct Event {
    int32_t tick;
    uint16_t type;
    int32_t a, b, c;
};

struct Action {
    int32_t tick;
    int32_t op;
    int32_t a, b, c;
};

// ---- Receita fisica (§1.2: so fisica, nunca a sequencia) ---------------------
enum RecipeFlag : uint16_t {
    RF_THIN = 1,         // peca fina: agua racha (pontas)
    RF_COLD_WORK = 2,    // pode ser golpeada fria (afiar pontas)
    RF_DELICATE = 4,     // joia: golpe forte deforma/racha
    RF_GEM = 8,
    RF_BOTTLE = 16,      // comeca como garrafa (fluxo F)
    RF_BOTTLE_FULL = 32,
    RF_LEATHER = 64,
    RF_TORCH = 128,
    RF_NO_PIECE = 256,   // sem peca de metal/vidro (tocha, couro sem fivela)
};

struct Recipe {
    uint8_t metal;
    uint8_t zones;       // 1..MAX_ZONES
    uint8_t work;        // golpes leves-equivalentes por zona
    uint16_t flags;
    int32_t massG;
    int32_t charcoal;    // pas disponiveis na cena (sceneProps)
    int32_t salts[SALT_COUNT];  // sais disponiveis (sceneProps, ate 5)
    uint8_t rankTier;
    uint8_t profession;
    int32_t professionRecipe[PROFESSION_RECIPE_WORDS];
};

// ---- Estado (POD). A ordem de serializacao/hash esta em visitState (sim.cpp).
struct FireState {
    uint8_t lit;
    int64_t fuel;     // mg
    q_t ember;        // 0..1000 Q16
    q_t T;            // °C Q16
    q_t emberMinLit;  // menor ember desde a conjuncao (Animarium)
};

struct PieceState {
    uint8_t present, form, loc, holder, wasInFire, burnt, cloudy, activeZone;
    uint8_t gemPlaced, handleFitted, deburred, moldId, fireLoc, pad_;
    q_t T, peakT, meltFrac, solid;
    int32_t solidTicks, burnTicks, deform, crack, cycles, polish, gemSet, wedge;
    int32_t shape[MAX_ZONES];
};

struct TorchState {
    uint8_t present, handlePrepared, powder, loc, consumed, pad_[3];
    int32_t grain, passTicks;
    q_t maxEmber;
};

struct LeatherState {
    uint8_t present, cutting, cutDone, moldOk, stretched, assembled, pad_[2];
    int32_t x, y, off, coverage, traceTick;
    uint64_t covered;  // bit por amostra (48)
    int32_t stretch[4];
    uint32_t stitchMask[STITCH_PARTS];
};

struct AnimState {
    uint8_t vesselIn, seated, conj, sealed, harvested, cracked, decanted, pad_;
    int32_t valve[VALVE_COUNT];
    int32_t salts[SALT_COUNT];
    int32_t lastSaltTick, stabRun, conjTicks;
    q_t heat, cold, bind, stability;
    int64_t stabSum;
    uint8_t rewarded;
};

struct State {
    Recipe recipe;
    artifice::v3::Hearth hearth;
    uint32_t seed, rng;
    int32_t tick;
    int32_t committedTick;      // 1a acao irreversivel sobre material (-1 = nenhuma) (§5.5)
    int32_t charcoalLeft;
    int32_t saltsLeft[SALT_COUNT];
    int32_t lastStrikeTick, lastPumpTick;
    int32_t eventTotal;
    uint8_t heldObj, heldTool, finished, shaftsCut;
    uint8_t checkedMold, headsAttached, buckleFixed;
    uint8_t charging, hammerDirection, hammerTarget, submerged;
    uint8_t forgeOverheat, viseContact;
    int32_t hammerCharge, quenchProgress, quenchDips, quenchEntryT;
    int32_t smelterAir, smelterTemperature;
    int32_t targetX, targetY;
    int32_t viseX, viseY, viseTravel, wheelSpeed, lastViseTick;
    int32_t viseStep, viseReps, visePhase, viseDirection, viseStationaryTicks, viseLastWarning;
    uint8_t viseTracking;
    uint8_t moldLoc[MOLD_COUNT];
    FireState fire[FIRE_COUNT];
    PieceState piece;
    TorchState torch;
    LeatherState leather;
    AnimState anim;
    int32_t professionState[PROFESSION_STATE_WORDS];
};

constexpr int32_t MAX_EVENTS = 512;
// Teto de ticks da sessao (§5.3: 20 min = 24.000 ticks). Acao alem disso e
// invalida; advanceTo nunca passa dele (limita o custo de entrada extrema).
constexpr int32_t MAX_TICKS = 24000;
constexpr int32_t SAVE_MAX = 2048;

// Bancada: POD; use init() em vez de construtor.
struct ForgeSim {
    State s;
    Event ev[MAX_EVENTS];
    int32_t evCount;
    uint8_t evOverflow;

    void init(const Recipe& r, uint32_t seed);
    bool openProfession(const Recipe& r, uint32_t seed);
    void professionEvent(uint16_t type, int32_t a = 0, int32_t b = 0, int32_t c = 0);
    void professionCommit() { commit(); }
    // Internal driver surface, never accepts actions directly from the wire.
    void initBase(const Recipe& recipe, uint32_t seed);
    void applyBase(const Action& action);
    void stepBase();
    // Aplica uma acao no tick corrente (action.tick deve ser == s.tick;
    // use advanceTo antes). Acao no passado gera EV_INVALID e e ignorada.
    void apply(const Action& a);
    void step();                       // avanca 1 tick (50 ms)
    void advanceTo(int32_t tick);      // step() ate s.tick == min(tick, MAX_TICKS); nada apos FINISH
    uint64_t hash() const;             // FNV-1a 64 da serializacao
    int32_t save(uint8_t* buf, int32_t cap) const;  // bytes escritos, 0 se nao cabe
    bool load(const uint8_t* buf, int32_t len);
    void clearEvents() { evCount = 0; evOverflow = 0; }

    // Leituras de cena (a DLL usa para cor/faiscas; os testes usam como "olhos").
    int32_t pieceT() const { return qint(s.piece.T); }
    int32_t fireT(int f) const { return qint(s.fire[f].T); }
    int32_t ember(int f) const { return qint(s.fire[f].ember); }
    int32_t shapeMin() const;
    ViseGesture viseGesture() const;
    static int32_t colorBand(int32_t T);  // 0 escuro .. 5 branco (§2.2)

private:
    void emit(uint16_t type, int32_t a = 0, int32_t b = 0, int32_t c = 0);
    void commit();
    void stepFire(int f);
    void stepPiece();
    void stepTorch();
    void stepAnimarium();
    void pickActiveZone();
    void strikePiece(int32_t x, int32_t force);
    void releaseHammer(int32_t x, int32_t y, int32_t target);
    void strikeTarget(int32_t x, int32_t force, int32_t target);
    void cancelHammer();
    void releaseQuench();
    void stepForge();
    void stepGestures();
    void sampleVise(int32_t x, int32_t y, int32_t flags);
    void tickVise();
    void resetViseContact();
    void advanceVise(ViseGesture gesture);
    void warnVise(ViseGesture gesture, int32_t reason);
    void addCrack(int32_t n);
    void traceSample(int32_t dx, int32_t dy);
};

using Bench = ForgeSim;

// Serializa so o log de acoes num hash; util para comparar entradas.
uint64_t fnv1a64(const uint8_t* p, int32_t n, uint64_t h = 1469598103934665603ULL);

}  // namespace sim
