#pragma once
#include "sim.h"
namespace sim {
struct Steps {
    int count{}, current{};
    const char* text[16]{};
    bool done[16]{};
    void add(const char* label, bool complete) {
        if (count >= 16) return;
        text[count] = label;
        done[count++] = complete;
    }
};
inline bool shaped(const State& s) {
    for (int i = 0; i < s.recipe.zones; ++i)
        if (s.piece.shape[i] < 1000) return false;
    return true;
}
}
