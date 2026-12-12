#pragma once
#include "cook.h"
#include "sim/step_list.h"
namespace sim::cook {
inline void describe(Steps& out, const State& s) {
    const auto& w = s.professionState;
    const int f = s.recipe.professionRecipe[0], phase = w[PhaseIndex];
    if (f < Pot || f > Water) return;
    if (f == Water) {
        out.add("Leve a garrafa à panela no fogareiro", phase == Plated);
        return;
    }
    out.add("Junte os ingredientes em ordem",
            w[ExpectedIngredient] == s.recipe.professionRecipe[1]);
    if (f == Oven || f == Grill || f == Prep) {
        out.add("Trabalhe as quatro partes", w[WorkCount] >= minimum::PrepWork);
        out.add("Dê forma ao preparo", phase != PrepPhase || w[Turned]);
    }
    if (f == Brew || f == Still) {
        out.add("Inicie a fermentação", phase != PrepPhase);
        out.add("Deixe fermentar", phase > Fermenting || w[Progress] >= minimum::BrewTicks);
    }
    const bool taken = phase >= Retrieved;
    if (f == Pot || f == Oven || f == Grill || f == Still) {
        out.add(f == Pot ? "Aqueça a panela" : f == Oven ? "Leve ao forno" :
            f == Grill ? "Leve à grelha" : "Aqueça o alambique", phase >= Heating);
        if (f == Pot) out.add("Mexa três vezes a quente", w[WorkCount] >= minimum::PotStirs);
        if (f == Grill) out.add("Doure e vire", taken || (phase == Heating && w[Turned]));
        out.add(f == Grill ? "Doure o outro lado" : f == Still ? "Destile a bebida" : "Mantenha o calor",
            taken || (phase == Heating && w[Progress] >= MinimumTicks[f] &&
            (f != Grill || (w[Turned] && w[Progress] > w[TurnProgress]))));
    }
    out.add(f == Pot ? "Retire com a concha" : f == Oven ? "Retire com a pá" :
        f == Grill ? "Retire com o garfo" :
        f == Prep ? "Transfira o preparo" : "Recolha no copo", taken);
    out.add("Sirva", phase == Plated);
}
}
