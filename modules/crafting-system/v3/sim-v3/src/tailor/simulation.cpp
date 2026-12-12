#include "tailor/simulation.h"

namespace tailor {
namespace {

bool inRange(int32_t value, int32_t low, int32_t high)
{
    return value >= low && value <= high;
}

bool uses(const State& state, Flow flow)
{
    return (state.profile.flows & flow) != 0;
}

void warn(State& state, Warning warning)
{
    state.warning = warning;
    if (warning == WrongStep || warning == OutsidePattern) return;
    const int32_t penalty = state.penalty + 5;
    state.penalty = penalty < 95 ? penalty : 95;
}

void cadence(State& state)
{
    if (state.lastBeat >= 0 && !inRange(state.tick - state.lastBeat, RhythmMin, RhythmMax)) {
        warn(state, BadRhythm);
    }
    state.lastBeat = state.tick;
}

bool woven(const State& s) { return !uses(s, WeaveFlow) || s.passes == 4; }
bool dyed(const State& s) { return !uses(s, DyeFlow) || (s.rinsed && s.dye == s.profile.pigment); }
bool sewn(const State& s) { return !uses(s, SewFlow) || (s.tied && s.measured == s.profile.shape); }

bool atStage(State& state, bool allowed, Flow flow)
{
    if (!allowed) {
        warn(state, WrongStep);
        return false;
    }
    if (state.station != flow) {
        state.station = flow;
        state.lastBeat = -1;
    }
    return true;
}

}  // namespace

void reset(State& state, const Profile& profile)
{
    state = {};
    state.profile = profile;
    state.lastBeat = -1;
    state.soakedAt = -1;
    state.iron = 200;
    state.heat = 200;
}

void tick(State& state)
{
    if (state.status != Working) return;
    ++state.tick;
    const int32_t target = state.grip == NoGrip ? 200 + state.heat * 7 / 10 : 200;
    const int32_t difference = target - state.iron;
    if (difference) state.iron += difference > 0 ? (difference + 15) / 16 : (difference - 15) / 16;
    if (state.soakedAt >= 0 && inRange(state.heat, HeatLow, HeatHigh)) ++state.soakGood;
}

void cancelDrag(State& state)
{
    state.grip = NoGrip;
}

bool validAction(int32_t op, int32_t a, int32_t b, int32_t c)
{
    if (c != 0) return false;
    if (op == Cut) return inRange(a, -1000, 1000) && inRange(b, -1000, 1000);
    if (b != 0) return false;
    switch (op) {
        case Dye: return inRange(a, 1, 9);
        case Measure: return inRange(a, 1, 4);
        case SetHeat: return inRange(a, 0, 1000);
        case GripIron: return a == Handle || a == Body;
        default: return op >= Spin && op <= CancelGesture && a == 0;
    }
}

void cutPoint(const State& state, int32_t index, int32_t& x, int32_t& y)
{
    constexpr int32_t X[] = {-680, -350, 0, 350, 680, 350, 0, -350};
    constexpr int32_t Y[] = {0, -400, -500, -400, 0, 400, 500, 400};
    const int32_t point = index % 8;
    x = X[point] * (6 + state.measured) / 10;
    y = Y[point] * (11 - state.measured) / 10;
}

Result apply(State& s, int32_t op, int32_t a, int32_t b, int32_t c)
{
    if (s.status != Working || !validAction(op, a, b, c)) {
        return {static_cast<Status>(s.status), None, false};
    }
    s.warning = None;
    bool committed = false;
    switch (op) {
        case Spin:
            if (!atStage(s, uses(s, WeaveFlow) && s.spins < 4, WeaveFlow)) break;
            cadence(s);
            ++s.spins;
            committed = true;
            break;
        case Treadle:
        case Shuttle:
            if (!atStage(s, uses(s, WeaveFlow) && s.spins == 4 && s.passes < 4 &&
                             s.pedal == (op == Shuttle), WeaveFlow)) break;
            cadence(s);
            s.pedal = (op == Treadle);
            if (op == Shuttle) ++s.passes;
            committed = true;
            break;
        case Dye:
            if (!atStage(s, uses(s, DyeFlow) && a == s.profile.pigment && woven(s) && s.soakedAt < 0 && !s.marked, DyeFlow)) break;
            s.dye = a;
            s.rinsed = 0;
            committed = true;
            break;
        case Immerse:
            if (!atStage(s, uses(s, DyeFlow) && s.dye && s.soakedAt < 0 && !s.rinsed, DyeFlow)) break;
            s.soakedAt = s.tick;
            s.soakGood = 0;
            break;
        case Rinse:
            if (!atStage(s, s.soakedAt >= 0, DyeFlow)) break;
            if (s.heat < HeatLow) warn(s, DyeCold);
            if (s.heat > HeatHigh) warn(s, DyeHot);
            if (s.soakGood < SoakMin) warn(s, ShortSoak);
            if (s.tick - s.soakedAt > SoakMax) warn(s, LongSoak);
            s.soakedAt = -1;
            s.rinsed = 1;
            break;
        case Measure:
            if (atStage(s, uses(s, SewFlow) && a == s.profile.shape && woven(s) && dyed(s) && !s.marked, SewFlow)) s.measured = a;
            break;
        case Mark:
            if (!atStage(s, s.measured && !s.marked, SewFlow)) break;
            s.marked = 1;
            committed = true;
            break;
        case Cut: {
            if (!atStage(s, s.marked && s.cuts < s.profile.points, SewFlow)) break;
            int32_t x, y;
            cutPoint(s, s.cuts, x, y);
            if (!inRange(a - x, -100, 100) || !inRange(b - y, -100, 100)) {
                warn(s, OutsidePattern);
                break;
            }
            ++s.cuts;
            committed = true;
            break;
        }
        case Pin:
            if (atStage(s, s.marked && s.cuts == s.profile.points && !s.pinned, SewFlow)) s.pinned = 1;
            break;
        case StraightStitch:
        case ReinforcedStitch: {
            const bool reinforce = s.stitches == s.profile.points - 1;
            if (!atStage(s, s.pinned && s.stitches < s.profile.points &&
                             reinforce == (op == ReinforcedStitch), SewFlow)) break;
            cadence(s);
            ++s.stitches;
            break;
        }
        case Tie:
            if (atStage(s, s.pinned && s.stitches == s.profile.points && !s.tied, SewFlow)) s.tied = 1;
            break;
        case SetHeat:
            if (uses(s, DyeFlow) || uses(s, PressFlow)) s.heat = a;
            break;
        case GripIron:
            if (!uses(s, PressFlow)) { warn(s, WrongStep); break; }
            if (a == Body && s.iron >= BareHandLimit) { warn(s, WrongStep); break; }
            s.grip = a;
            break;
        case Press:
            if (!atStage(s, uses(s, PressFlow) && s.grip && woven(s) && dyed(s) && sewn(s) &&
                             s.presses < 2, PressFlow)) break;
            if (s.iron < IronLow) warn(s, IronCold);
            if (s.iron > IronHigh) warn(s, IronHot);
            ++s.presses;
            committed = true;
            break;
        case ReleaseIron:
            cancelDrag(s);
            break;
        case CancelGesture:
            cancelDrag(s);
            s.soakedAt = -1;
            s.soakGood = 0;
            break;
        case FinishFold:
        case FinishHang:
            if (!woven(s) || (uses(s, DyeFlow) && !s.rinsed) ||
                (uses(s, SewFlow) && !s.tied) || (uses(s, PressFlow) && s.presses < 2)) {
                warn(s, WrongStep);
                break;
            }
            s.status = dyed(s) && sewn(s) && (op == FinishHang) == (s.profile.display != 0) ? Complete : WrongProduct;
            committed = true;
            break;
    }
    return {static_cast<Status>(s.status), static_cast<Warning>(s.warning), committed};
}

}  // namespace tailor
