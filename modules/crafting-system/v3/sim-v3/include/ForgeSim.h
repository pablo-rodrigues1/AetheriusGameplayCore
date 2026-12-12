#pragma once

#include "ForgeFixed.h"

namespace artifice::v3 {

struct HearthSpec {
    int32_t rankTier;
    int32_t materialTier;
    int32_t coalRequired;
    uint8_t smeltMode;
    uint8_t alreadyHeated;
};

// Primeira parte do porte de af::ForgeSim. Um único estado da fornalha
// deve alimentar as etapas de metal e fundição quando forem integradas.
class Hearth {
public:
    void Init(HearthSpec spec);
    bool AddCoal();
    bool PumpBellows(Fixed strength = kOne);
    bool SetBellowsPulling(bool pulling);
    void Step();

    Fixed Temperature() const { return temperature_; }
    Fixed BellowsPosition() const { return bellows_; }
    Fixed CoalFuel() const { return coalFuel_; }
    bool IsHeated() const { return heated_; }
    bool Overheating() const { return overheating_; }
    bool CoalLowWarning() const { return coalLowWarning_; }
    Fixed Air() const { return air_; }
    bool HasCoal() const;

    template <class Visitor>
    void Visit(Visitor& v)
    {
        v.i32(spec_.rankTier); v.i32(spec_.materialTier); v.i32(spec_.coalRequired);
        v.u8(spec_.smeltMode); v.u8(spec_.alreadyHeated);
        v.i32(heatLow_); v.i32(heatHigh_); v.i32(forgeCap_); v.i32(heatHoldTarget_);
        v.i32(coalAdded_); v.i32(coalFuel_); v.i32(temperature_);
        v.i32(air_); v.i32(bellows_); v.i32(heatHoldQuarterTicks_);
        v.u8(autoStroke_); v.u8(pulling_); v.u8(coalWarned_);
        v.u8(coalLowWarning_); v.u8(overheating_); v.u8(heated_);
    }

private:
    bool CanPullBellows() const;

    HearthSpec spec_;
    Fixed heatLow_;
    Fixed heatHigh_;
    Fixed forgeCap_;
    int32_t heatHoldTarget_;
    int32_t coalAdded_;
    Fixed coalFuel_;
    Fixed temperature_;
    Fixed air_;
    Fixed bellows_;
    int32_t heatHoldQuarterTicks_;
    uint8_t autoStroke_;
    uint8_t pulling_;
    uint8_t coalWarned_;
    uint8_t coalLowWarning_;
    uint8_t overheating_;
    uint8_t heated_;
};

}  // namespace artifice::v3
