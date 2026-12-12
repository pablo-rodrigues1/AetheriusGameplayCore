#pragma once
#include "step_list.h"
namespace sim {
inline void describeArtificer(Steps& out, const State& s) {
    const auto f = s.recipe.flags;
    const auto& p = s.piece;
    const auto& a = s.anim;
    const auto& l = s.leather;
    const auto& t = s.torch;
    if (f & RF_TORCH) {
        out.add("Prepare o cabo", t.handlePrepared);
        out.add("Triture o carvão", t.grain < GRAIN_START || t.powder);
        out.add("Aplique o pó", t.powder);
        out.add("Passe pelas brasas e retire", t.passTicks && t.loc == LOC_BENCH);
        return;
    }
    if (f & RF_LEATHER) {
        out.add("Abra o molde na mesa", s.moldLoc[MOLD_BACKPACK] == LOC_BENCH);
        out.add("Corte o couro", l.cutDone);
        out.add("Estique as bordas", l.stretched);
        bool sewn = true;
        for (auto mask : l.stitchMask) sewn = sewn && mask;
        out.add("Costure as quatro partes", sewn);
        if (f & RF_NO_PIECE) return;
    }
    if (f & RF_BOTTLE) {
        out.add("Esvazie a garrafa", !(f & RF_BOTTLE_FULL));
        out.add("Quebre a garrafa", p.form != FORM_BOTTLE);
    }
    if (f & (RF_BOTTLE | RF_THIN | RF_DELICATE)) {
        out.add("Funda e verta no molde", p.loc == LOC_MOLD || p.form == FORM_WORK);
        out.add("Desenforme com a pinça", p.form == FORM_WORK);
    }
    if (f & RF_BOTTLE) {
        out.add("Reaqueça e sopre o vidro", shaped(s));
        out.add("Insira o recipiente morno", a.vesselIn);
        out.add("Ajuste a válvula do Cálice", a.seated);
        out.add("Acenda o Animarium", s.fire[FIRE_ANIMARIUM].lit || a.sealed);
        out.add("Adicione os três sais", a.salts[0] && a.salts[1] && a.salts[2]);
        out.add("Equilibre Ígnea, Algente e Umbral", a.stabRun >= SEAL_TICKS || a.sealed);
        out.add("Sele pelo Zênite", a.sealed);
        out.add("Colha a pedra", a.harvested);
    } else if (f & RF_LEATHER) {
        out.add("Monte a fivela fria", l.assembled);
        out.add("Enrole e tensione na morsa", s.viseStep >= 2);
        out.add("Fixe a fivela", s.buckleFixed);
    } else if (f & RF_COLD_WORK) {
        out.add("Corte as hastes", s.shaftsCut);
        out.add("Modele as pontas", shaped(s));
        out.add("Encaixe as pontas", s.headsAttached);
    } else if (f & RF_DELICATE) {
        out.add("Aqueça e modele a joia", shaped(s));
        out.add("Retire rebarbas na peça ou morsa", p.deburred);
        out.add("Acerte o aro e dê polimento", s.viseStep >= 2);
        if (f & RF_GEM) {
            out.add("Encaixe a gema", p.gemPlaced);
            out.add("Crave com golpes leves", p.gemSet >= 1000);
        }
    } else {
        out.add("Aqueça e forje na bigorna", shaped(s));
        out.add("Confira no molde de ferramentas", s.checkedMold);
        out.add("Reaqueça e faça a têmpera", s.quenchDips > 0);
        out.add("Encaixe o cabo", p.handleFitted);
        out.add("Ajuste e afie na morsa", s.viseStep >= 3);
        out.add("Fixe a cunha", p.wedge >= 2);
    }
}
}
