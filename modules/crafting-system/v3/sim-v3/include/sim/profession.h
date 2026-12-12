#pragma once
#include "fixed.h"

namespace sim {

enum Profession : uint8_t { ARTIFICER = 0, COOK = 1, TAILOR = 2, TANNER = 3 };
constexpr int32_t PROFESSION_RECIPE_WORDS = 16;
constexpr int32_t PROFESSION_STATE_WORDS = 64;

struct Action;
struct ForgeSim;

// A função devolve false para operação ou parâmetros inválidos. Erros
// recuperáveis de jogo são aceitos e descritos com professionEvent().
struct ProfessionDriver {
    Profession id;
    bool (*validate)(const int32_t* recipe);
    void (*init)(ForgeSim&);
    bool (*apply)(ForgeSim&, const Action&);
    void (*step)(ForgeSim&);
    bool usesBase = false;
};

const ProfessionDriver* professionDriver(int32_t id);
constexpr int32_t professionFirstOp(int32_t id) { return 900 + 100 * id; }

} // namespace sim
