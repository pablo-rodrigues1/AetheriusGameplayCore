#include "cook/cook.h"

#include <cstdio>

int main() {
    int flow, ingredientCount, rank;
    if (std::scanf("%d %d %d", &flow, &ingredientCount, &rank) != 3) return 1;
    sim::Recipe recipe{};
    recipe.profession = sim::COOK;
    recipe.rankTier = static_cast<uint8_t>(rank);
    recipe.professionRecipe[0] = flow;
    recipe.professionRecipe[1] = ingredientCount;
    sim::Bench bench;
    if (!bench.openProfession(recipe, 123)) return 2;
    sim::Action a{};
    while (std::scanf("%d%d%d%d%d", &a.tick, &a.op, &a.a, &a.b, &a.c) == 5) {
        bench.apply(a);
        std::printf("%016llx", static_cast<unsigned long long>(bench.hash()));
        for (int i = 0; i < bench.evCount; ++i) {
            const auto& e = bench.ev[i];
            std::printf(" %d,%u,%d,%d,%d", e.tick, static_cast<unsigned>(e.type), e.a, e.b, e.c);
        }
        std::putchar('\n');
        bench.clearEvents();
    }
    uint8_t bytes[sim::SAVE_MAX];
    const auto n = bench.save(bytes, sim::SAVE_MAX);
    sim::Bench copy;
    return copy.load(bytes, n) && copy.hash() == bench.hash() ? 0 : 3;
}
