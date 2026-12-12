// Derived from AetheriusForja (Hearthbrew / evodube), GPL-3.0.
// See LICENSE.txt at the root of sim-v3.
#include "ForgeSim.h"

namespace artifice::v3 {

void Hearth::Init(HearthSpec spec)
{
    *this = Hearth{};
    spec_ = spec;
    coalFuel_ = kOne;
    temperature_ = 200000;
    spec_.rankTier = Clamp(spec_.rankTier, 1, 5);
    spec_.materialTier = Clamp(spec_.materialTier, 1, 6);
    spec_.coalRequired = Clamp(spec_.coalRequired, 0, 5);
    const int32_t rank = spec_.rankTier - 1;
    const int32_t material = spec_.materialTier - 1;
    const Fixed width = Clamp(200000 + 42000 * rank - 46000 * material, 90000, 380000);
    const Fixed center = 680000 + 28000 * material;
    heatLow_ = Clamp(center - width / 2, 480000, 840000);
    heatHigh_ = Clamp(center + width / 2, heatLow_ + 80000, 940000);
    heatHoldTarget_ = 4 * (144 + 11 * material);
    const Fixed metalWidth = Clamp(190000 + 38000 * rank - 42000 * material, 90000, 350000);
    const Fixed metalCenter = 720000 + 28000 * material;
    const Fixed metalLow = Clamp(metalCenter - metalWidth / 2, 520000, 860000);
    const Fixed metalHigh = Clamp(metalCenter + metalWidth / 2, metalLow + 80000, 950000);
    forgeCap_ = spec_.smeltMode ? Clamp(metalHigh - 20000, 200000, 860000) : kOne;
    if (spec_.smeltMode) {
        heated_ = spec_.coalRequired == 0;
        coalFuel_ = heated_ ? 850000 : 0;
        temperature_ = heated_ ? 520000 : 200000;
    } else if (spec_.alreadyHeated && spec_.coalRequired == 0) {
        heated_ = true;
        temperature_ = (heatLow_ + heatHigh_) / 2;
        air_ = 450000;
    }
}

bool Hearth::HasCoal() const
{
    return spec_.coalRequired == 0 ||
           (coalAdded_ >= spec_.coalRequired && coalFuel_ > 40000);
}

bool Hearth::CanPullBellows() const
{
    return bellows_ <= 5000 && !pulling_ && !autoStroke_;
}

bool Hearth::AddCoal()
{
    if (coalAdded_ < spec_.coalRequired) {
        ++coalAdded_;
        coalFuel_ = Clamp(coalFuel_ + 500000, 0, kOne);
    } else {
        coalFuel_ = Clamp(coalFuel_ + 420000, 0, kOne);
    }
    coalWarned_ = false;
    return true;
}

bool Hearth::PumpBellows(Fixed strength)
{
    if (!CanPullBellows() || !HasCoal()) {
        return false;
    }
    autoStroke_ = true;
    air_ = Clamp(air_ + Mul(200000, Clamp(strength, 250000, 1500000)), 0, kOne);
    return true;
}

bool Hearth::SetBellowsPulling(bool pulling)
{
    if (pulling && !CanPullBellows()) {
        return false;
    }
    pulling_ = pulling;
    return true;
}

void Hearth::Step()
{
    coalLowWarning_ = false;
    overheating_ = false;
    if (pulling_ || autoStroke_) {
        const Fixed previous = bellows_;
        bellows_ = Clamp(bellows_ + 65000, 0, kOne);
        if (HasCoal()) {
            air_ = Clamp(air_ + Mul(bellows_ - previous, 360000), 0, kOne);
        }
        if (bellows_ >= 999000) {
            autoStroke_ = false;
            pulling_ = false;
        }
    } else {
        bellows_ = Clamp(bellows_ - 57500, 0, kOne);
    }

    if (spec_.coalRequired > 0 && coalAdded_ >= spec_.coalRequired && temperature_ > 320000) {
        const Fixed burnRate = 14500 + Mul(24000, air_);
        coalFuel_ = Clamp(coalFuel_ - Mul(burnRate, kTick), 0, kOne);
        if (coalFuel_ < 280000 && !coalWarned_) {
            coalWarned_ = true;
            coalLowWarning_ = true;
        }
    }

    air_ = Clamp(air_ - 9000, 0, kOne);
    const Fixed fuelFactor = spec_.coalRequired > 0
        ? Clamp(Mul(coalFuel_, 2800000), 0, kOne) : kOne;
    const Fixed ambient = heated_ && fuelFactor > 150000
        ? 200000 + Mul(220000, fuelFactor) : 200000;
    const Fixed gain = HasCoal()
        ? Mul(Mul(air_, 265000), 350000 + Mul(650000, fuelFactor)) : 0;
    const Fixed loss = Mul(temperature_ - ambient, heated_ ? 75000 : 110000);
    temperature_ = Clamp(temperature_ + Mul(gain - loss, kTick), 200000, forgeCap_);

    if (spec_.smeltMode) {
        heated_ = heated_ || (HasCoal() && temperature_ >= 480000);
    } else if (!heated_) {
        if (temperature_ >= heatLow_ && temperature_ <= heatHigh_) {
            heatHoldQuarterTicks_ += 4;
        } else if (temperature_ > heatHigh_) {
            overheating_ = true;
        } else if (heatHoldQuarterTicks_ > 0) {
            --heatHoldQuarterTicks_;
        }
        heated_ = heatHoldQuarterTicks_ >= heatHoldTarget_;
    }
}

}  // namespace artifice::v3
