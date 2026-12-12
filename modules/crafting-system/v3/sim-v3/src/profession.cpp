#include "sim/profession.h"

namespace sim {

#define PROFESSION_DRIVER(id, getter) const ProfessionDriver& getter();
#include "profession-registry.inc"
#undef PROFESSION_DRIVER

const ProfessionDriver* professionDriver(int32_t profession) {

#define PROFESSION_DRIVER(id, getter) if (profession == static_cast<int32_t>(Profession::id)) return &getter();
#include "profession-registry.inc"
#undef PROFESSION_DRIVER
    (void)profession;
    return nullptr;
}

} // namespace sim
