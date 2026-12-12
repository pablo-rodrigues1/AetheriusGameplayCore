#pragma once
#include "tanner.h"
#include "sim/step_list.h"
namespace sim::tanner {
inline void describe(Steps& out, const State& s) {
    const auto& w = s.professionState;
    const int f = s.recipe.professionRecipe[0];
    if (f == Tan) {
        out.add("Raspe os quatro painéis", w[ScrapeMask] == 15);
        out.add("Estique no curtume grande", w[RackTick] != 0);
        out.add("Deixe a pele secar", w[RackTick] && s.tick + 1 - w[RackTick] >= minimum::DryTicks);
        out.add("Trate a pele", w[Treated]);
        return;
    }
    if (f != Metal) {
        out.add("Coloque o molde na mesa", s.moldLoc[MOLD_BACKPACK] == LOC_BENCH);
        out.add(f == Strips ? "Corte as tiras" : "Corte pelo molde", s.leather.cutDone);
        if (f == Strips) return;
        out.add("Estique as bordas", s.leather.stretched);
        out.add("Costure no mini curtume", w[SeamMask] == 15);
    }
    if (f == Metal || f == Assemble) {
        out.add("Aqueça o metal", w[Soaked]);
        out.add("Modele na bigorna", s.piece.shape[0] >= s.recipe.work);
        out.add("Confira no molde de peças", w[Sized]);
        out.add("Faça a têmpera", w[Quenched]);
        if (f == Metal) return;
        out.add("Encaixe a fivela fria", s.leather.assembled);
    }
    out.add("Rebite a peça", w[Rivets]);
}
}
