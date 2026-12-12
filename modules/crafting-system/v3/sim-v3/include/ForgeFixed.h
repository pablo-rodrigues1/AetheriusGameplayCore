#pragma once

#include <stdint.h>

namespace artifice::v3 {

using Fixed = int32_t;
constexpr Fixed kOne = 1000000;
constexpr Fixed kTick = 50000;

constexpr int64_t RoundDiv(int64_t value, int64_t positiveDivisor)
{
    const int64_t half = positiveDivisor / 2;
    const int64_t biased = value >= 0 ? value + half : value - half;
    return biased / positiveDivisor;
}

constexpr Fixed Mul(Fixed a, Fixed b)
{
    return static_cast<Fixed>(RoundDiv(static_cast<int64_t>(a) * b, kOne));
}

constexpr Fixed Clamp(Fixed value, Fixed low, Fixed high)
{
    return value < low ? low : (value > high ? high : value);
}

}  // namespace artifice::v3
