#pragma once

#include "sim/profession.h"
#include "tailor/simulation.h"

namespace tailor {
State readState(const int32_t* words);
}

namespace sim {
const ProfessionDriver& tailorDriver();
}
