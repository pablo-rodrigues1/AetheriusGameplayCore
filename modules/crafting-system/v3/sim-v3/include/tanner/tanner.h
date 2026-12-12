#pragma once

#include "sim/sim.h"

namespace sim::tanner {

enum Operation : int32_t {
    Scrape = 1200,
    StretchHide,
    TreatHide,
    SizeMetal,
    StitchTimed,
    FitBuckle,
    Rivet,
    BaseFirst = 1220,
    Trace = 1261,
};

enum Stage : int32_t {
    Scraped = 1,
    OnRack,
    HideTreated,
    MetalSized,
    SeamStitched,
    BuckleFitted,
    Riveted,
};

constexpr uint16_t WarningEvent = 1201;
constexpr uint16_t StageDone = 1202;
enum Flow : int32_t { Tan = 1, Strips, Sew, Metal, Assemble, General };
constexpr int32_t DryMinTicks = minimum::DryIdealStart;
constexpr int32_t DryMaxTicks = minimum::DryIdealEnd;
constexpr int32_t SeamMinTicks = 6;
constexpr int32_t SeamMaxTicks = 18;

enum StateWord : int { ScrapeMask, RackTick, LastStitch, SeamMask, Sized, Treated, Rivets, Quenched, Soaked };

}  // namespace sim::tanner
