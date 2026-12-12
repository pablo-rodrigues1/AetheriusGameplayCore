#include "sim/sim.h"
#include "sim/steps.h"

#include <cstdio>
#include <cstdlib>

using namespace sim;

namespace {

void Dump(ForgeSim& bench)
{
    for (int index = 0; index < bench.evCount; ++index) {
        const Event& ev = bench.ev[index];
        std::printf("E %d %u %d %d %d\n", ev.tick, (unsigned)ev.type, ev.a, ev.b, ev.c);
    }
    bench.clearEvents();
    std::printf("H %016llx\n", (unsigned long long)bench.hash());
}

void Apply(ForgeSim& bench, Action action)
{
    std::printf("A %d %d %d %d %d\n", action.tick, action.op, action.a, action.b, action.c);
    bench.apply(action);
    const auto hud = steps(bench.s);
    if (!hud.count || hud.current > hud.count) std::abort();
    Dump(bench);
}

void Run(ForgeSim& bench, int32_t tick)
{
    std::printf("T %d\n", tick);
    bench.advanceTo(tick);
    Dump(bench);
}

ForgeSim Start(Recipe recipe, uint32_t seed)
{
    std::printf("R %u %u %u %u %d %d %d %d %d %u %u\n",
        (unsigned)recipe.metal, (unsigned)recipe.zones, (unsigned)recipe.work,
        (unsigned)recipe.flags, recipe.massG, recipe.charcoal,
        recipe.salts[0], recipe.salts[1], recipe.salts[2], seed, (unsigned)recipe.rankTier);
    ForgeSim bench;
    bench.init(recipe, seed);
    uint8_t snapshot[SAVE_MAX];
    const int32_t saved = bench.save(snapshot, SAVE_MAX);
    std::printf("S ");
    for (int i = 0; i < saved; ++i) std::printf("%02x", (unsigned)snapshot[i]);
    std::printf("\n");
    Dump(bench);
    return bench;
}

#include "recipes_v3.inc"

}  // namespace

int main()
{
    ForgeSim bench = Start({METAL_IRON, 3, 12, RF_COLD_WORK, 900, 20, {0, 0, 0}, 2}, 7654321);
    Apply(bench, {0, OP_CHARCOAL_ADD, FIRE_FORGE, 0, 0});
    Apply(bench, {0, OP_CHARCOAL_ADD, FIRE_FORGE, 0, 0});
    for (int tick = 0; tick < 200; tick += 40) {
        Apply(bench, {tick, OP_BELLOWS_BEGIN, 0, 0, 0});
        Apply(bench, {tick + 20, OP_BELLOWS_END, 0, 0, 0});
    }
    if (bench.fireT(FIRE_FORGE) <= T_AMB) return 1;
    Apply(bench, {200, OP_GRAB, OBJ_PIECE, TOOL_TONGS, 0});
    Apply(bench, {200, OP_PLACE, LOC_ANVIL, 0, 0});
    Apply(bench, {200, OP_STRIKE, 0, 2, TGT_PIECE});
    if (bench.s.piece.shape[bench.s.piece.activeZone] != 0) return 2;
    Apply(bench, {200, OP_HAMMER_BEGIN, 0, 0, TGT_PIECE});
    Apply(bench, {201, OP_HAMMER_CANCEL, 0, 0, 0});
    Apply(bench, {215, OP_HAMMER_RELEASE, bench.s.targetX, bench.s.targetY, TGT_PIECE});
    if (bench.s.piece.shape[bench.s.piece.activeZone] != 0) return 3;
    Apply(bench, {220, OP_HAMMER_BEGIN, 0, 0, TGT_PIECE});
    const uint8_t zone = bench.s.piece.activeZone;
    Apply(bench, {235, OP_HAMMER_RELEASE, bench.s.targetX, bench.s.targetY, TGT_PIECE});
    if (bench.s.piece.shape[zone] <= 0) return 4;
    Apply(bench, {240, OP_GRAB, OBJ_PIECE, TOOL_TONGS, 0});
    Apply(bench, {240, OP_PLACE, LOC_BUCKET, 0, 0});
    Apply(bench, {240, OP_QUENCH_BEGIN, 0, 0, 0});
    Apply(bench, {270, OP_QUENCH_RELEASE, 0, 0, 0});
    if (bench.s.submerged || bench.s.quenchDips != 1) return 5;
    Apply(bench, {270, OP_QUENCH_BEGIN, 0, 0, 0});
    Apply(bench, {294, OP_QUENCH_RELEASE, 0, 0, 0});
    if (bench.s.submerged || bench.s.quenchDips != 2 || bench.s.piece.crack) return 6;
    Apply(bench, {300, OP_GRAB, OBJ_PIECE, TOOL_TONGS, 0});
    Apply(bench, {300, OP_PLACE, LOC_BENCH, 0, 0});
    for (int tick = 301; tick < 318; ++tick) {
        Apply(bench, {tick, OP_VISE_SAMPLE, (tick - 301) * 60, 0, 3});
    }
    Apply(bench, {319, OP_VISE_CANCEL, 0, 0, 0});
    Run(bench, 340);
    Apply(bench, {340, OP_FINISH, 0, 0, 0});

    bench = Start({METAL_IRON, 3, 5, RF_THIN | RF_COLD_WORK, 300, 20, {0, 0, 0}, 1}, 3);
    Apply(bench, {0, OP_CUT_SHAFTS, 0, 0, 0});
    Apply(bench, {3, OP_ATTACH_HEADS, 0, 0, 0});

    bench = Start({METAL_IRON, 1, 1, RF_NO_PIECE | RF_TORCH, 100, 20, {0, 0, 0}, 3}, 4);
    Apply(bench, {0, OP_PREP_HANDLE, 0, 0, 0});
    Apply(bench, {10, OP_STRIKE, 0, 1, TGT_CHARCOAL});
    Apply(bench, {20, OP_APPLY_POWDER, 0, 0, 0});

    bench = Start({METAL_SILVER, 2, 4, RF_DELICATE | RF_GEM, 100, 20, {0, 0, 0}, 4}, 5);
    Apply(bench, {0, OP_MOLD_MOVE, MOLD_JEWEL, LOC_BENCH, 0});
    Apply(bench, {10, OP_MOLD_CHECK, MOLD_JEWEL, 0, 0});

    bench = Start({METAL_IRON, 1, 1, RF_NO_PIECE | RF_LEATHER, 100, 0, {0, 0, 0}, 1}, 6);
    Apply(bench, {0, OP_MOLD_MOVE, MOLD_BACKPACK, LOC_BENCH, 0});
    Apply(bench, {0, OP_CUT_BEGIN, 0, 0, 0});
    Apply(bench, {1, OP_TRACE, 5, 0, 0});
    Apply(bench, {2, OP_CUT_END, 0, 0, 0});

    for (int size = 1; size <= 5; ++size) {
        bench = Start({METAL_GLASS, 1, 1, RF_BOTTLE, 100, 20, {size, size, size}, 5}, 11);
        Apply(bench, {0, OP_CHARCOAL_ADD, FIRE_ANIMARIUM, 0, 0});
        Apply(bench, {1, OP_IGNITE, FIRE_ANIMARIUM, 0, 0});
        Apply(bench, {2, OP_VALVE, VALVE_IGNEA, 600, 0});
        Run(bench, 1200);
    }

    // O ferro precisa chegar à faixa do golpe por ações reais de carvão/fole.
    bench = Start({METAL_IRON, 3, 12, 0, 900, 20, {0, 0, 0}, 2}, 761);
    Apply(bench, {0, OP_CHARCOAL_ADD, FIRE_FORGE, 0, 0});
    Apply(bench, {0, OP_CHARCOAL_ADD, FIRE_FORGE, 0, 0});
    Apply(bench, {0, OP_GRAB, OBJ_PIECE, TOOL_TONGS, 0});
    Apply(bench, {0, OP_PLACE, LOC_FORGE, 0, 0});
    while (bench.pieceT() < METAL_C[METAL_IRON].workMin && bench.s.tick < 2400) {
        const int32_t tick = bench.s.tick;
        if (bench.s.hearth.CoalFuel() < 260000) Apply(bench, {tick, OP_CHARCOAL_ADD, FIRE_FORGE, 0, 0});
        if (bench.fireT(FIRE_FORGE) < 1020) Apply(bench, {tick, OP_BELLOWS_BEGIN, 0, 0, 0});
        Apply(bench, {tick + 16, OP_BELLOWS_END, 0, 0, 0});
        Run(bench, tick + 36);
    }
    if (bench.pieceT() < METAL_C[METAL_IRON].workMin || bench.s.piece.burnt) return 7;
    const int32_t hotTick = bench.s.tick;
    Apply(bench, {hotTick, OP_GRAB, OBJ_PIECE, TOOL_HAND, 0});
    if (bench.s.finished || bench.s.heldObj || bench.s.piece.loc != LOC_FORGE) return 9;
    Apply(bench, {hotTick, OP_GRAB, OBJ_PIECE, TOOL_TONGS, 0});
    Apply(bench, {hotTick, OP_PLACE, LOC_ANVIL, 0, 0});
    Apply(bench, {hotTick, OP_HAMMER_BEGIN, 0, 0, TGT_PIECE});
    Apply(bench, {hotTick + 15, OP_HAMMER_RELEASE, bench.s.targetX, bench.s.targetY, TGT_PIECE});
    if (bench.s.piece.shape[0] + bench.s.piece.shape[1] + bench.s.piece.shape[2] <= 0) return 8;
    ToolRecipe("A.pickaxe", 3, 12, 900);
    ToolRecipe("A.pitchfork", 5, 10, 850);
    ArrowRecipe();
    TorchRecipe();
    JewelryRecipe("D.jewelry", METAL_SILVER, 30, true);
    JewelryRecipe("D.jewelry_plain", METAL_SILVER, 30, false);
    JewelryRecipe("D.jewelry_gold", METAL_GOLD, 35, true);
    JewelryRecipe("D.jewelry_gold_plain", METAL_GOLD, 35, false);
    LeatherRecipe(true);
    LeatherRecipe(false);
    for (int tier = 1; tier <= 5; ++tier) AnimariumRecipe(tier);
    ArrowRecipe("corrected", true);
    ArrowRecipe("wrong_product", false, true);
}
