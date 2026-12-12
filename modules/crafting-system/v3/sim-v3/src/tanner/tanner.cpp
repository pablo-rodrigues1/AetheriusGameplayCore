#include "tanner/tanner.h"

namespace sim::tanner {
namespace {

constexpr int32_t AllPanels = 15;
constexpr int32_t PieceMold = MOLD_JEWEL;

enum Warning {
    IncorrectPosition = 101,
    DryingOutsideWindow,
    StitchOutsideWindow,
    RivetForceOutsideWindow,
};

bool usesMetal(int flow) { return flow == Metal || flow == Assemble; }
bool usesSeam(int flow) { return flow == Sew || flow == Assemble || flow == General; }

bool validateRecipe(const int32_t* words)
{
    if (words[0] < Tan || words[0] > General) return false;
    if (words[1] < 0 || words[1] > (usesMetal(words[0]) ? 12 : 0)) return false;
    for (int i = 2; i < PROFESSION_RECIPE_WORDS; ++i)
        if (words[i] != 0) return false;
    return true;
}

void init(ForgeSim& bench)
{
    auto recipe = bench.s.recipe;
    const int flow = recipe.professionRecipe[0];
    recipe.metal = METAL_IRON;
    recipe.zones = 1;
    recipe.work = usesMetal(flow) ? 2 : 1;
    recipe.flags = flow == Metal ? 0 : RF_LEATHER;
    if (!usesMetal(flow)) recipe.flags |= RF_NO_PIECE;
    recipe.massG = usesMetal(flow) ? 120 : 1;
    recipe.charcoal = recipe.professionRecipe[1];
    bench.initBase(recipe, bench.s.seed);
}

void warn(ForgeSim& bench, int32_t op, Warning reason)
{
    bench.professionEvent(WarningEvent, op, reason);
}

void done(ForgeSim& bench, Stage stage, int32_t value = 0)
{
    bench.professionCommit();
    bench.professionEvent(StageDone, stage, value);
}

void baseAction(ForgeSim& bench, const Action& action)
{
    const int before = bench.evCount;
    bench.applyBase(action);
    for (int i = before; i < bench.evCount; ++i) {
        auto& event = bench.ev[i];
        if (event.type == EV_INVALID || event.type == EV_RATE || event.type == EV_TRACE_JUMP) {
            // Malformed wire parameters are rejected by the profession whitelist.
            // These events describe an attempted gesture in the wrong physical state.
            event.c = event.type;
            event.type = WarningEvent;
        }
    }
}

bool applyCommon(ForgeSim& bench, const Action& action, int flow)
{
    const int op = action.op == Trace ? OP_TRACE : action.op - BaseFirst;
    const int a = action.a;
    const int b = action.b;
    const int c = action.c;
    auto& state = bench.s;
    const bool cutting = usesSeam(flow) || flow == Strips;
    bool compatible = usesMetal(flow);
    bool valid = false;
    switch (op) {
    case OP_CHARCOAL_ADD: case OP_BELLOWS: case OP_BELLOWS_BEGIN: case OP_BELLOWS_END:
    case OP_HAMMER_CANCEL: case OP_RELEASE: case OP_QUENCH_BEGIN: case OP_QUENCH_RELEASE:
        valid = !a && !b && !c;
        if (op == OP_QUENCH_BEGIN || op == OP_QUENCH_RELEASE)
            compatible = compatible && state.professionState[Sized];
        break;
    case OP_GRAB:
        valid = a == OBJ_PIECE && (b == TOOL_HAND || b == TOOL_TONGS) && !c; break;
    case OP_PLACE:
        valid = (a == LOC_FORGE || a == LOC_ANVIL || a == LOC_BENCH ||
                 a == LOC_BUCKET || a == LOC_BOX) && !b && !c; break;
    case OP_MOLD_MOVE:
        valid = (a == MOLD_JEWEL || a == MOLD_BACKPACK) && (b == LOC_BENCH || b == LOC_SHELF) && !c;
        compatible = a == MOLD_JEWEL ? usesMetal(flow) : cutting; break;
    case OP_HAMMER_BEGIN: case OP_HAMMER_RELEASE:
        valid = a >= -1000 && a <= 1000 && b >= -1000 && b <= 1000 && c == TGT_PIECE; break;
    case OP_CUT_BEGIN:
        valid = a >= -150 && a <= 150 && b >= -120 && b <= 120 && !c;
        compatible = cutting && state.moldLoc[MOLD_BACKPACK] == LOC_BENCH; break;
    case OP_TRACE:
        valid = a >= -TRACE_VMAX_MM && a <= TRACE_VMAX_MM && b >= -TRACE_VMAX_MM && b <= TRACE_VMAX_MM && !c;
        compatible = cutting; break;
    case OP_CUT_END:
        valid = !a && !b && !c; compatible = cutting; break;
    case OP_STRETCH:
        valid = a >= 0 && a < 4 && !b && !c; compatible = usesSeam(flow); break;
    default: return false;
    }
    if (!valid) return false;
    if (!compatible) {
        warn(bench, action.op, IncorrectPosition);
        return true;
    }
    const int dips = state.quenchDips;
    const int before = bench.evCount;
    baseAction(bench, {action.tick, op, a, b, c});
    if (op == OP_CUT_END && state.leather.cutDone &&
        state.leather.coverage < (flow == Strips ? minimum::StripsCoverage : 1)) {
        warn(bench, action.op, IncorrectPosition);
        state.leather.cutDone = 0;
        // Preserve covered/off across strokes. Only a completed cut emits EV_CUT.
        for (int i = before; i < bench.evCount; ++i)
            if (bench.ev[i].type == EV_CUT) bench.ev[i].type = WarningEvent;
    }
    if (op == OP_QUENCH_RELEASE && state.quenchDips > dips) state.professionState[Quenched] = 1;
    for (int i = before; i < bench.evCount; ++i) {
        if (bench.ev[i].type == EV_METAL_HEATED && bench.ev[i].a >= METAL_C[METAL_IRON].workMin)
            state.professionState[Soaked] = 1;
    }
    return true;
}

bool apply(ForgeSim& bench, const Action& action)
{
    auto& state = bench.s;
    auto& work = state.professionState;
    const auto& leather = state.leather;
    const auto& piece = state.piece;
    const int32_t tick = state.tick;
    const int flow = state.recipe.professionRecipe[0];
    if (action.op == OP_FINISH) {
        bench.applyBase(action);
        return true;
    }
    if (action.op >= BaseFirst) return applyCommon(bench, action, flow);
    if (action.b || action.c) return false;
    switch (action.op) {
    case Scrape:
        if (action.a < 0 || action.a >= 4) return false;
        if (flow != Tan) break;
        if (work[RackTick]) break;
        if (work[ScrapeMask] & (1 << action.a)) break;
        work[ScrapeMask] |= 1 << action.a;
        done(bench, Scraped, work[ScrapeMask]);
        return true;
    case StretchHide:
        if (action.a) return false;
        if (flow != Tan) break;
        if (work[RackTick] || work[ScrapeMask] != AllPanels) break;
        work[RackTick] = tick + 1;
        done(bench, OnRack);
        return true;
    case TreatHide: {
        if (action.a) return false;
        if (flow != Tan) break;
        if (!work[RackTick] || work[Treated]) break;
        const int32_t elapsed = tick - work[RackTick] + 1;
        if (elapsed < minimum::DryTicks) break;
        if (elapsed < DryMinTicks || elapsed > DryMaxTicks)
            warn(bench, action.op, DryingOutsideWindow);
        work[Treated] = 1;
        done(bench, HideTreated, elapsed);
        return true;
    }
    case SizeMetal:
        if (action.a) return false;
        if (!usesMetal(flow)) break;
        if (work[Sized] || !piece.present || piece.form != FORM_WORK ||
            !work[Soaked] ||
            piece.loc != LOC_BENCH || bench.shapeMin() < state.recipe.work ||
            state.moldLoc[PieceMold] != LOC_BENCH) break;
        work[Sized] = 1;
        bench.applyBase({tick, OP_MOLD_CHECK, PieceMold, 0, 0});
        done(bench, MetalSized);
        return true;
    case StitchTimed: {
        if (action.a < 0 || action.a >= 4) return false;
        if (!usesSeam(flow)) break;
        if (!leather.cutDone || !leather.stretched) break;
        if (leather.stitchMask[0] & (1u << action.a)) break;
        const int32_t elapsed = tick - work[LastStitch] + 1;
        if (work[LastStitch] && (elapsed < SeamMinTicks || elapsed > SeamMaxTicks))
            warn(bench, action.op, StitchOutsideWindow);
        bench.applyBase({tick, OP_STITCH, 0, action.a, 0});
        work[LastStitch] = tick + 1;
        work[SeamMask] |= 1 << action.a;
        if (work[SeamMask] == AllPanels) done(bench, SeamStitched);
        return true;
    }
    case FitBuckle:
        if (action.a) return false;
        if (flow != Assemble) break;
        if (work[SeamMask] != AllPanels || leather.assembled || !work[Sized] ||
            piece.loc != LOC_BENCH || !work[Quenched]) break;
        if (bench.pieceT() > HAND_SAFE_T) {
            baseAction(bench, {tick, OP_GRAB, OBJ_PIECE, TOOL_HAND, 0});
            return true;
        }
        bench.applyBase({tick, OP_ASSEMBLE, 0, 0, 0});
        done(bench, BuckleFitted);
        return true;
    case Rivet:
        if (action.a < 0 || action.a > 2) return false;
        if (!usesSeam(flow)) break;
        if (work[SeamMask] != AllPanels || work[Rivets] || (piece.present && !leather.assembled)) break;
        if (action.a != 1) warn(bench, action.op, RivetForceOutsideWindow);
        if (leather.assembled) bench.applyBase({tick, OP_STRIKE, 0, action.a, TGT_BUCKLE});
        work[Rivets] = 1;
        done(bench, Riveted);
        return true;
    default:
        return false;
    }
    warn(bench, action.op, IncorrectPosition);
    return true;
}

void step(ForgeSim& bench)
{
    if (usesMetal(bench.s.recipe.professionRecipe[0])) bench.stepBase();
}

}  // namespace

const ProfessionDriver& driver()
{
    static constexpr ProfessionDriver value{TANNER, validateRecipe, init, apply, step, true};
    return value;
}

}  // namespace sim::tanner

namespace sim {
const ProfessionDriver& tannerDriver() { return tanner::driver(); }
}
