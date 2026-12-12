#pragma once
#include "sim/sim.h"

namespace sim::cook {

enum Flow { Pot = 1, Oven, Grill, Brew, Still, Prep, Water };
enum Op { Ingredient = 1000, Wood, Vent, Work, Shape, Start, Turn, Retrieve, Serve };
enum Event { Warning = 1001, Stage };
enum Alert { Order = 1, Pending, Gesture, TooCool, TooHot, Timing, WrongStation, AlreadyDone };
enum Tool { Hand, Ladle, RollingPin, Knife, Peel, Fork, Cup, Churn };
enum Phase { PrepPhase, Fermenting, Heating, Retrieved, Plated };
enum Word {
    Temperature, Fuel, Air, PhaseIndex, IngredientMask, ExpectedIngredient, WorkMask, WorkCount,
    HeatTicks, Progress, Pressure, Turned, WarningCode, Penalty, WrongProduct, LastWork = 16, TurnProgress
};

constexpr int32_t RequiredTool[] = {Hand, Ladle, Peel, Fork, Cup, Cup, Hand, Hand};
constexpr int32_t MinTemp[] = {0, 85, 175, 155, 22, 78, 0, 0};
constexpr int32_t MaxTemp[] = {0, 100, 220, 215, 32, 93, 0, 0};
constexpr int32_t MinimumTicks[] = {0, minimum::PotTicks, minimum::OvenTicks, minimum::GrillTicks,
    minimum::BrewTicks, minimum::StillHeatTicks, 0, 0};
constexpr int32_t IdealTicks[] = {0, 240, 300, 200, 300, 270, 0, 0};

} // namespace sim::cook
