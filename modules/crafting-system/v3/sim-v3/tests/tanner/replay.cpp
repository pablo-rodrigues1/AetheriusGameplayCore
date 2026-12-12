#include "tanner/tanner.h"

#include <cstdio>
#include <cstdlib>

using namespace sim;
using namespace sim::tanner;

namespace {

ForgeSim bench;

void require(bool passed, const char* message)
{
    if (passed) return;
    std::fprintf(stderr, "%s: tick %d, T %d, shape %d\n", message, bench.s.tick, bench.pieceT(), bench.shapeMin());
    std::exit(1);
}

void dump()
{
    for (int i = 0; i < bench.evCount; ++i) {
        const auto& ev = bench.ev[i];
        std::printf("E %d %u %d %d %d\n", ev.tick, unsigned(ev.type), ev.a, ev.b, ev.c);
    }
    bench.clearEvents();
    uint8_t bytes[SAVE_MAX];
    const auto len = bench.save(bytes, SAVE_MAX);
    ForgeSim restored;
    require(len > 0 && restored.load(bytes, len) && restored.hash() == bench.hash(), "save/load");
    bench = restored;
    std::printf("H %016llx\n", static_cast<unsigned long long>(bench.hash()));
}

void act(int op, int a = 0, int b = 0, int c = 0)
{
    std::printf("A %d %d %d %d %d\n", bench.s.tick, op, a, b, c);
    bench.apply({bench.s.tick, op, a, b, c});
    dump();
}

void base(int op, int a = 0, int b = 0, int c = 0) { act(BaseFirst + op, a, b, c); }

void wait(int ticks)
{
    std::printf("T %d\n", bench.s.tick + ticks);
    bench.advanceTo(bench.s.tick + ticks);
    dump();
}

void open(Flow flow, const char* suffix)
{
    std::printf("R %d %s\n", int(flow), suffix);
    Recipe recipe{};
    recipe.profession = TANNER;
    recipe.rankTier = 3;
    recipe.professionRecipe[0] = flow;
    recipe.professionRecipe[1] = flow == sim::tanner::Metal || flow == Assemble ? 12 : 0;
    require(bench.openProfession(recipe, 128541), "open");
    dump();
}

void hide(int dryTicks)
{
    for (int panel = 0; panel < 4; ++panel) { act(Scrape, panel); wait(4); }
    act(StretchHide);
    wait(dryTicks);
    act(TreatHide);
}

void cut()
{
    base(OP_MOLD_MOVE, MOLD_BACKPACK, LOC_BENCH);
    base(OP_CUT_BEGIN, -120, -80);
    constexpr int dx[]{10, 0, -10, 0}, dy[]{0, 10, 0, -10}, reps[]{24, 16, 24, 16};
    for (int edge = 0; edge < 4; ++edge) {
        for (int point = 0; point < reps[edge]; ++point) {
            act(Trace, dx[edge], dy[edge]);
            wait(1);
        }
    }
    base(OP_CUT_END);
    require(bench.s.leather.coverage >= 920, "contorno");
}

void seam()
{
    cut();
    for (int edge = 0; edge < 4; ++edge) {
        for (int n = 0; n < STRETCH_PULLS; ++n) { base(OP_STRETCH, edge); wait(4); }
    }
    for (int panel = 0; panel < 4; ++panel) { act(StitchTimed, panel); wait(10); }
}

void heat()
{
    base(OP_CHARCOAL_ADD);
    base(OP_CHARCOAL_ADD);
    base(OP_GRAB, OBJ_PIECE, TOOL_TONGS);
    base(OP_PLACE, LOC_FORGE);
    const int until = bench.s.tick + 1800;
    while (bench.pieceT() < METAL_C[METAL_IRON].workMin + 15 && bench.s.tick < until) {
        if (bench.s.hearth.CoalFuel() < 260000 && bench.s.charcoalLeft) base(OP_CHARCOAL_ADD);
        if (bench.fireT(FIRE_FORGE) < 1030) {
            base(OP_BELLOWS_BEGIN);
            wait(16);
            base(OP_BELLOWS_END);
            wait(20);
        } else wait(36);
    }
    require(bench.pieceT() >= METAL_C[METAL_IRON].workMin + 15, "aquecimento");
}

void metal()
{
    heat();
    base(OP_GRAB, OBJ_PIECE, TOOL_HAND);
    require(!bench.s.finished && !bench.s.heldObj && bench.s.piece.loc == LOC_FORGE, "recusa sem custo");
    base(OP_GRAB, OBJ_PIECE, TOOL_TONGS);
    base(OP_PLACE, LOC_ANVIL);
    base(OP_HAMMER_BEGIN);
    wait(15);
    base(OP_HAMMER_RELEASE, bench.s.targetX, bench.s.targetY);
    require(bench.shapeMin() >= bench.s.recipe.work, "bigorna");
    base(OP_MOLD_MOVE, MOLD_JEWEL, LOC_BENCH);
    base(OP_GRAB, OBJ_PIECE, TOOL_TONGS);
    base(OP_PLACE, LOC_BENCH);
    act(SizeMetal);
    base(OP_GRAB, OBJ_PIECE, TOOL_TONGS);
    base(OP_PLACE, LOC_BUCKET);
    base(OP_QUENCH_BEGIN);
    const int until = bench.s.tick + 160;
    while (bench.s.quenchProgress < 800000 && bench.s.tick < until) wait(1);
    require(bench.s.quenchProgress >= 800000, "imersão");
    base(OP_QUENCH_RELEASE);
    require(bench.s.professionState[Quenched] == 1, "têmpera");
    while (bench.pieceT() > HAND_SAFE_T && bench.s.tick < 5000) wait(10);
    base(OP_GRAB, OBJ_PIECE, TOOL_TONGS);
    base(OP_PLACE, LOC_BENCH);
}

} // namespace

int main()
{
    open(Tan, "ideal"); hide(120); act(OP_FINISH);
    open(Tan, "limite"); hide(200); act(OP_FINISH);
    open(Tan, "tarde"); hide(201); act(OP_FINISH);
    open(Tan, "antes"); hide(119); act(OP_FINISH);
    open(Tan, "cedo"); hide(10); require(!bench.s.professionState[Treated], "dry minimum"); wait(70); act(TreatHide); act(OP_FINISH);
    open(Tan, "incompleto"); wait(20); act(OP_FINISH);
    open(Strips, "ideal"); cut(); act(OP_FINISH);
    open(Sew, "ideal"); seam(); act(Rivet, 1); act(OP_FINISH);
    open(sim::tanner::Metal, "ideal"); metal(); act(OP_FINISH);
    open(Assemble, "ideal"); seam(); metal(); act(FitBuckle); act(Rivet, 1); act(OP_FINISH);
    open(General, "ideal"); seam(); act(Rivet, 1); act(OP_FINISH);
}
