#pragma once
#include "driver.h"
#include "sim/step_list.h"
namespace tailor {
inline void describe(sim::Steps& out, const sim::State& s) {
    const auto t = readState(s.professionState);
    const auto& p = t.profile;
    if (p.flows & WeaveFlow) {
        out.add("Fie na roca", t.spins >= 4);
        out.add("Alterne pedal e lançadeira", t.passes >= 4);
    }
    if (p.flows & DyeFlow) {
        out.add("Prepare o banho de cor", t.dye == p.pigment);
        out.add("Mergulhe o tecido", t.soakedAt >= 0 || t.rinsed);
        out.add("Enxágue o tecido", t.rinsed);
    }
    if (p.flows & SewFlow) {
        out.add("Meça o tecido", t.measured == p.shape);
        out.add("Marque o molde", t.marked);
        out.add("Corte pelo traçado", t.cuts >= p.points);
        out.add("Alfinete as partes", t.pinned);
        out.add("Costure e reforce o fim", t.stitches >= p.points);
        out.add("Arremate o fio", t.tied);
    }
    if (p.flows & PressFlow) {
        out.add("Segure o ferro pela alça", t.grip || t.presses);
        out.add("Passe os dois lados", t.presses >= 2);
    }
    out.add(p.display ? "Pendure a peça" : "Dobre a peça", t.status != Working);
}
}
