// API C com pool estatico de slots (DESIGN_MINIGAME v2 §1.5): usada pelo
// sim.wasm bare (wasm32, sem imports) no servidor e por qualquer host C.
// Sem alocacao dinamica, sem construtores globais.
#include "sim/sim.h"

using namespace sim;

#ifndef SIM_SLOTS
#define SIM_SLOTS 64
#endif

static_assert(__is_trivial(Bench), "WASM slots must have no global constructors");
static Bench g_slots[SIM_SLOTS];
// troca de dados com o host; cabe MAX_EVENTS eventos de 5 int32 (sem truncar)
alignas(8) static uint8_t g_buf[MAX_EVENTS * 20 > SAVE_MAX ? MAX_EVENTS * 20 : SAVE_MAX];

#if defined(SIM_FREESTANDING)
// O clang pode emitir chamadas a memcpy/memset em copias de struct.
extern "C" void* memcpy(void* d, const void* s, unsigned long n) {
    uint8_t* a = (uint8_t*)d; const uint8_t* b = (const uint8_t*)s;
    for (unsigned long i = 0; i < n; ++i) a[i] = b[i];
    return d;
}
extern "C" void* memset(void* d, int v, unsigned long n) {
    uint8_t* a = (uint8_t*)d;
    for (unsigned long i = 0; i < n; ++i) a[i] = (uint8_t)v;
    return d;
}
#define SIM_EXPORT(name) __attribute__((export_name(#name)))
#else
#define SIM_EXPORT(name)
#endif

static Bench* slot(int32_t i) { return (i >= 0 && i < SIM_SLOTS) ? &g_slots[i] : nullptr; }

extern "C" {

SIM_EXPORT(sim_version) int32_t sim_version() { return SIM_VERSION; }
SIM_EXPORT(sim_slots) int32_t sim_slots() { return SIM_SLOTS; }
SIM_EXPORT(sim_buffer) uint8_t* sim_buffer() { return g_buf; }
SIM_EXPORT(sim_buffer_size) int32_t sim_buffer_size() { return (int32_t)sizeof(g_buf); }

// Receita: metal, zones, work, flags, massG, charcoal, saltFire, saltFrost, saltVoid
SIM_EXPORT(sim_open)
int32_t sim_open(int32_t i, int32_t metal, int32_t zones, int32_t work, int32_t flags, int32_t massG,
                 int32_t charcoal, int32_t sFire, int32_t sFrost, int32_t sVoid, uint32_t seed,
                 int32_t rankTier) {
    Bench* b = slot(i);
    if (!b) return 0;
    Recipe r{};
    r.metal = (uint8_t)metal; r.zones = (uint8_t)zones; r.work = (uint8_t)work; r.flags = (uint16_t)flags;
    r.massG = massG; r.charcoal = charcoal; r.salts[0] = sFire; r.salts[1] = sFrost; r.salts[2] = sVoid;
    r.rankTier = (uint8_t)clampi(rankTier, 1, 5);
    b->init(r, seed);
    return 1;
}

// A receita é transferida em int32 little-endian via sim_buffer.
SIM_EXPORT(sim_open_profession)
int32_t sim_open_profession(int32_t i, int32_t profession, int32_t rank, uint32_t seed, int32_t count) {
    Bench* b = slot(i);
    if (!b || !professionDriver(profession) || count < 0 || count > PROFESSION_RECIPE_WORDS) return 0;
    Recipe r{};
    r.profession = (uint8_t)profession;
    r.rankTier = (uint8_t)clampi(rank, 1, 5);
    const int32_t* words = (const int32_t*)g_buf;
    for (int32_t k = 0; k < count; ++k) r.professionRecipe[k] = words[k];
    return b->openProfession(r, seed) ? 1 : 0;
}

SIM_EXPORT(sim_profession_state) int32_t sim_profession_state(int32_t i) {
    Bench* b = slot(i);
    if (!b || b->s.recipe.profession == ARTIFICER) return -1;
    int32_t* out = (int32_t*)g_buf;
    for (int32_t k = 0; k < PROFESSION_STATE_WORDS; ++k) out[k] = b->s.professionState[k];
    return PROFESSION_STATE_WORDS;
}

// Aplica [tick, op, a, b, c]; avanca ate o tick antes. Retorna nº de eventos pendentes.
SIM_EXPORT(sim_apply)
int32_t sim_apply(int32_t i, int32_t tick, int32_t op, int32_t a, int32_t b, int32_t c) {
    Bench* x = slot(i);
    if (!x) return -1;
    Action act{tick, op, a, b, c};
    x->apply(act);
    return x->evCount;
}

SIM_EXPORT(sim_run_to) int32_t sim_run_to(int32_t i, int32_t tick) {
    Bench* x = slot(i);
    if (!x) return -1;
    x->advanceTo(tick);
    return x->evCount;
}

SIM_EXPORT(sim_tick) int32_t sim_tick(int32_t i) { Bench* x = slot(i); return x ? x->s.tick : -1; }
SIM_EXPORT(sim_committed_tick) int32_t sim_committed_tick(int32_t i) { Bench* x = slot(i); return x ? x->s.committedTick : -1; }
SIM_EXPORT(sim_hash_lo) uint32_t sim_hash_lo(int32_t i) { Bench* x = slot(i); return x ? (uint32_t)(x->hash() & 0xFFFFFFFFu) : 0; }
SIM_EXPORT(sim_hash_hi) uint32_t sim_hash_hi(int32_t i) { Bench* x = slot(i); return x ? (uint32_t)(x->hash() >> 32) : 0; }

// Copia os eventos pendentes para sim_buffer() como int32 [tick,type,a,b,c]*n e limpa.
// g_buf comporta MAX_EVENTS: nunca trunca. Retorno negativo (-n-1) so quando o
// proprio Bench perdeu eventos (mais de MAX_EVENTS sem drenar): o host deve drenar
// a cada acao ou lote pequeno. Slot invalido: INT32_MIN.
SIM_EXPORT(sim_take_events) int32_t sim_take_events(int32_t i) {
    Bench* x = slot(i);
    if (!x) return (int32_t)(-2147483647 - 1);
    int32_t maxN = (int32_t)sizeof(g_buf) / 20, n = x->evCount < maxN ? x->evCount : maxN;
    int32_t* out = (int32_t*)g_buf;
    for (int32_t k = 0; k < n; ++k) {
        const Event& e = x->ev[k];
        out[k * 5 + 0] = e.tick; out[k * 5 + 1] = e.type; out[k * 5 + 2] = e.a; out[k * 5 + 3] = e.b; out[k * 5 + 4] = e.c;
    }
    int32_t overflow = x->evOverflow || x->evCount > n;
    x->clearEvents();
    return overflow ? -n - 1 : n;
}

// Metricas finais (regras `final` da Fase 3) em sim_buffer() como int32[SIM_METRICS]:
// shapeMin, deform, crack, burnt, cycles, polish, gemSet, deburred, coverage,
// stretched, sealed, harvested, finished, tick, committedTick, shaftsCut.
#define SIM_METRICS 16
SIM_EXPORT(sim_final_metrics) int32_t sim_final_metrics(int32_t i) {
    Bench* x = slot(i);
    if (!x) return -1;
    const State& s = x->s;
    int32_t* o = (int32_t*)g_buf;
    o[0] = x->shapeMin(); o[1] = s.piece.deform; o[2] = s.piece.crack; o[3] = s.piece.burnt;
    o[4] = s.piece.cycles; o[5] = s.piece.polish; o[6] = s.piece.gemSet; o[7] = s.piece.deburred;
    o[8] = s.leather.coverage; o[9] = s.leather.stretched; o[10] = s.anim.sealed; o[11] = s.anim.harvested;
    o[12] = s.finished; o[13] = s.tick; o[14] = s.committedTick; o[15] = s.shaftsCut;
    return SIM_METRICS;
}

SIM_EXPORT(sim_save) int32_t sim_save(int32_t i) { Bench* x = slot(i); return x ? x->save(g_buf, (int32_t)sizeof(g_buf)) : 0; }
SIM_EXPORT(sim_load) int32_t sim_load(int32_t i, int32_t len) { Bench* x = slot(i); return x && len >= 0 && len <= (int32_t)sizeof(g_buf) && x->load(g_buf, len) ? 1 : 0; }

}  // extern "C"
