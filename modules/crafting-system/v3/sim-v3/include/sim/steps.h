#pragma once
#include "artificer_steps.h"
#include "cook/steps.h"
#include "tailor/steps.h"
#include "tanner/steps.h"

namespace sim {
// Presentation only. UTF-8 labels have static storage. current == count when complete.
inline Steps steps(const State& s) {
    Steps list{};
    switch (s.recipe.profession) {
    case ARTIFICER: describeArtificer(list, s); break;
    case COOK: cook::describe(list, s); break;
    case TAILOR: ::tailor::describe(list, s); break;
    case TANNER: tanner::describe(list, s); break;
    default: return list;
    }
    list.add("Finalizar", s.finished);
    while (list.current < list.count && list.done[list.current]) ++list.current;
    return list;
}
}
