#include "sim/sim.h"

#include <array>
#include <iomanip>
#include <iostream>

int main()
{
    sim::Recipe recipe{};
    recipe.profession = sim::TAILOR;
    recipe.rankTier = 1;
    for (int i = 0; i < 5; ++i) std::cin >> recipe.professionRecipe[i];
    sim::ForgeSim bench{};
    if (!bench.openProfession(recipe, 37)) return 2;
    sim::Action action{};
    while (std::cin >> action.tick >> action.op >> action.a >> action.b >> action.c) {
        bench.apply(action);
        std::array<uint8_t, 8192> saved{};
        const auto length = bench.save(saved.data(), static_cast<int32_t>(saved.size()));
        sim::ForgeSim restored{};
        if (!length || !restored.load(saved.data(), length) || restored.hash() != bench.hash()) return 3;
        std::cout << std::hex << std::setw(16) << std::setfill('0') << bench.hash() << std::dec;
        for (const auto value : bench.s.professionState) std::cout << ' ' << value;
        std::cout << ' ' << bench.evCount;
        for (int i = 0; i < bench.evCount; ++i) {
            const auto& event = bench.ev[i];
            std::cout << ' ' << event.tick << ' ' << event.type << ' ' << event.a << ' ' << event.b << ' ' << event.c;
        }
        std::cout << '\n';
        bench.clearEvents();
    }
    return 0;
}
