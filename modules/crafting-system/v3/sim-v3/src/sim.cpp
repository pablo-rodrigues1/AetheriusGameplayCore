// Implementacao do nucleo deterministico (DESIGN_MINIGAME v2 §2).
// Ordem fixa de atualizacao por tick: fogos (forja, fundicao, Animarium) ->
// peca -> tocha -> Animarium (mistura). Nenhum float, nenhuma iteracao sobre
// container nao ordenado, nenhum RNG externo.
#include "sim/sim.h"

namespace sim {

namespace {

void zero(void* p, int32_t n) {
    uint8_t* b = (uint8_t*)p;
    for (int32_t i = 0; i < n; ++i) b[i] = 0;
}

// k de troca termica escalado pela massa: k * 2*REF / (massa + REF), teto K_MAX.
q_t kMass(q_t k, int64_t massMg) {
    return mini(qdiv(k * 2 * MASS_REF_MG, massMg + MASS_REF_MG), K_MAX);
}

// Ponto i (0..CUT_SAMPLES-1) do contorno da cavidade de referencia (retangulo).
void cutSample(int32_t i, int32_t& x, int32_t& y) {
    const int32_t w = 2 * CUT_HALF_W, h = 2 * CUT_HALF_H, per = 2 * (w + h);
    int32_t d = (int32_t)qdiv((int64_t)i * per, CUT_SAMPLES);
    if (d < w) { x = -CUT_HALF_W + d; y = -CUT_HALF_H; return; }
    d -= w;
    if (d < h) { x = CUT_HALF_W; y = -CUT_HALF_H + d; return; }
    d -= h;
    if (d < w) { x = CUT_HALF_W - d; y = CUT_HALF_H; return; }
    d -= w;
    x = -CUT_HALF_W; y = CUT_HALF_H - d;
}

// Distancia (Chebyshev) de (x,y) ao contorno do retangulo.
int32_t cutBoundaryDist(int32_t x, int32_t y) {
    int32_t dx = (int32_t)absi(x) - CUT_HALF_W, dy = (int32_t)absi(y) - CUT_HALF_H;
    if (dx <= 0 && dy <= 0) return (int32_t)-maxi(dx, dy);
    return (int32_t)maxi(dx, dy);
}

// ---- Serializacao campo a campo, little-endian, larguras fixas (§1.2) --------
struct Hasher {
    uint64_t h = 14695981039346656037ULL;
    void byte(uint8_t b) { h ^= b; h *= 1099511628211ULL; }
    void u8(const uint8_t& v) { byte(v); }
    void u16(const uint16_t& v) { byte((uint8_t)(v & 0xFF)); byte((uint8_t)(v >> 8)); }
    void u32(const uint32_t& v) { for (int i = 0; i < 4; ++i) byte((uint8_t)((v >> (8 * i)) & 0xFF)); }
    void i32(const int32_t& v) { u32((uint32_t)v); }
    void u64(const uint64_t& v) { for (int i = 0; i < 8; ++i) byte((uint8_t)((v >> (8 * i)) & 0xFF)); }
    void i64(const int64_t& v) { u64((uint64_t)v); }
};
struct Writer {
    uint8_t* p; int32_t cap; int32_t n = 0; bool ok = true;
    void byte(uint8_t b) { if (n < cap) p[n++] = b; else ok = false; }
    void u8(const uint8_t& v) { byte(v); }
    void u16(const uint16_t& v) { byte((uint8_t)(v & 0xFF)); byte((uint8_t)(v >> 8)); }
    void u32(const uint32_t& v) { for (int i = 0; i < 4; ++i) byte((uint8_t)((v >> (8 * i)) & 0xFF)); }
    void i32(const int32_t& v) { u32((uint32_t)v); }
    void u64(const uint64_t& v) { for (int i = 0; i < 8; ++i) byte((uint8_t)((v >> (8 * i)) & 0xFF)); }
    void i64(const int64_t& v) { u64((uint64_t)v); }
};
struct Reader {
    const uint8_t* p; int32_t len; int32_t n = 0; bool ok = true;
    uint8_t byte() { if (n < len) return p[n++]; ok = false; return 0; }
    void u8(uint8_t& v) { v = byte(); }
    void u16(uint16_t& v) { uint16_t lo = byte(); v = (uint16_t)(lo | (uint16_t)(byte() << 8)); }
    void u32(uint32_t& v) { v = 0; for (int i = 0; i < 4; ++i) v |= (uint32_t)byte() << (8 * i); }
    void i32(int32_t& v) { uint32_t u; u32(u); v = (int32_t)u; }
    void u64(uint64_t& v) { v = 0; for (int i = 0; i < 8; ++i) v |= (uint64_t)byte() << (8 * i); }
    void i64(int64_t& v) { uint64_t u; u64(u); v = (int64_t)u; }
};

constexpr uint32_t PROFESSION_MAGIC = 0x50524631u;
constexpr uint32_t SAVE_MAGIC = 0x41525431u;  // "ART1"

// Tabela unica de campos: ordem = ordem do hash e do save.
template <class V, class S>
void visitState(V& v, S& s) {
    uint32_t magic = SAVE_MAGIC; v.u32(magic);
    int32_t ver = SIM_VERSION; v.i32(ver);
    v.u8(s.recipe.metal); v.u8(s.recipe.zones); v.u8(s.recipe.work); v.u16(s.recipe.flags);
    v.i32(s.recipe.massG); v.i32(s.recipe.charcoal);
    for (int i = 0; i < SALT_COUNT; ++i) v.i32(s.recipe.salts[i]);
    v.u8(s.recipe.rankTier);
    s.hearth.Visit(v);
    v.u32(s.seed); v.u32(s.rng); v.i32(s.tick); v.i32(s.committedTick); v.i32(s.charcoalLeft);
    for (int i = 0; i < SALT_COUNT; ++i) v.i32(s.saltsLeft[i]);
    v.i32(s.lastStrikeTick); v.i32(s.lastPumpTick); v.i32(s.eventTotal);
    v.u8(s.heldObj); v.u8(s.heldTool); v.u8(s.finished); v.u8(s.shaftsCut);
    v.u8(s.checkedMold); v.u8(s.headsAttached); v.u8(s.buckleFixed);
    v.u8(s.charging); v.u8(s.hammerDirection); v.u8(s.hammerTarget); v.u8(s.submerged);
    v.u8(s.forgeOverheat); v.u8(s.viseContact);
    v.i32(s.hammerCharge); v.i32(s.quenchProgress); v.i32(s.quenchDips);
    v.i32(s.quenchEntryT); v.i32(s.smelterAir); v.i32(s.smelterTemperature);
    v.i32(s.targetX); v.i32(s.targetY);
    v.i32(s.viseX); v.i32(s.viseY); v.i32(s.viseTravel); v.i32(s.wheelSpeed);
    v.i32(s.lastViseTick);
    v.i32(s.viseStep); v.i32(s.viseReps); v.i32(s.visePhase); v.i32(s.viseDirection);
    v.i32(s.viseStationaryTicks); v.i32(s.viseLastWarning); v.u8(s.viseTracking);
    for (int i = 0; i < MOLD_COUNT; ++i) v.u8(s.moldLoc[i]);
    for (int f = 0; f < FIRE_COUNT; ++f) {
        auto& F = s.fire[f];
        v.u8(F.lit); v.i64(F.fuel); v.i64(F.ember); v.i64(F.T); v.i64(F.emberMinLit);
    }
    auto& P = s.piece;
    v.u8(P.present); v.u8(P.form); v.u8(P.loc); v.u8(P.holder); v.u8(P.wasInFire); v.u8(P.burnt);
    v.u8(P.cloudy); v.u8(P.activeZone); v.u8(P.gemPlaced); v.u8(P.handleFitted); v.u8(P.deburred);
    v.u8(P.moldId); v.u8(P.fireLoc);
    v.i64(P.T); v.i64(P.peakT); v.i64(P.meltFrac); v.i64(P.solid);
    v.i32(P.solidTicks); v.i32(P.burnTicks); v.i32(P.deform); v.i32(P.crack); v.i32(P.cycles);
    v.i32(P.polish); v.i32(P.gemSet); v.i32(P.wedge);
    for (int z = 0; z < MAX_ZONES; ++z) v.i32(P.shape[z]);
    auto& T = s.torch;
    v.u8(T.present); v.u8(T.handlePrepared); v.u8(T.powder); v.u8(T.loc); v.u8(T.consumed);
    v.i32(T.grain); v.i32(T.passTicks); v.i64(T.maxEmber);
    auto& L = s.leather;
    v.u8(L.present); v.u8(L.cutting); v.u8(L.cutDone); v.u8(L.moldOk); v.u8(L.stretched); v.u8(L.assembled);
    v.i32(L.x); v.i32(L.y); v.i32(L.off); v.i32(L.coverage); v.i32(L.traceTick); v.u64(L.covered);
    for (int i = 0; i < 4; ++i) v.i32(L.stretch[i]);
    for (int i = 0; i < STITCH_PARTS; ++i) v.u32(L.stitchMask[i]);
    auto& A = s.anim;
    v.u8(A.vesselIn); v.u8(A.seated); v.u8(A.conj); v.u8(A.sealed); v.u8(A.harvested);
    v.u8(A.cracked); v.u8(A.decanted);
    for (int i = 0; i < VALVE_COUNT; ++i) v.i32(A.valve[i]);
    for (int i = 0; i < SALT_COUNT; ++i) v.i32(A.salts[i]);
    v.i32(A.lastSaltTick); v.i32(A.stabRun); v.i32(A.conjTicks);
    v.i64(A.heat); v.i64(A.cold); v.i64(A.bind); v.i64(A.stability); v.i64(A.stabSum);
    v.u8(A.rewarded);
}

template <class V>
void visitProfession(V& v, State& s) {
    uint32_t magic = PROFESSION_MAGIC;
    int32_t version = SIM_VERSION;
    v.u32(magic);
    v.i32(version);
    v.u8(s.recipe.profession);
    v.u8(s.recipe.rankTier);
    for (auto& word : s.recipe.professionRecipe) v.i32(word);
    v.u32(s.seed);
    v.i32(s.tick);
    v.i32(s.committedTick);
    v.i32(s.eventTotal);
    v.u8(s.finished);
    for (auto& word : s.professionState) v.i32(word);
    const auto* driver = professionDriver(s.recipe.profession);
    if (driver && driver->usesBase) visitState(v, s);
}

}  // namespace

uint64_t fnv1a64(const uint8_t* p, int32_t n, uint64_t h) {
    for (int32_t i = 0; i < n; ++i) { h ^= p[i]; h *= 1099511628211ULL; }
    return h;
}

int32_t ForgeSim::colorBand(int32_t T) {
    if (T < 500) return 0;
    if (T < 700) return 1;
    if (T < 900) return 2;
    if (T < 1050) return 3;
    if (T < 1200) return 4;
    return 5;
}

void ForgeSim::init(const Recipe& r, uint32_t seed) {
    zero(this, (int32_t)sizeof(Bench));
    s.recipe = r;
    s.recipe.profession = ARTIFICER;
    s.recipe.rankTier = (uint8_t)clampi(r.rankTier, 1, 5);
    if (s.recipe.zones < 1) s.recipe.zones = 1;
    if (s.recipe.zones > MAX_ZONES) s.recipe.zones = MAX_ZONES;
    if (s.recipe.work < 1) s.recipe.work = 1;
    if (s.recipe.metal >= METAL_COUNT) s.recipe.metal = METAL_IRON;
    if (s.recipe.massG < 1) s.recipe.massG = 1;
    s.seed = seed;
    s.hearth.Init({s.recipe.rankTier, s.recipe.metal + 1, 2, 0, 0});
    s.smelterTemperature = 300000;
    s.rng = seed ? seed : 0x9E3779B9u;
    s.committedTick = -1;
    s.charcoalLeft = r.charcoal;
    for (int i = 0; i < SALT_COUNT; ++i) s.saltsLeft[i] = (int32_t)clampi(r.salts[i], 0, MAX_SALTS);
    s.lastStrikeTick = s.lastPumpTick = -1000;
    s.lastViseTick = -1;
    s.viseLastWarning = -1000;
    s.viseDirection = 1;
    for (int i = 0; i < MOLD_COUNT; ++i) s.moldLoc[i] = LOC_SHELF;
    for (int f = 0; f < FIRE_COUNT; ++f) { s.fire[f].T = Q(T_AMB); s.fire[f].emberMinLit = Q(1000); }

    const uint16_t fl = s.recipe.flags;
    PieceState& P = s.piece;
    if (!(fl & RF_NO_PIECE)) {
        P.present = 1;
        P.form = (fl & RF_BOTTLE) ? FORM_BOTTLE : FORM_INGOT;
        P.loc = (fl & RF_BOTTLE) ? LOC_BENCH : LOC_BOX;
        P.T = P.peakT = Q(T_AMB);
        P.cloudy = 0;
        P.fireLoc = 0;
    }
    if (fl & RF_TORCH) { s.torch.present = 1; s.torch.grain = GRAIN_START; s.torch.loc = LOC_BENCH; }
    if (fl & RF_LEATHER) s.leather.present = 1;
    s.anim.lastSaltTick = -1000;
    pickActiveZone();
}

bool ForgeSim::openProfession(const Recipe& r, uint32_t seed) {
    const auto* driver = professionDriver(r.profession);
    if (!driver || !driver->validate(r.professionRecipe)) return false;
    const Recipe recipe = r;
    zero(this, (int32_t)sizeof(Bench));
    s.recipe = recipe;
    s.recipe.rankTier = (uint8_t)clampi(recipe.rankTier, 1, 5);
    s.seed = seed;
    s.committedTick = -1;
    driver->init(*this);
    return true;
}

void ForgeSim::initBase(const Recipe& recipe, uint32_t seed) {
    const auto profession = recipe.profession;
    init(recipe, seed);
    s.recipe.profession = profession;
}

void ForgeSim::professionEvent(uint16_t type, int32_t a, int32_t b, int32_t c) {
    const int32_t first = professionFirstOp(s.recipe.profession);
    if (s.recipe.profession != ARTIFICER && type >= first && type < first + 100) emit(type, a, b, c);
}

void ForgeSim::emit(uint16_t type, int32_t a, int32_t b, int32_t c) {
    ++s.eventTotal;
    if (evCount >= MAX_EVENTS) { evOverflow = 1; return; }
    Event& e = ev[evCount++];
    e.tick = s.tick; e.type = type; e.a = a; e.b = b; e.c = c;
}

void ForgeSim::commit() {
    if (s.committedTick < 0) s.committedTick = s.tick;
}

int32_t ForgeSim::shapeMin() const {
    int32_t m = 1000;
    for (int z = 0; z < s.recipe.zones; ++z) m = (int32_t)mini(m, s.piece.shape[z]);
    return m;
}

void ForgeSim::pickActiveZone() {
    PieceState& P = s.piece;
    int32_t m = 1 << 30, cnt = 0;
    for (int z = 0; z < s.recipe.zones; ++z) {
        if (P.shape[z] < m) { m = P.shape[z]; cnt = 1; }
        else if (P.shape[z] == m) ++cnt;
    }
    int32_t pick = cnt > 1 ? (int32_t)(xorshift32(s.rng) % (uint32_t)cnt) : 0;
    for (int z = 0; z < s.recipe.zones; ++z) {
        if (P.shape[z] == m) {
            if (pick == 0) {
                P.activeZone = (uint8_t)z;
                s.targetX = -750 + (1500 * (2 * z + 1)) / (2 * s.recipe.zones);
                s.targetY = (int32_t)(xorshift32(s.rng) % 601u) - 300;
                return;
            }
            --pick;
        }
    }
}

void ForgeSim::addCrack(int32_t n) {
    PieceState& P = s.piece;
    int32_t before = P.crack;
    P.crack += n;
    if (before < CRACK_FAIL && P.crack >= CRACK_FAIL) emit(EV_CRACKED, P.crack);
}

void ForgeSim::strikePiece(int32_t x, int32_t force) {
    PieceState& P = s.piece;
    const MetalConst& M = METAL_C[s.recipe.metal];
    const uint16_t fl = s.recipe.flags;
    int32_t zone = (int32_t)clampi(x / ZONE_WIDTH_MM, 0, s.recipe.zones - 1);
    int32_t T = qint(P.T);
    int32_t result = 0;
    if (!(fl & RF_COLD_WORK) && T < M.workMin) {
        result = 1;
        emit(EV_COLD_STRIKE, zone, T);
        addCrack(1);
    } else if (force == 2 && (fl & (RF_THIN | RF_DELICATE))) {
        result = 4;
        P.deform += (fl & RF_THIN) ? DEFORM_THIN_STRONG : DEFORM_DELICATE_STRONG;
        emit(EV_STRONG_STRIKE, zone);
        if (fl & RF_DELICATE) addCrack(1);
    } else if (zone != P.activeZone) {
        result = 2;
        P.deform += DEFORM_OFF_PER_FORCE * (force + 1);
        emit(EV_OFF_STRIKE, zone, P.activeZone);
    } else if (P.shape[zone] >= 1000) {
        result = 3;
        P.deform += DEFORM_OVER_PER_FORCE * (force + 1);
        emit(EV_OVER_STRIKE, zone);
    } else {
        P.shape[zone] = (int32_t)mini(1000, P.shape[zone] + qdiv(1000 * (force + 1), s.recipe.work));
        pickActiveZone();
    }
    P.T = maxi(P.T - Q(STRIKE_LOSS), Q(T_AMB));
    emit(EV_STRIKE, zone, T, force | (result << 8));
}

void ForgeSim::traceSample(int32_t dx, int32_t dy) {
    LeatherState& L = s.leather;
    if (!L.cutting) { emit(EV_PROCESS_WARNING, OP_TRACE, 1); return; }
    if (L.traceTick == s.tick) { emit(EV_RATE, OP_TRACE); return; }
    L.traceTick = s.tick;
    dx = (int32_t)clampi(dx, -32768, 32767);
    dy = (int32_t)clampi(dy, -32768, 32767);
    if (absi(dx) > TRACE_VMAX_MM || absi(dy) > TRACE_VMAX_MM) emit(EV_TRACE_JUMP, (int32_t)absi(dx), (int32_t)absi(dy));
    L.x = (int32_t)clampi((int64_t)L.x + dx, -100000, 100000);
    L.y = (int32_t)clampi((int64_t)L.y + dy, -100000, 100000);
    if (cutBoundaryDist(L.x, L.y) > CUT_TOL_MM) ++L.off;
    for (int32_t i = 0; i < CUT_SAMPLES; ++i) {
        int32_t px, py;
        cutSample(i, px, py);
        if (absi(px - L.x) <= CUT_TOL_MM && absi(py - L.y) <= CUT_TOL_MM) L.covered |= (uint64_t)1 << i;
    }
}

void ForgeSim::strikeTarget(int32_t x, int32_t force, int32_t target) {
    PieceState& P = s.piece;
    TorchState& Tc = s.torch;
    LeatherState& L = s.leather;
    if (s.tick - s.lastStrikeTick < STRIKE_MIN_TICKS) { emit(EV_PROCESS_WARNING, OP_STRIKE); return; }
    switch (target) {
    case TGT_PIECE:
        if (!P.present || P.loc != LOC_ANVIL) { emit(EV_PROCESS_WARNING, OP_STRIKE, 7); break; }
        s.lastStrikeTick = s.tick;
        strikePiece(x, force);
        break;
    case TGT_WEDGE:
        if (!P.handleFitted || P.loc != LOC_BENCH) { emit(EV_PROCESS_WARNING, OP_STRIKE, 8); break; }
        s.lastStrikeTick = s.tick;
        ++P.wedge;
        emit(EV_WEDGE_STRIKE, P.wedge, force);
        break;
    case TGT_CHARCOAL:
        if (!Tc.present || Tc.powder) { emit(EV_PROCESS_WARNING, OP_STRIKE, 9); break; }
        s.lastStrikeTick = s.tick;
        commit();
        Tc.grain = (int32_t)maxi(0, Tc.grain - GRAIN_PER_FORCE * (force + 1));
        emit(EV_GRIND, Tc.grain, force);
        break;
    case TGT_GEM:
        if (!P.gemPlaced || P.loc != LOC_BENCH) { emit(EV_PROCESS_WARNING, OP_STRIKE, 10); break; }
        s.lastStrikeTick = s.tick;
        if (force == 0) P.gemSet = (int32_t)mini(1000, P.gemSet + GEM_STEP);
        else if (force == 1) { P.gemSet = (int32_t)mini(1000, P.gemSet + GEM_STEP); emit(EV_GEM_STRESS, force); }
        else { emit(EV_GEM_CRACK); addCrack(CRACK_FAIL); }
        emit(EV_GEM_STRIKE, force, P.gemSet);
        break;
    case TGT_BUCKLE:
        if (!L.assembled) { emit(EV_PROCESS_WARNING, OP_STRIKE, 11); break; }
        s.lastStrikeTick = s.tick;
        s.buckleFixed = 1;
        emit(EV_BUCKLE_FIX, force);
        break;
    case TGT_BOTTLE:
        if (!P.present || P.form != FORM_BOTTLE || P.loc != LOC_BENCH || (s.recipe.flags & RF_BOTTLE_FULL)) { emit(EV_PROCESS_WARNING, OP_STRIKE, 12); break; }
        s.lastStrikeTick = s.tick;
        commit();
        P.form = FORM_SHARDS;
        P.cloudy = (s.recipe.flags & RF_BOTTLE_FULL) ? 1 : 0;
        emit(EV_BOTTLE_BREAK, P.cloudy);
        break;
    default: emit(EV_INVALID, OP_STRIKE, 1);
    }
}

void ForgeSim::apply(const Action& act) {
    if (s.finished) { emit(EV_INVALID, act.op, 98); return; }   // nada muda apos FINISH
    if (act.tick < s.tick) { emit(EV_INVALID, act.op, 99); return; }
    if (act.tick > MAX_TICKS) { emit(EV_INVALID, act.op, 97); return; }
    if (act.tick > s.tick) advanceTo(act.tick);
    if (s.recipe.profession != ARTIFICER) {
        if (act.op == OP_NOP) return;
        const auto* driver = professionDriver(s.recipe.profession);
        const int32_t first = professionFirstOp(s.recipe.profession);
        const bool valid = act.op == OP_FINISH || (act.op >= first && act.op < first + 100);
        if (s.finished || !driver || !valid || !driver->apply(*this, act)) emit(EV_INVALID, act.op, 1);
        return;
    }

    applyBase(act);
}

void ForgeSim::applyBase(const Action& act) {
    PieceState& P = s.piece;
    TorchState& Tc = s.torch;
    LeatherState& L = s.leather;
    AnimState& A = s.anim;
    const uint16_t fl = s.recipe.flags;
    const int32_t a = act.a, b = act.b, c = act.c;

    switch (act.op) {
    case OP_NOP: break;

    case OP_CHARCOAL_ADD: {
        if (a < 0 || a >= FIRE_COUNT) { emit(EV_INVALID, act.op, 1); break; }
        if (s.charcoalLeft <= 0) { emit(EV_NO_CHARCOAL, a); break; }
        --s.charcoalLeft;
        commit();
        s.fire[a].fuel += FIRE_C[a].shovelMg;
        if (a == FIRE_FORGE) s.hearth.AddCoal();
        emit(EV_CHARCOAL_ADD, a, (int32_t)(s.fire[a].fuel / 1000));
        if (a == FIRE_FORGE && !s.fire[a].lit && s.hearth.HasCoal()) {
            s.fire[a].lit = 1;
            emit(EV_IGNITE, a);
        }
        break;
    }
    case OP_IGNITE: {
        if (a < 0 || a >= FIRE_COUNT) { emit(EV_INVALID, act.op, 1); break; }
        FireState& F = s.fire[a];
        if (F.lit) break;
        if (F.fuel < FUEL_MIN_IGNITE || (a == FIRE_FORGE && !s.hearth.HasCoal())) {
            emit(EV_IGNITE_FAILED, a, (int32_t)(F.fuel / 1000));
            break;
        }
        F.lit = 1;
        F.ember = maxi(F.ember, Q(EMBER_IGNITE));
        emit(EV_IGNITE, a);
        break;
    }
    case OP_BELLOWS: {
        if (a == FIRE_SMELTER) {
            if (s.fire[FIRE_SMELTER].lit) {
                s.smelterAir = (int32_t)mini(1000000, s.smelterAir + 280000);
                s.smelterTemperature = (int32_t)mini(1000000, s.smelterTemperature + 25000);
                emit(EV_BELLOWS, ember(FIRE_SMELTER));
            }
            break;
        }
        if (s.fire[FIRE_FORGE].lit && s.hearth.PumpBellows()) emit(EV_BELLOWS, ember(FIRE_FORGE));
        break;
    }
    case OP_BELLOWS_BEGIN: {
        if (s.fire[FIRE_FORGE].lit && s.hearth.SetBellowsPulling(true)) emit(EV_BELLOWS, ember(FIRE_FORGE));
        break;
    }
    case OP_BELLOWS_END: {
        s.hearth.SetBellowsPulling(false);
        break;
    }
    case OP_GRAB: {
        if (s.heldObj) { emit(EV_PROCESS_WARNING, act.op, 2); break; }
        int32_t tool = b == TOOL_TONGS ? TOOL_TONGS : TOOL_HAND;
        if (a == OBJ_PIECE) {
            if (!P.present || P.loc == LOC_HELD || P.loc == LOC_MOLD || P.loc == LOC_ANIMARIUM ||
                (P.loc == LOC_SMELTER && P.meltFrac > 0)) { emit(EV_PROCESS_WARNING, act.op, 3); break; }
            if (tool == TOOL_HAND && qint(P.T) > HAND_SAFE_T) { emit(EV_PROCESS_WARNING, act.op, 3); break; }
            if (P.loc == LOC_BUCKET && s.submerged) { emit(EV_PROCESS_WARNING, act.op, 3); break; }
            cancelHammer();
            resetViseContact();
            commit();
            int32_t from = P.loc;
            if (from == LOC_FORGE || from == LOC_SMELTER) {
                emit(EV_METAL_HEATED, qint(P.peakT), colorBand(qint(P.peakT)), from == LOC_FORGE ? FIRE_FORGE : FIRE_SMELTER);
            }
            P.loc = LOC_HELD; P.holder = (uint8_t)tool;
            s.heldObj = OBJ_PIECE; s.heldTool = (uint8_t)tool;
            emit(EV_GRAB, a, tool, from);
            if (tool == TOOL_HAND && P.form == FORM_SHARDS) emit(EV_HAND_CUT);
        } else if (a == OBJ_TORCH) {
            if (!Tc.present || Tc.loc == LOC_HELD) { emit(EV_PROCESS_WARNING, act.op, 3); break; }
            int32_t from = Tc.loc;
            if (from == LOC_FORGE) emit(EV_TORCH_PASS, Tc.passTicks, qint(Tc.maxEmber), Tc.consumed);
            Tc.loc = LOC_HELD;
            s.heldObj = OBJ_TORCH; s.heldTool = (uint8_t)tool;
            emit(EV_GRAB, a, tool, from);
        } else {
            emit(EV_INVALID, act.op, 1);
        }
        break;
    }
    case OP_PLACE: {
        if (!s.heldObj) { emit(EV_PROCESS_WARNING, act.op, 4); break; }
        if (s.heldObj == OBJ_TORCH) {
            if (a != LOC_FORGE && a != LOC_BENCH) { emit(EV_PROCESS_WARNING, act.op, 5); break; }
            Tc.loc = (uint8_t)a;
            if (a == LOC_FORGE) { Tc.passTicks = 0; Tc.maxEmber = s.fire[FIRE_FORGE].ember; }
            s.heldObj = 0;
            emit(EV_PLACE, OBJ_TORCH, a, 0);
            break;
        }
        // peca
        if (a != LOC_FORGE && a != LOC_SMELTER && a != LOC_ANVIL && a != LOC_BENCH &&
            a != LOC_BUCKET && a != LOC_ANIMARIUM && a != LOC_BOX) { emit(EV_PROCESS_WARNING, act.op, 5); break; }
        int32_t T = qint(P.T);
        if ((a == LOC_FORGE || a == LOC_SMELTER) && s.heldTool == TOOL_HAND) {
            const int32_t contactT = (int32_t)maxi(T, fireT(a == LOC_FORGE ? FIRE_FORGE : FIRE_SMELTER));
            if (contactT > HAND_SAFE_T) { emit(EV_PROCESS_WARNING, act.op, 5); break; }
        }
        if (a == LOC_SMELTER && P.form == FORM_BOTTLE) { emit(EV_PROCESS_WARNING, act.op, 6); break; }
        if (a == LOC_ANIMARIUM && (s.recipe.metal != METAL_GLASS || P.form != FORM_WORK || shapeMin() < 1000 || s.heldTool != TOOL_TONGS)) { emit(EV_PROCESS_WARNING, act.op, 6); break; }
        P.loc = (uint8_t)a;
        s.heldObj = 0;
        emit(EV_PLACE, OBJ_PIECE, a, T);
        if (a == LOC_FORGE || a == LOC_SMELTER) {
            P.wasInFire = 1; P.peakT = P.T; P.fireLoc = (uint8_t)a;
        } else if (a == LOC_ANVIL) {
            if (P.form == FORM_INGOT || P.form == FORM_CAST) P.form = FORM_WORK;
            if (P.wasInFire && T >= METAL_C[s.recipe.metal].workMin) {
                ++P.cycles;
                emit(EV_REHEAT_CYCLE, P.cycles, T);
            }
            P.wasInFire = 0;
            pickActiveZone();
        } else if (a == LOC_BUCKET) {
            s.quenchProgress = 0;
            s.quenchDips = 0;
            s.quenchEntryT = T;
        } else if (a == LOC_ANIMARIUM) {
            A.vesselIn = 1;
            emit(EV_VESSEL_INSERT, T, shapeMin());
            if (T > VESSEL_SEAT_MAX_T && !A.cracked) { A.cracked = 1; emit(EV_VESSEL_CRACK, 0); }
        }
        break;
    }
    case OP_RELEASE: {
        if (!s.heldObj) { emit(EV_PROCESS_WARNING, act.op, 4); break; }
        if (s.heldObj == OBJ_PIECE) P.loc = LOC_BENCH; else Tc.loc = LOC_BENCH;
        emit(EV_PLACE, s.heldObj, LOC_BENCH, qint(P.T));
        s.heldObj = 0;
        break;
    }
    case OP_STRIKE:
        if (c == TGT_PIECE) { emit(EV_PROCESS_WARNING, act.op, 7); break; }
        strikeTarget(a, (int32_t)clampi(b, 0, 2), c);
        break;
    case OP_HAMMER_BEGIN:
        if (s.charging || c < TGT_PIECE || c > TGT_BOTTLE ||
            (c == TGT_PIECE && (!P.present || P.loc != LOC_ANVIL))) {
            emit(EV_PROCESS_WARNING, act.op, 7);
            break;
        }
        s.charging = 1;
        s.hammerDirection = 1;
        s.hammerCharge = 50000;
        s.hammerTarget = (uint8_t)c;
        break;
    case OP_HAMMER_RELEASE:
        releaseHammer(a, b, c);
        break;
    case OP_HAMMER_CANCEL:
        cancelHammer();
        break;
    case OP_QUENCH_BEGIN:
        if (!P.present || P.loc != LOC_BUCKET || s.submerged) {
            emit(EV_PROCESS_WARNING, act.op, 5);
            break;
        }
        s.submerged = 1;
        break;
    case OP_QUENCH_RELEASE:
        releaseQuench();
        break;
    case OP_VISE_SAMPLE:
        if (s.lastViseTick == s.tick || P.loc != LOC_BENCH || !P.present ||
            a < -1000 || a > 1000 || b < -1000 || b > 1000 || c < 0 || c > 3) {
            emit(EV_PROCESS_WARNING, act.op, 5);
            break;
        }
        sampleVise(a, b, c);
        break;
    case OP_VISE_CANCEL:
        resetViseContact();
        break;
    case OP_POUR: {
        if (a < 0 || a >= MOLD_COUNT) { emit(EV_PROCESS_WARNING, act.op, 13); break; }
        if (!P.present || P.loc != LOC_SMELTER || P.meltFrac <= 0) {
            emit(EV_PROCESS_WARNING, act.op, 13);
            break;
        }
        const MoldId expected = (fl & RF_DELICATE) ? MOLD_JEWEL : MOLD_GENERAL;
        if (a != expected) { emit(EV_PROCESS_WARNING, act.op, 32); break; }
        if (s.moldLoc[a] != LOC_BENCH) { emit(EV_POUR_NO_MOLD, a); break; }
        int32_t mf = qint(P.meltFrac);
        emit(EV_POUR, a, mf, qint(P.T));
        if (mf < 1000) {
            emit(EV_POUR_PARTIAL, mf);
            P.deform += 1000 - mf;
        }
        P.loc = LOC_MOLD; P.form = FORM_CAST; P.moldId = (uint8_t)a;
        P.solid = 0; P.solidTicks = 0; P.meltFrac = 0; P.wasInFire = 0;
        break;
    }
    case OP_DEMOLD: {
        if (a != TOOL_HAND && a != TOOL_TONGS) { emit(EV_PROCESS_WARNING, act.op, 14); break; }
        if (!P.present || P.loc != LOC_MOLD || s.heldObj) { emit(EV_PROCESS_WARNING, act.op, 14); break; }
        int32_t tool = a == TOOL_TONGS ? TOOL_TONGS : TOOL_HAND;
        if (tool == TOOL_HAND && qint(P.T) > HAND_SAFE_T) { emit(EV_PROCESS_WARNING, act.op, 14); break; }
        int32_t sol = qint(P.solid), result = 0;
        if (sol < DEMOLD_EARLY_SOLID) { result = 1; P.deform += DEFORM_DEMOLD_EARLY; }
        else if (sol >= 1000 && P.solidTicks > STICK_TICKS) { result = 2; addCrack(1); }
        emit(EV_DEMOLD, sol, P.solidTicks, result);
        P.loc = LOC_HELD; P.holder = (uint8_t)tool; P.form = FORM_WORK;
        s.heldObj = OBJ_PIECE; s.heldTool = (uint8_t)tool;
        break;
    }
    case OP_MOLD_MOVE: {
        if (a < 0 || a >= MOLD_COUNT || (b != LOC_BENCH && b != LOC_SHELF)) { emit(EV_INVALID, act.op, 1); break; }
        if (b == LOC_SHELF && P.loc == LOC_MOLD && P.moldId == a) { emit(EV_PROCESS_WARNING, act.op, 15); break; }
        s.moldLoc[a] = (uint8_t)b;
        emit(EV_MOLD_MOVE, a, b);
        break;
    }
    case OP_MOLD_CHECK: {
        if (a < 0 || a >= MOLD_COUNT || s.moldLoc[a] != LOC_BENCH || !P.present || P.loc != LOC_BENCH) { emit(EV_PROCESS_WARNING, act.op, 16); break; }
        s.checkedMold = 1;
        emit(EV_MOLD_CHECK, a, shapeMin(), P.deform);
        break;
    }
    case OP_CUT_BEGIN: {
        if (!L.present || L.cutting || L.cutDone || s.moldLoc[MOLD_BACKPACK] != LOC_BENCH) { emit(EV_PROCESS_WARNING, act.op, 17); break; }
        commit();
        L.cutting = 1;
        L.moldOk = s.moldLoc[MOLD_BACKPACK] == LOC_BENCH ? 1 : 0;
        L.x = (int32_t)clampi(a, -100000, 100000); L.y = (int32_t)clampi(b, -100000, 100000);
        L.traceTick = -1;
        emit(EV_CUT_BEGIN, L.moldOk);
        break;
    }
    case OP_TRACE: traceSample(a, b); break;
    case OP_CUT_END: {
        if (!L.cutting) { emit(EV_PROCESS_WARNING, act.op, 18); break; }
        L.cutting = 0; L.cutDone = 1;
        int32_t n = 0;
        for (int i = 0; i < CUT_SAMPLES; ++i) n += (int32_t)((L.covered >> i) & 1u);
        L.coverage = L.moldOk ? (int32_t)qdiv((int64_t)n * 1000, CUT_SAMPLES) : 0;
        emit(EV_CUT, L.coverage, L.moldOk, L.off);
        break;
    }
    case OP_STRETCH: {
        if (!L.present || !L.cutDone || a < 0 || a > 3) { emit(EV_PROCESS_WARNING, act.op, 19); break; }
        ++L.stretch[a];
        emit(EV_STRETCH, a, L.stretch[a]);
        if (!L.stretched) {
            bool all = true;
            for (int i = 0; i < 4; ++i) all = all && L.stretch[i] >= STRETCH_PULLS;
            if (all) { L.stretched = 1; emit(EV_STRETCH_DONE); }
        }
        break;
    }
    case OP_STITCH: {
        if (!L.present || !L.stretched || a < 0 || a >= STITCH_PARTS || b < 0 || b > 31) { emit(EV_PROCESS_WARNING, act.op, 20); break; }
        uint32_t bit = 1u << b;
        if (L.stitchMask[a] & bit) { emit(EV_PROCESS_WARNING, act.op, 20); break; }
        L.stitchMask[a] |= bit;
        emit(EV_STITCH_EDGE, a, b, L.stretched);
        break;
    }
    case OP_POLISH: {
        if (!P.present || P.loc != LOC_BENCH) { emit(EV_PROCESS_WARNING, act.op, 21); break; }
        P.polish = (int32_t)mini(1000, P.polish + POLISH_STEP);
        emit(EV_POLISH, P.polish);
        break;
    }
    case OP_DEBURR: {
        if (!P.present || P.loc != LOC_BENCH) { emit(EV_PROCESS_WARNING, act.op, 21); break; }
        P.deburred = 1;
        emit(EV_DEBURR);
        break;
    }
    case OP_GEM_PLACE: {
        if (!(fl & RF_GEM) || !P.present || P.loc != LOC_BENCH || P.gemPlaced || !P.deburred || shapeMin() < 1000) { emit(EV_PROCESS_WARNING, act.op, 22); break; }
        P.gemPlaced = 1;
        emit(EV_GEM_PLACE);
        break;
    }
    case OP_VALVE: {
        if (a < 0 || a >= VALVE_COUNT) { emit(EV_INVALID, act.op, 1); break; }
        if (s.recipe.metal != METAL_GLASS || !A.vesselIn || A.sealed ||
            (a != VALVE_CALICE && !A.seated) ||
            (a == VALVE_CALICE && A.conj && (b < SEAT_MIN || b > SEAT_MAX)) ||
            (a == VALVE_ZENITE && b >= ZENITE_OPEN && (!A.conj || A.stabRun < SEAL_TICKS))) {
            emit(EV_PROCESS_WARNING, act.op, 23);
            break;
        }
        int32_t pos = (int32_t)clampi(b, 0, 1000);
        A.valve[a] = pos;
        emit(EV_VALVE, a, pos);
        if (a == VALVE_CALICE) {
            uint8_t seated = (pos >= SEAT_MIN && pos <= SEAT_MAX) ? 1 : 0;
            if (seated && !A.seated) emit(EV_VESSEL_SEATED, pos);
            A.seated = seated;
        } else if (a == VALVE_ZENITE && pos >= ZENITE_OPEN) {
            A.sealed = 1; A.conj = 0;
            int32_t avg = A.conjTicks ? (int32_t)qdiv(A.stabSum, (int64_t)A.conjTicks * QONE) : 0;
            emit(EV_SEALED, avg, A.conjTicks, qint(s.fire[FIRE_ANIMARIUM].emberMinLit));
        }
        break;
    }
    case OP_SALT_INSERT: {
        if (a < 0 || a >= SALT_COUNT || !A.seated || A.sealed) { emit(EV_PROCESS_WARNING, act.op, 23); break; }
        if (s.saltsLeft[a] <= 0) { emit(EV_NO_SALT, a); break; }
        if (A.lastSaltTick == s.tick) { emit(EV_PROCESS_WARNING, act.op, 23); break; }
        commit();
        A.lastSaltTick = s.tick;
        --s.saltsLeft[a];
        ++A.salts[a];
        emit(EV_SALT_INSERT, a, A.salts[a]);
        break;
    }
    case OP_EMPTY: {
        if (!P.present || P.form != FORM_BOTTLE || !(s.recipe.flags & RF_BOTTLE_FULL)) { emit(EV_PROCESS_WARNING, act.op, 24); break; }
        commit();
        s.recipe.flags = (uint16_t)(s.recipe.flags & ~RF_BOTTLE_FULL);
        emit(EV_BOTTLE_EMPTY);
        break;
    }
    case OP_TURN: {
        if (!P.present || s.recipe.metal != METAL_GLASS || P.loc != LOC_HELD || P.holder != TOOL_TONGS || P.form != FORM_WORK) { emit(EV_PROCESS_WARNING, act.op, 25); break; }
        if (s.tick - s.lastStrikeTick < STRIKE_MIN_TICKS) { emit(EV_PROCESS_WARNING, act.op); break; }
        s.lastStrikeTick = s.tick;
        const MetalConst& M = METAL_C[METAL_GLASS];
        int32_t T = qint(P.T), result = 0;
        if (P.wasInFire && T >= M.workMin) { ++P.cycles; emit(EV_REHEAT_CYCLE, P.cycles, T); }
        P.wasInFire = 0;
        if (T < M.workMin) { result = 1; emit(EV_COLD_STRIKE, 0, T); addCrack(1); }
        else if (T > M.workMax) { result = 2; P.deform += DEFORM_OFF_PER_FORCE; }
        else if (P.shape[0] >= 1000) { result = 3; P.deform += DEFORM_OVER_PER_FORCE; }
        else P.shape[0] = (int32_t)mini(1000, P.shape[0] + qdiv(1000, s.recipe.work));
        emit(EV_TURN, T, result, P.shape[0]);
        break;
    }
    case OP_FIT_HANDLE: {
        if (!P.present || P.loc != LOC_BENCH || P.handleFitted || !s.quenchDips || !s.checkedMold || shapeMin() < 1000) { emit(EV_PROCESS_WARNING, act.op, 26); break; }
        P.handleFitted = 1;
        emit(EV_FIT_HANDLE, qint(P.T));
        if (qint(P.T) > HANDLE_SAFE_T) emit(EV_HANDLE_SCORCHED, qint(P.T));
        break;
    }
    case OP_PREP_HANDLE: {
        if (!Tc.present || Tc.handlePrepared) { emit(EV_PROCESS_WARNING, act.op, 27); break; }
        commit();
        Tc.handlePrepared = 1;
        emit(EV_HANDLE_PREPARED);
        break;
    }
    case OP_APPLY_POWDER: {
        if (!Tc.present || !Tc.handlePrepared || Tc.grain >= 1000 || Tc.powder) { emit(EV_PROCESS_WARNING, act.op, 28); break; }
        Tc.powder = 1;
        emit(EV_POWDER, Tc.grain, Tc.handlePrepared);
        break;
    }
    case OP_ASSEMBLE: {
        if (!L.present || !L.stretched || L.assembled) { emit(EV_PROCESS_WARNING, act.op, 29); break; }
        if (s.recipe.profession == ARTIFICER &&
            (!L.stitchMask[0] || !L.stitchMask[1] || !L.stitchMask[2] || !L.stitchMask[3])) {
            emit(EV_PROCESS_WARNING, act.op, 29);
            break;
        }
        bool buckle = P.present && P.loc == LOC_BENCH && P.form == FORM_WORK && qint(P.T) <= HAND_SAFE_T;
        if (!buckle) { emit(EV_PROCESS_WARNING, act.op, 29); break; }
        L.assembled = 1;
        emit(EV_ASSEMBLE, buckle ? 1 : 0);
        break;
    }
    case OP_HARVEST: {
        if (!A.sealed || A.harvested) { emit(EV_PROCESS_WARNING, act.op, 30); break; }
        A.harvested = 1;
        int32_t n = (int32_t)mini(A.salts[SALT_FIRE], mini(A.salts[SALT_FROST], A.salts[SALT_VOID]));
        A.rewarded = (uint8_t)mini(n, s.recipe.rankTier);
        emit(EV_HARVEST, n, A.rewarded);
        break;
    }
    case OP_CUT_SHAFTS: {
        if ((fl & (RF_THIN | RF_COLD_WORK)) != (RF_THIN | RF_COLD_WORK)) { emit(EV_PROCESS_WARNING, act.op, 31); break; }
        if (s.shaftsCut) { emit(EV_PROCESS_WARNING, act.op, 31); break; }
        commit();
        s.shaftsCut = 1;
        emit(EV_SHAFTS_CUT, s.shaftsCut);
        break;
    }
    case OP_ATTACH_HEADS: {
        if ((fl & (RF_THIN | RF_COLD_WORK)) != (RF_THIN | RF_COLD_WORK)) { emit(EV_PROCESS_WARNING, act.op, 31); break; }
        if (!P.present || P.loc != LOC_BENCH || P.form != FORM_WORK) { emit(EV_PROCESS_WARNING, act.op, 31); break; }
        if (!s.shaftsCut || shapeMin() < 1000) { emit(EV_PROCESS_WARNING, act.op, 31); break; }
        s.headsAttached = 1;
        emit(EV_HEADS_ATTACHED, s.shaftsCut ? 1 : 0, shapeMin(), qint(P.T));
        break;
    }
    case OP_FINISH: {
        s.finished = 1;
        emit(EV_FINISH);
        break;
    }
    default: emit(EV_INVALID, act.op, 0);
    }
}

void ForgeSim::cancelHammer() {
    s.charging = 0;
    s.hammerCharge = 0;
    s.hammerDirection = 0;
    s.hammerTarget = 0;
}

void ForgeSim::releaseHammer(int32_t x, int32_t y, int32_t target) {
    const bool valid = s.charging && target == s.hammerTarget &&
        x >= -1000 && x <= 1000 && y >= -1000 && y <= 1000;
    const int32_t charge = s.hammerCharge;
    cancelHammer();
    if (!valid) { emit(EV_PROCESS_WARNING, OP_HAMMER_RELEASE, 7); return; }
    if (target != TGT_PIECE) {
        strikeTarget(0, charge < 480000 ? 0 : charge <= 780000 ? 1 : 2, target);
        return;
    }
    if (!s.piece.present || s.piece.loc != LOC_ANVIL) {
        emit(EV_PROCESS_WARNING, OP_HAMMER_RELEASE, 7);
        return;
    }
    const int32_t zone = s.piece.activeZone;
    const int32_t dx = x - s.targetX;
    const int32_t dy = y - s.targetY;
    const int32_t width = 320 + 20 * (s.recipe.rankTier - 1) - 20 * s.recipe.metal;
    const int32_t zoneCenter = zone * ZONE_WIDTH_MM;
    if (!(s.recipe.flags & RF_COLD_WORK) && pieceT() < METAL_C[s.recipe.metal].workMin) {
        strikeTarget(zoneCenter, 0, target);
    } else if (dx * dx + dy * dy > width * width) {
        s.piece.deform += DEFORM_OFF_PER_FORCE;
        emit(EV_OFF_STRIKE, zone, zone);
        emit(EV_STRIKE, zone, pieceT(), 2 << 8);
    } else if (charge < 480000) {
        ++s.piece.deform;
        emit(EV_HAMMER_WEAK, zone, charge);
    } else if (charge > 780000) {
        s.piece.deform += DEFORM_OFF_PER_FORCE * 2;
        emit(EV_HAMMER_HARD, zone, charge);
    } else {
        strikeTarget(zoneCenter, 0, target);
    }
}

void ForgeSim::releaseQuench() {
    if (!s.submerged) { emit(EV_PROCESS_WARNING, OP_QUENCH_RELEASE, 5); return; }
    s.submerged = 0;
    ++s.quenchDips;
    const int32_t width = (int32_t)clampi(
        170000 + 35000 * (s.recipe.rankTier - 1) - 39000 * s.recipe.metal, 80000, 320000);
    const int32_t low = (int32_t)clampi(820000 - width / 2, 620000, 880000);
    const int32_t high = (int32_t)clampi(820000 + width / 2, low + 80000, 960000);
    const bool fragile = s.recipe.metal == METAL_GLASS ||
        (s.recipe.flags & (RF_THIN | RF_DELICATE)) || s.piece.gemPlaced;
    const bool cracked = fragile || s.quenchProgress > high ||
        (s.quenchProgress < low && s.quenchDips >= 3);
    if (cracked) addCrack(CRACK_FAIL);
    if (!cracked && s.quenchProgress < low) {
        emit(EV_QUENCH_SHORT, s.quenchProgress, s.quenchDips);
        return;
    }
    emit(EV_QUENCH, s.quenchEntryT, cracked, s.recipe.metal);
}

namespace {

// Ângulo em milésimos de volta. Aproximação por octante no domínio inteiro.
int32_t viseAngle(int32_t x, int32_t y) {
    const auto ax = absi(x);
    const auto ay = absi(y);
    const auto major = maxi(ax, ay);
    if (!major) return 0;
    const auto ratio = qdiv(1000 * mini(ax, ay), major);
    const auto octant = qdiv(ratio * (159 - qdiv(34 * ratio, 1000)), 1000);
    const int32_t quadrant = (int32_t)(ax >= ay ? octant : 250 - octant);
    if (x < 0) return y < 0 ? 500 + quadrant : 500 - quadrant;
    return y < 0 ? 1000 - quadrant : quadrant;
}

int32_t viseRotation(int32_t x, int32_t y, int32_t prevX, int32_t prevY) {
    const int32_t diff = (int32_t)absi(viseAngle(x, y) - viseAngle(prevX, prevY));
    return diff > 500 ? 1000 - diff : diff;
}

constexpr int32_t square(int32_t x) { return x * x; }
constexpr int32_t kPinX[] = {-420, 0, 420};
constexpr int32_t kPinY[] = {110, -110, 110};

}  // namespace

ViseGesture ForgeSim::viseGesture() const {
    if (s.recipe.flags & RF_LEATHER) {
        constexpr ViseGesture steps[] = {VISE_WRAP, VISE_TENSION};
        return s.viseStep < 2 ? steps[s.viseStep] : VISE_DONE;
    }
    if (s.recipe.flags & RF_DELICATE) {
        constexpr ViseGesture steps[] = {VISE_TRACE_RIM, VISE_SHARPEN};
        return s.viseStep < 2 ? steps[s.viseStep] : VISE_DONE;
    }
    if (s.recipe.flags & RF_COLD_WORK) return s.viseStep == 0 ? VISE_GRIND_WHEEL : VISE_DONE;
    constexpr ViseGesture steps[] = {VISE_TWIST, VISE_RIVET, VISE_GRIND_WHEEL};
    return s.viseStep < 3 ? steps[s.viseStep] : VISE_DONE;
}

void ForgeSim::resetViseContact() {
    s.viseContact = 0;
    s.viseTracking = 0;
}

void ForgeSim::warnVise(ViseGesture gesture, int32_t reason) {
    if (s.tick - s.viseLastWarning < 11) return;
    s.viseLastWarning = s.tick;
    emit(EV_VISE_WARNING, gesture, reason);
}

void ForgeSim::advanceVise(ViseGesture gesture) {
    ++s.viseStep;
    s.viseReps = 0;
    s.viseTravel = 0;
    s.visePhase = 0;
    s.viseDirection = 1;
    s.viseStationaryTicks = 0;
    resetViseContact();
    emit(EV_VISE_STEP, gesture, s.viseStep);
}

void ForgeSim::tickVise() {
    s.wheelSpeed = (int32_t)maxi(0, s.wheelSpeed - (s.viseContact ? 25 : 13));
    if (!s.viseContact) s.viseStationaryTicks = (int32_t)maxi(0, s.viseStationaryTicks - 2);
    if (s.piece.loc == LOC_BENCH && viseGesture() == VISE_RIVET) {
        s.visePhase += 25 + s.recipe.metal * 2;
        if (s.visePhase >= 1080) s.visePhase = 0;
    }
}

void ForgeSim::sampleVise(int32_t x, int32_t y, int32_t flags) {
    const ViseGesture gesture = viseGesture();
    const bool continuous = s.lastViseTick == s.tick - 1;
    const bool wasDown = s.viseContact && continuous;
    if (!continuous) resetViseContact();
    const bool down = (flags & 1) != 0;
    const bool press = down && !wasDown;
    const bool release = !down && wasDown;
    const int32_t dx = x - s.viseX;
    const int32_t dy = y - s.viseY;
    const int32_t movement = (int32_t)absi(dx);
    const int32_t radiusSq = square(x) + square(y);
    const int32_t tolerance = 240 + 12 * (s.recipe.rankTier - 1) - 12 * s.recipe.metal;
    int32_t goal = 0;

    switch (gesture) {
    case VISE_TWIST:
    case VISE_TRACE_RIM: {
        const bool rim = gesture == VISE_TRACE_RIM;
        const int32_t rimTolerance = tolerance * 7 / 4;
        const bool onPath = rim
            ? radiusSq >= square((int32_t)maxi(0, 630 - rimTolerance)) &&
              radiusSq <= square(630 + rimTolerance)
            : radiusSq >= square(70) && radiusSq <= square(1250);
        if (down && onPath && wasDown && s.viseTracking) {
            const int32_t angleDelta = viseRotation(x, y, s.viseX, s.viseY);
            if (angleDelta <= 250) s.viseTravel += angleDelta;
            else warnVise(gesture, 2);
        } else if (rim && down && s.viseTracking && !onPath) {
            warnVise(gesture, 1);
        }
        s.viseTracking = down && onPath;
        goal = rim ? 940 : 2760;
        break;
    }
    case VISE_WRAP:
        if (down && absi(x) <= 400 + tolerance * 165 / 100) {
            if (y * s.viseDirection >= 248) {
                if (absi(dy) > 900 && wasDown) warnVise(gesture, 2);
                else {
                    s.viseDirection = -s.viseDirection;
                    if (++s.viseReps >= 3) { advanceVise(gesture); }
                }
            }
        } else if (down) warnVise(gesture, 1);
        break;
    case VISE_SHARPEN: {
        const bool onEdge = absi(y) <= tolerance * 135 / 100;
        if (down && onEdge && wasDown && s.viseTracking) {
            // Projeção no gume horizontal de ±650 milésimos.
            const int32_t projected = (int32_t)qdiv(1000 * movement, 650);
            if (projected > 325) warnVise(gesture, 2);
            else if (projected >= 7) {
                const int32_t pace = (int32_t)clampi(1000 - (projected - 190) * 25 / 4, 200, 1000);
                s.viseTravel += (int32_t)qdiv(projected * pace, 1000);
            }
        } else if (down && wasDown && absi(y) > tolerance * 185 / 100 && movement > 12) {
            warnVise(gesture, 1);
        }
        s.viseTracking = down && onEdge;
        goal = 7050;
        break;
    }
    case VISE_RIVET:
        if (press && square(x - kPinX[s.viseReps]) + square(y - kPinY[s.viseReps]) <=
                     square(tolerance * 155 / 100)) {
            if (s.visePhase >= 560 && s.visePhase <= 840) {
                s.visePhase = 80;
                if (++s.viseReps >= 3) { advanceVise(gesture); }
            } else warnVise(gesture, 3);
        }
        break;
    case VISE_TENSION: {
        constexpr int32_t origin = -430, target = 430;
        const int32_t projection = (int32_t)qdiv((x - origin) * 1000, target - origin);
        if (press) {
            s.viseTracking = square(x - origin) + square(y) <= square(tolerance * 175 / 100);
            s.visePhase = 0;
        } else if (down && s.viseTracking) {
            s.visePhase = (int32_t)clampi(projection, 0, 1350);
            if (projection > 1280) {
                s.viseTracking = 0;
                s.visePhase = 0;
                warnVise(gesture, 4);
            }
        } else if (release && s.viseTracking) {
            const int32_t radius = tolerance * (projection >= 800 && projection <= 1220 ? 165 : 125) / 100;
            if (square(x - target) + square(y) <= square(radius)) advanceVise(gesture);
            else warnVise(gesture, 1);
            s.viseTracking = 0;
            s.visePhase = 0;
        }
        break;
    }
    case VISE_GRIND_WHEEL:
        if (flags & 2) s.wheelSpeed = (int32_t)mini(1000, s.wheelSpeed + 90);
        if (down && s.wheelSpeed < 160) warnVise(gesture, 5);
        else if (down && wasDown) {
            if (movement < 5 && s.wheelSpeed > 220) ++s.viseStationaryTicks;
            else s.viseStationaryTicks = (int32_t)maxi(0, s.viseStationaryTicks - 2);
            if (s.viseStationaryTicks >= 27) warnVise(gesture, 6);
            else if (movement > 340) warnVise(gesture, 2);
            else {
                const int32_t bonus = movement < 5 ? 120 :
                    (int32_t)clampi(1000 - (movement - 180) * 25 / 4, 250, 1000);
                s.viseTravel += (int32_t)qdiv((int64_t)movement * 145 * s.wheelSpeed * bonus, 100000000);
            }
        }
        goal = 5850;
        break;
    case VISE_DONE: break;
    }
    if (goal > 0 && s.viseTravel >= goal) {
        if (gesture == VISE_SHARPEN || gesture == VISE_GRIND_WHEEL) {
            s.piece.polish = 1000;
            emit(EV_POLISH, s.piece.polish);
        }
        advanceVise(gesture);
    }
    s.lastViseTick = s.tick;
    s.viseContact = down;
    s.viseX = x;
    s.viseY = y;
}

void ForgeSim::stepGestures() {
    if (s.charging) {
        const int32_t delta = 37000 + 3000 * s.recipe.metal;
        s.hammerCharge += s.hammerDirection ? delta : -delta;
        if (s.hammerCharge >= 1000000) {
            s.hammerCharge = 1000000;
            s.hammerDirection = 0;
        } else if (s.hammerCharge <= 0) {
            s.hammerCharge = 0;
            s.hammerDirection = 1;
        }
    }
    if (s.submerged) {
        s.quenchProgress = (int32_t)mini(1150000, s.quenchProgress + 15000 + 1250 * s.recipe.metal);
    }
    tickVise();
}

void ForgeSim::stepForge() {
    FireState& F = s.fire[FIRE_FORGE];
    const bool wasHeated = s.hearth.IsHeated();
    s.hearth.Step();
    const auto heat = s.hearth.Temperature();
    const q_t intensity = clampi(qdiv((int64_t)(heat - 200000) * Q(1000), 650000), 0, Q(1000));
    F.T = Q(T_AMB) + qdiv((FIRE_C[FIRE_FORGE].tMax - T_AMB) * intensity, 1000);
    F.ember = F.lit ? intensity : 0;
    if (F.lit) {
        F.fuel = qdiv((int64_t)s.hearth.CoalFuel() * 200000, 1000000);
        if (!s.hearth.HasCoal()) {
            F.lit = 0;
            emit(EV_FIRE_OUT, FIRE_FORGE);
        }
    }
    if (!wasHeated && s.hearth.IsHeated()) emit(EV_FORGE_HEATED);
    if (s.hearth.Overheating() && !s.forgeOverheat) emit(EV_FORGE_OVERHEAT);
    s.forgeOverheat = s.hearth.Overheating();
    if (s.hearth.CoalLowWarning()) emit(EV_COAL_LOW);
}

void ForgeSim::stepFire(int f) {
    FireState& F = s.fire[f];
    const FireConst& C = FIRE_C[f];
    AnimState& A = s.anim;
    // consumo
    if (F.lit && F.fuel > 0) {
        int64_t rate = C.b0 + qdiv(C.b1 * F.ember, Q(1000));
        if (f == FIRE_ANIMARIUM) rate += qdiv(ANIM_IGNEA_BURN * A.valve[VALVE_IGNEA], 1000);
        int64_t burn = qdiv(rate * 50, 1000);
        F.fuel = maxi(0, F.fuel - burn);
    }
    // alvo de brasa
    q_t target = 0;
    if (F.lit && F.fuel > 0) {
        if (f == FIRE_SMELTER) target = Q(300) + qdiv(Q(700) * mini(F.fuel, SMELTER_FUEL_FULL), SMELTER_FUEL_FULL);
        else target = qdiv(Q(ANIM_EMBER_MAX) * mini(F.fuel, ANIM_FUEL_FULL), ANIM_FUEL_FULL);
    }
    F.ember += qmul(target - F.ember, F.lit ? C.kDecay : C.kDecay * 4);
    if (f == FIRE_ANIMARIUM && F.lit) F.ember -= qmul(Q(A.valve[VALVE_ALGENTE]), K_ALGENTE_COOL);
    F.ember = clampi(F.ember, 0, Q(1000));
    if (f == FIRE_SMELTER) {
        using artifice::v3::Mul;
        using artifice::v3::Clamp;
        using artifice::v3::kTick;
        s.smelterAir = Clamp(s.smelterAir - 11000, 0, 1000000);
        // O combustível existente do Artífice define a base. O sopro acrescenta
        // a dinâmica de ar da fundição de AetheriusForja sobre essa base.
        const int32_t ambient = 300000 + (int32_t)qdiv(F.ember * 620000, Q(1000));
        const int32_t gain = F.lit ? Mul(s.smelterAir, 240000) : 0;
        const int32_t loss = Mul(s.smelterTemperature - ambient, 55000);
        s.smelterTemperature = Clamp(s.smelterTemperature + Mul(gain - loss, kTick), 300000, 1000000);
        F.T = Q(T_AMB) + qdiv((int64_t)(s.smelterTemperature - 300000) * Q(C.tMax - T_AMB), 550000);
        F.T = mini(F.T, Q(C.tMax));
        if (F.lit && F.ember < Q(EMBER_OUT)) { F.lit = 0; emit(EV_FIRE_OUT, f); }
        return;
    }
    // temperatura do fogo
    q_t tT = Q(T_AMB) + qdiv((int64_t)(C.tMax - T_AMB) * F.ember, 1000);
    F.T += qmul(tT - F.T, C.kLag);
    if (F.lit && F.ember < Q(EMBER_OUT)) { F.lit = 0; emit(EV_FIRE_OUT, f); }
}

void ForgeSim::stepPiece() {
    PieceState& P = s.piece;
    if (!P.present) return;
    const int32_t metal = s.recipe.metal;
    const MetalConst& M = METAL_C[metal];
    const int64_t mass = (int64_t)s.recipe.massG * 1000;
    q_t env = Q(T_AMB), k = 0;
    switch (P.loc) {
    case LOC_FORGE: env = s.fire[FIRE_FORGE].T; k = K_FIRE; break;
    case LOC_SMELTER: env = s.fire[FIRE_SMELTER].T; k = K_FIRE; break;
    case LOC_ANVIL: k = K_AIR; break;
    case LOC_BUCKET: k = s.submerged ? K_WATER : K_AIR; break;
    case LOC_MOLD: k = K_MOLD; break;
    case LOC_BOX: k = 0; break;
    default: k = K_AIR; break;
    }
    if (k == K_AIR) P.T += qdiv(env - P.T, 1320);
    else if (k) P.T += qmul(env - P.T, kMass(k, mass));
    if (P.T > P.peakT) P.peakT = P.T;

    const q_t tMelt = Q(M.tMelt);
    if (P.loc == LOC_SMELTER) {
        q_t before = P.meltFrac;
        if (P.T > tMelt) P.meltFrac += qmul(P.T - tMelt, K_MELT);
        else if (P.meltFrac > 0) P.meltFrac -= qmul(tMelt - P.T, K_MELT);
        P.meltFrac = clampi(P.meltFrac, 0, Q(1000));
        if (P.meltFrac > 0 && (P.form == FORM_INGOT || P.form == FORM_SHARDS || P.form == FORM_WORK)) P.form = FORM_MOLTEN;
        if (P.meltFrac == 0 && P.form == FORM_MOLTEN) P.form = FORM_INGOT;
        if (before < Q(1000) && P.meltFrac >= Q(1000)) emit(EV_MELTED, qint(P.T));
    } else if (P.loc == LOC_MOLD) {
        q_t before = P.solid;
        if (P.T < tMelt) P.solid = mini(Q(1000), P.solid + qmul(tMelt - P.T, K_SOLID));
        if (P.solid >= Q(1000)) {
            if (before < Q(1000)) emit(EV_SOLIDIFIED, qint(P.T));
            ++P.solidTicks;
        }
    }
    // queima so no fogo: o ferro na fundicao (e o metal vertido no molde) nao queima (P4, §2.2 nota)
    bool burnApplies = P.loc == LOC_FORGE || (P.loc == LOC_SMELTER && metal != METAL_IRON);
    if (burnApplies && P.T > Q(M.tBurn)) {
        if (++P.burnTicks > M.burnTicks && !P.burnt) { P.burnt = 1; emit(EV_BURNT, qint(P.T)); }
    } else {
        P.burnTicks = 0;
    }
}

void ForgeSim::stepTorch() {
    TorchState& Tc = s.torch;
    if (!Tc.present || Tc.loc != LOC_FORGE) return;
    const FireState& F = s.fire[FIRE_FORGE];
    ++Tc.passTicks;
    if (F.ember > Tc.maxEmber) Tc.maxEmber = F.ember;
    if (!Tc.consumed && F.lit) {
        if (F.ember > Q(TORCH_EMBER_MAX)) { Tc.consumed = 1; emit(EV_TORCH_CONSUMED, 1); }
        else if (Tc.passTicks > TORCH_MAX_TICKS) { Tc.consumed = 1; emit(EV_TORCH_CONSUMED, 0); }
    }
}

void ForgeSim::stepAnimarium() {
    AnimState& A = s.anim;
    FireState& F = s.fire[FIRE_ANIMARIUM];
    if (!A.conj && !A.sealed && !A.decanted && A.vesselIn && A.seated && !A.cracked &&
        A.salts[0] > 0 && A.salts[1] > 0 && A.salts[2] > 0 &&
        (A.valve[VALVE_IGNEA] > 0 || A.valve[VALVE_ALGENTE] > 0 || A.valve[VALVE_UMBRAL] > 0)) {
        A.conj = 1;
        F.emberMinLit = F.ember;
        emit(EV_CONJ_START);
    }
    if (!A.conj) return;
    if (!F.lit) { A.conj = 0; A.decanted = 1; emit(EV_DECANT); return; }
    if (F.ember < F.emberMinLit) F.emberMinLit = F.ember;

    // alvos: heat -> Ignea*ember/400; cold -> Algente; bind -> Umbral (so com sal nulo)
    q_t heatT = qdiv(Q(A.valve[VALVE_IGNEA]) * qint(F.ember), ANIM_EMBER_MAX);
    q_t coldT = Q(A.valve[VALVE_ALGENTE]);
    q_t bindT = A.salts[SALT_VOID] > 0 ? Q(A.valve[VALVE_UMBRAL]) : 0;
    A.heat += qmul(heatT - A.heat, K_MIX);
    A.cold += qmul(coldT - A.cold, K_MIX);
    A.bind += qmul(bindT - A.bind, K_MIX);

    int32_t n = (int32_t)mini(A.salts[0], mini(A.salts[1], A.salts[2]));
    q_t minE = Q(MIN_ENERGY_PER_SALT * n);
    q_t e = absi(A.heat - A.cold) + absi(2 * A.bind - A.heat - A.cold);
    if (A.heat < minE) e += minE - A.heat;
    if (A.cold < minE) e += minE - A.cold;
    if (A.bind < minE) e += minE - A.bind;
    if (e < Q(E_OK)) A.stability += Q(STAB_UP);
    else A.stability -= mini(qdiv(Q(STAB_DOWN) * qint(e), E_OK), Q(STAB_DOWN_CAP));
    A.stability = clampi(A.stability, 0, Q(STAB_MAX));
    A.stabRun = A.stability >= Q(STAB_SEAL) ? A.stabRun + 1 : 0;
    A.stabSum += A.stability;
    ++A.conjTicks;
    if (A.heat - A.cold > Q(P_CRACK) && !A.cracked) {
        A.cracked = 1; A.conj = 0;
        emit(EV_VESSEL_CRACK, 1);
    }
}

void ForgeSim::step() {
    if (s.finished || s.tick >= MAX_TICKS) return;
    if (s.recipe.profession != ARTIFICER) {
        professionDriver(s.recipe.profession)->step(*this);
        ++s.tick;
        return;
    }
    stepBase();
    ++s.tick;
}

void ForgeSim::stepBase() {
    stepForge();
    stepFire(FIRE_SMELTER);
    stepFire(FIRE_ANIMARIUM);
    stepPiece();
    stepGestures();
    stepTorch();
    stepAnimarium();
}

void ForgeSim::advanceTo(int32_t tick) {
    if (tick > MAX_TICKS) tick = MAX_TICKS;
    while (s.tick < tick && !s.finished) step();
}

uint64_t ForgeSim::hash() const {
    Hasher h;
    if (s.recipe.profession == ARTIFICER) visitState(h, const_cast<State&>(s));
    else visitProfession(h, const_cast<State&>(s));
    return h.h;
}

int32_t ForgeSim::save(uint8_t* buf, int32_t cap) const {
    Writer w{buf, cap};
    if (s.recipe.profession == ARTIFICER) visitState(w, const_cast<State&>(s));
    else visitProfession(w, const_cast<State&>(s));
    return w.ok ? w.n : 0;
}

bool ForgeSim::load(const uint8_t* buf, int32_t len) {
    State tmp;
    zero(&tmp, (int32_t)sizeof(tmp));
    Reader r{buf, len};
    // Detectar o envelope antes de ler os campos específicos.
    Reader chk{buf, len};
    uint32_t magic; int32_t ver;
    chk.u32(magic); chk.i32(ver);
    if (ver != SIM_VERSION) return false;
    if (magic == SAVE_MAGIC) {
        visitState(r, tmp);
    } else if (magic == PROFESSION_MAGIC) {
        visitProfession(r, tmp);
        const auto* driver = professionDriver(tmp.recipe.profession);
        if (!driver || !driver->validate(tmp.recipe.professionRecipe) ||
            tmp.tick < 0 || tmp.tick > MAX_TICKS || tmp.finished > 1 ||
            tmp.committedTick < -1 || tmp.committedTick > tmp.tick ||
            tmp.recipe.rankTier < 1 || tmp.recipe.rankTier > 5) return false;
    } else return false;
    if (!r.ok || r.n != len) return false;
    s = tmp;
    clearEvents();
    return true;
}

}  // namespace sim
