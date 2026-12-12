#pragma once

#include <stdint.h>

namespace tailor {

enum Op : int32_t {
    Spin = 1100, Treadle, Shuttle, Dye, Immerse, Rinse, Measure, Mark, Cut, Pin,
    StraightStitch, ReinforcedStitch, Tie, SetHeat, GripIron, Press, ReleaseIron,
    FinishFold, FinishHang, CancelGesture,
};

enum Flow : int32_t { WeaveFlow = 1, DyeFlow = 2, SewFlow = 4, PressFlow = 8 };
enum Status : int32_t { Working, Complete, WrongProduct = 3 };
enum Warning : int32_t {
    None, WrongStep, BadRhythm, OutsidePattern, DyeCold, DyeHot, ShortSoak,
    LongSoak, IronCold, IronHot,
};
enum Grip : int32_t { NoGrip, Handle, Body };
enum Event : uint16_t { WorkWarning = 1101, ProductPresented, WorkStarted };
enum StateWord : int32_t { ClockWord = 5, StatusWord, WarningWord, PenaltyWord };

struct Profile {
    int32_t flows, pigment, shape, points, display;
};

// Fixed 50 ms ticks. Every field is an int32_t for shared replay serialization.
struct State {
    Profile profile;
    int32_t tick, status, warning, penalty, station;
    int32_t spins, passes, pedal, lastBeat;
    int32_t heat, iron, soakedAt, soakGood, dye, rinsed;
    int32_t measured, marked, cuts, pinned, stitches, tied;
    int32_t grip, presses;
};

struct Result {
    Status status;
    Warning warning;
    bool committed;
};

constexpr int32_t HeatLow = 560;
constexpr int32_t HeatHigh = 720;
constexpr int32_t IronLow = 600;
constexpr int32_t IronHigh = 780;
constexpr int32_t BareHandLimit = 480;
constexpr int32_t SoakMin = 30;
constexpr int32_t SoakMax = 56;
constexpr int32_t RhythmMin = 5;
constexpr int32_t RhythmMax = 11;

void reset(State& state, const Profile& profile);
void tick(State& state);
void cancelDrag(State& state);
bool validAction(int32_t op, int32_t a, int32_t b, int32_t c);
Result apply(State& state, int32_t op, int32_t a = 0, int32_t b = 0, int32_t c = 0);
void cutPoint(const State& state, int32_t index, int32_t& x, int32_t& y);

}  // namespace tailor
