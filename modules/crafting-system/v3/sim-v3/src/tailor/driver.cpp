#include "tailor/driver.h"
#include "sim/sim.h"

namespace tailor {

static_assert(sizeof(Profile) == 5 * sizeof(int32_t));
static_assert(sizeof(State) == 28 * sizeof(int32_t));
static_assert(sizeof(State) <= sim::PROFESSION_STATE_WORDS * sizeof(int32_t));

namespace {
void copyBytes(void* destination, const void* source)
{
    auto* out = static_cast<unsigned char*>(destination);
    const auto* in = static_cast<const unsigned char*>(source);
    for (unsigned i = 0; i < sizeof(State); ++i) out[i] = in[i];
}
}

State readState(const int32_t* words)
{
    State state;
    copyBytes(&state, words);
    return state;
}

namespace {
void writeState(sim::ForgeSim& bench, const State& state)
{
    copyBytes(bench.s.professionState, &state);
}

bool validate(const int32_t* p)
{
    if (p[0] < 1 || p[0] > 15 || p[1] < 0 || p[1] > 9 || p[2] < 1 || p[2] > 4 ||
        p[3] != p[2] * 2 || p[4] < 0 || p[4] > 1) return false;
    if (bool(p[0] & DyeFlow) != bool(p[1])) return false;
    for (int i = 5; i < sim::PROFESSION_RECIPE_WORDS; ++i) {
        if (p[i] != 0) return false;
    }
    return true;
}

void init(sim::ForgeSim& bench)
{
    const auto* words = bench.s.recipe.professionRecipe;
    State state;
    reset(state, {words[0], words[1], words[2], words[3], words[4]});
    writeState(bench, state);
}

bool applyAction(sim::ForgeSim& bench, const sim::Action& act)
{
    auto state = readState(bench.s.professionState);
    if (act.op == sim::OP_FINISH) {
        if (act.a || act.b || act.c) return false;
        if (state.status == Working) state.status = WrongProduct;
        bench.s.finished = 1;
        writeState(bench, state);
        return true;
    }
    if (!validAction(act.op, act.a, act.b, act.c)) return false;
    const auto previous = state.status;
    const auto result = apply(state, act.op, act.a, act.b, act.c);
    if (result.committed && bench.s.committedTick < 0) {
        bench.professionCommit();
        bench.professionEvent(WorkStarted);
    }
    if (result.warning != None) bench.professionEvent(WorkWarning, result.warning, act.op);
    if (previous == Working && result.status != Working) {
        bench.professionEvent(ProductPresented, result.status, state.penalty);
    }
    writeState(bench, state);
    return true;
}

void advance(sim::ForgeSim& bench)
{
    auto state = readState(bench.s.professionState);
    tick(state);
    writeState(bench, state);
}
}
}

namespace sim {
const ProfessionDriver& tailorDriver()
{
    static constexpr ProfessionDriver driver{TAILOR, tailor::validate, tailor::init, tailor::applyAction, tailor::advance};
    return driver;
}
}
