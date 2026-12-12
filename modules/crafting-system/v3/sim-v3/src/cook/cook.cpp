#include "cook/cook.h"

namespace sim::cook {
namespace {

bool validate(const int32_t* recipe) {
    return recipe[0] >= Pot && recipe[0] <= Water && recipe[1] >= 1 && recipe[1] <= (recipe[0] == Water ? 1 : 12);
}

void init(ForgeSim& bench) {
    auto& s = bench.s.professionState;
    s[Air] = 50;
    s[Temperature] = 200;
    s[LastWork] = -10;
}

void warn(ForgeSim& bench, Alert alert, int loss) {
    auto& s = bench.s.professionState;
    s[Penalty] = static_cast<int32_t>(mini(s[Penalty] + loss, 1000));
    s[WarningCode] = alert;
    bench.professionEvent(Warning, alert);
}

bool ready(const State& state) {
    return state.professionState[ExpectedIngredient] == state.recipe.professionRecipe[1];
}

bool apply(ForgeSim& bench, const Action& action) {
    auto& state = bench.s;
    auto& s = state.professionState;
    const int flow = state.recipe.professionRecipe[0];
    const int a = action.a;
    if (action.op == OP_FINISH) {
        if (s[PhaseIndex] != Plated) s[WrongProduct] = 1;
        state.finished = 1;
        return true;
    }
    if (action.b != 0 || action.c != 0) return false;
    s[WarningCode] = 0;
    switch (action.op) {
    case Ingredient:
        if (a < 0 || a >= state.recipe.professionRecipe[1]) return false;
        if (s[PhaseIndex] >= Retrieved || (s[IngredientMask] & (1 << a))) {
            warn(bench, AlreadyDone, 0);
            break;
        }
        if (a != s[ExpectedIngredient]) { warn(bench, Order, 0); break; }
        s[IngredientMask] |= 1 << a;
        while (s[IngredientMask] & (1 << s[ExpectedIngredient])) ++s[ExpectedIngredient];
        bench.professionCommit();
        break;
    case Wood:
        if (a != 0) return false;
        s[Fuel] = static_cast<int32_t>(mini(480, s[Fuel] + 180));
        break;
    case Vent:
        if (a < 0 || a > 100) return false;
        s[Air] = a;
        break;
    case Work: {
        if (a < 0 || a > 3) return false;
        const bool canWork = flow == Pot ? s[PhaseIndex] == Heating
            : (flow == Oven || flow == Grill || flow == Prep) && s[PhaseIndex] == PrepPhase;
        if (!canWork || !ready(state)) { warn(bench, Pending, 0); break; }
        if (state.tick - s[LastWork] < 5 || (flow != Pot && (s[WorkMask] & (1 << a)))) {
            warn(bench, Gesture, 0);
            break;
        }
        if (flow == Pot && (s[Temperature] < MinTemp[flow] * 10 || s[Temperature] > MaxTemp[flow] * 10)) {
            warn(bench, s[Temperature] < MinTemp[flow] * 10 ? TooCool : TooHot, 0);
            break;
        }
        s[LastWork] = state.tick;
        s[WorkMask] |= 1 << a;
        s[WorkCount] = static_cast<int32_t>(mini(flow == Pot ? minimum::PotStirs : minimum::PrepWork, s[WorkCount] + 1));
        break;
    }
    case Shape:
        if (a != 0) return false;
        if ((flow != Oven && flow != Grill && flow != Prep) || s[PhaseIndex] != PrepPhase ||
            s[WorkCount] < minimum::PrepWork || !ready(state)) {
            warn(bench, Pending, 0);
        } else s[Turned] = 1;
        break;
    case Start:
        if (a < Pot || a > Water) return false;
        if (a != flow) { warn(bench, WrongStation, 0); break; }
        if (!ready(state)) { warn(bench, Pending, 0); break; }
        if (s[PhaseIndex] == Fermenting && flow == Still) {
            if (s[Progress] < minimum::StillFermentTicks) { warn(bench, Pending, 0); break; }
            if (s[Progress] < IdealTicks[Brew]) warn(bench, Timing, 120);
            s[PhaseIndex] = Heating;
            s[Progress] = 0;
        } else if (s[PhaseIndex] == PrepPhase) {
            if ((flow == Oven || flow == Grill || flow == Prep) && !s[Turned]) {
                warn(bench, Pending, 0);
                break;
            }
            s[PhaseIndex] = flow == Prep || flow == Water ? Retrieved : flow >= Brew ? Fermenting : Heating;
            s[Turned] = 0;
        } else { warn(bench, AlreadyDone, 0); break; }
        bench.professionEvent(Stage, s[PhaseIndex]);
        break;
    case Turn:
        if (a != 0) return false;
        if (flow != Grill || s[PhaseIndex] != Heating || s[Turned]) { warn(bench, Gesture, 0); break; }
        if (s[Progress] < minimum::GrillSideTicks) { warn(bench, Pending, 0); break; }
        s[TurnProgress] = s[Progress];
        if (s[Progress] < 76 || s[Progress] > 130) warn(bench, Timing, 125);
        s[Turned] = 1;
        break;
    case Retrieve: {
        if (a < Hand || a > Churn) return false;
        const int expectedPhase = flow == Brew ? Fermenting : Heating;
        if (s[PhaseIndex] != expectedPhase) { warn(bench, Pending, 0); break; }
        if (a != RequiredTool[flow]) { warn(bench, Gesture, 0); break; }
        if (s[Progress] < MinimumTicks[flow] ||
            (flow == Grill && (!s[Turned] || s[Progress] - s[TurnProgress] < minimum::GrillSideTicks)) ||
            (flow == Pot && s[WorkCount] < minimum::PotStirs)) {
            warn(bench, Pending, 0);
            break;
        }
        if (s[Progress] < IdealTicks[flow] || s[Progress] > IdealTicks[flow] + 35 ||
            s[Temperature] < MinTemp[flow] * 10 || s[Temperature] > MaxTemp[flow] * 10 ||
            (flow == Still && (s[Pressure] < 40 || s[Pressure] > 75))) {
            warn(bench, Timing, 180);
        }
        s[PhaseIndex] = Retrieved;
        bench.professionEvent(Stage, Retrieved);
        break;
    }
    case Serve:
        if (a < Pot || a > Water) return false;
        if (s[PhaseIndex] != Retrieved) { warn(bench, Pending, 0); break; }
        s[WrongProduct] = a != flow;
        s[PhaseIndex] = Plated;
        bench.professionEvent(Stage, Plated);
        break;
    default: return false;
    }
    return true;
}

void step(ForgeSim& bench) {
    auto& s = bench.s.professionState;
    const int flow = bench.s.recipe.professionRecipe[0];
    if (flow == Water || s[PhaseIndex] >= Retrieved) return;
    if (s[Fuel] > 0) --s[Fuel];
    const bool fermenting = s[PhaseIndex] == Fermenting;
    const int thermalFlow = fermenting ? Brew : flow;
    const int target = fermenting ? 180 + s[Air] * 2
        : s[Fuel] > 0 ? 200 + (MinTemp[flow] + MaxTemp[flow] - 40) * s[Air] / 10 : 200;
    const int difference = target - s[Temperature];
    if (difference) s[Temperature] += difference / 18 + (difference > 0 ? 1 : -1);
    if (!fermenting && s[PhaseIndex] != Heating) return;
    const int t = s[Temperature] / 10;
    if (flow == Still && !fermenting) {
        const int pressure = static_cast<int>(clampi((t - 60) * 3, 0, 100));
        if (pressure != s[Pressure]) s[Pressure] += pressure > s[Pressure] ? 1 : -1;
    }
    ++s[HeatTicks];
    if (s[Temperature] >= MinTemp[thermalFlow] * 10 && s[Temperature] <= MaxTemp[thermalFlow] * 10) ++s[Progress];
    if (s[Progress] > IdealTicks[thermalFlow] + 35 && s[WarningCode] == 0) warn(bench, Timing, 20);
    if (t > MaxTemp[thermalFlow]) {
        if (s[WarningCode] != TooHot) warn(bench, TooHot, 15);
        s[Penalty] = static_cast<int32_t>(mini(1000, s[Penalty] + 2));
    } else if (s[WarningCode] == TooHot) s[WarningCode] = 0;
}
} // namespace
} // namespace sim::cook

namespace sim {
const ProfessionDriver& cookDriver() {
    static constexpr ProfessionDriver driver{COOK, cook::validate, cook::init, cook::apply, cook::step};
    return driver;
}
} // namespace sim
