// Constantes fisicas iniciais (DESIGN_MINIGAME v2 §2). Iguais no cliente e no
// servidor; mudar qualquer valor exige subir SIM_VERSION. Taxas "por s" do
// design viram "por tick" (20 Hz) aqui. Calibracao fina: Fase 8 (playtest).
#pragma once
#include "minimums.h"
#include "fixed.h"

namespace sim {

constexpr int32_t SIM_VERSION = 5;
constexpr int32_t TICKS_PER_S = 20;
constexpr int32_t T_AMB = 20;

// ---- Fogo (§2.1) -------------------------------------------------------------
enum FireId : uint8_t { FIRE_FORGE = 0, FIRE_SMELTER = 1, FIRE_ANIMARIUM = 2, FIRE_COUNT = 3 };

struct FireConst {
    int64_t shovelMg;   // carvao por pa (CharcoalAdd)
    int64_t b0, b1;     // consumo mg/s: b0 + b1*ember/1000
    int32_t tMax;       // °C com ember = 1000
    q_t kLag;           // relaxacao de T_fire por tick
    q_t kDecay;         // relaxacao de ember por tick
};
constexpr FireConst FIRE_C[FIRE_COUNT] = {
    // forja: k_lag 0,25/s
    {100000, 400, 1200, 1300, QF(25, 2000), QF(4, 1000)},
    // fundicao: k_lag 0,06/s
    {100000, 600, 1000, 1450, QF(6, 2000), QF(4, 1000)},
    // Animarium: k_lag 0,10/s
    {50000, 300, 600, 900, QF(10, 2000), QF(10, 1000)},
};
constexpr int64_t FUEL_MIN_IGNITE = 50000;
constexpr int32_t EMBER_IGNITE = 120;
constexpr int32_t EMBER_OUT = 50;
constexpr int32_t FORGE_EMBER_IDLE = 350;
constexpr int32_t FORGE_PUMP_GAIN = 90;
constexpr int64_t SMELTER_FUEL_FULL = 200000;
constexpr int64_t ANIM_FUEL_FULL = 50000;
constexpr int32_t ANIM_EMBER_MAX = 400;
constexpr int64_t ANIM_IGNEA_BURN = 400;  // mg/s extra com Ignea = 1000

// ---- Peca (§2.2) -------------------------------------------------------------
enum Metal : uint8_t { METAL_IRON = 0, METAL_SILVER = 1, METAL_GOLD = 2, METAL_GLASS = 3, METAL_COUNT = 4 };

struct MetalConst {
    int32_t workMin, workMax;  // janela de golpe/moldagem
    int32_t tMelt;             // ferro: T_melt de jogo (P4)
    int32_t tBurn;             // queima acima disso...
    int32_t burnTicks;         // ...por este tempo
};
constexpr MetalConst METAL_C[METAL_COUNT] = {
    {900, 1150, 1200, 1250, 60},
    {450, 650, 960, 1050, 40},
    {500, 700, 1060, 1150, 40},
    {600, 800, 1000, 1150, 60},
};

constexpr int64_t MASS_REF_MG = 1000000;   // 1 kg
// coeficientes de troca termica por tick para 1 kg (escala por massa em sim.cpp)
constexpr q_t K_FIRE = QF(10, 1000);
constexpr q_t K_AIR = QF(75, 100000);   // v2 (05-12): metade de QF(15,10000), tau ~66 s
constexpr q_t K_ANVIL = QF(225, 100000); // v2 (05-12): metade de QF(45,10000)
constexpr q_t K_WATER = QF(60, 1000);
constexpr q_t K_MOLD = QF(12, 10000);
constexpr q_t K_MAX = QF(1, 4);
constexpr int32_t STRIKE_LOSS = 8;         // °C por golpe
constexpr int32_t HAND_SAFE_T = 60;        // limite para manuseio sem ferramenta
constexpr int32_t HANDLE_SAFE_T = 150;     // cabo de madeira chamusca acima disso
constexpr int32_t VESSEL_SEAT_MAX_T = 300; // calice morno

// ---- Golpes / zonas (§2.3) ----------------------------------------------------
constexpr int32_t MAX_ZONES = 20;
constexpr int32_t ZONE_WIDTH_MM = 100;
constexpr int32_t STRIKE_MIN_TICKS = 5;     // 250 ms (§6.1.3)
constexpr int32_t BELLOWS_MIN_TICKS = 6;    // 300 ms
constexpr int32_t DEFORM_OFF_PER_FORCE = 30;
constexpr int32_t DEFORM_OVER_PER_FORCE = 20;
constexpr int32_t DEFORM_THIN_STRONG = 300;
constexpr int32_t DEFORM_DELICATE_STRONG = 200;
constexpr int32_t CRACK_FAIL = 2;

// ---- Fusao / molde (§2.4) -----------------------------------------------------
constexpr q_t K_MELT = QF(2, 10);           // meltFrac por °C acima de T_melt por tick
constexpr q_t K_SOLID = QF(35, 1000);       // solid por °C abaixo de T_melt por tick
constexpr int32_t DEMOLD_EARLY_SOLID = 700;
constexpr int32_t STICK_TICKS = 100;
constexpr int32_t DEFORM_DEMOLD_EARLY = 400;

// ---- Corte / costura (§2.5) ---------------------------------------------------
constexpr int32_t CUT_SAMPLES = 48;
constexpr int32_t CUT_HALF_W = 120;         // cavidade de referencia 240 x 160 mm
constexpr int32_t CUT_HALF_H = 80;
constexpr int32_t CUT_TOL_MM = 8;
constexpr int32_t TRACE_VMAX_MM = minimum::TraceDelta;       // mm/tick
constexpr int32_t STRETCH_PULLS = minimum::StretchPulls;        // por borda
constexpr int32_t STITCH_PARTS = 4;         // 0 borda, 1 forro, 2 alca, 3 aba

// ---- Tocha (fluxo C) ----------------------------------------------------------
constexpr int32_t GRAIN_START = 1000;
constexpr int32_t GRAIN_PER_FORCE = 60;
constexpr int32_t TORCH_MAX_TICKS = 40;     // 2 s na forja = consome
constexpr int32_t TORCH_EMBER_MAX = FORGE_EMBER_IDLE + 50;

// ---- Joia / gema --------------------------------------------------------------
constexpr int32_t POLISH_STEP = 50;
constexpr int32_t GEM_STEP = 250;

// ---- Animarium (§2.6) ---------------------------------------------------------
enum Valve : uint8_t { VALVE_CALICE = 0, VALVE_IGNEA = 1, VALVE_ALGENTE = 2, VALVE_UMBRAL = 3, VALVE_ZENITE = 4, VALVE_COUNT = 5 };
enum Salt : uint8_t { SALT_FIRE = 0, SALT_FROST = 1, SALT_VOID = 2, SALT_COUNT = 3 };
constexpr int32_t SEAT_MIN = 600, SEAT_MAX = 800;
constexpr q_t K_MIX = QF(2, 100);
constexpr q_t K_ALGENTE_COOL = QF(1, 10000); // ember perdido por unidade de Algente por tick (acoplamento)
constexpr int32_t MIN_ENERGY_PER_SALT = 100;
constexpr int32_t E_OK = 60;
constexpr int32_t STAB_UP = 10;
constexpr int32_t STAB_DOWN = 8;
constexpr int32_t STAB_DOWN_CAP = 40;
constexpr int32_t STAB_MAX = 1000;
constexpr int32_t STAB_SEAL = 900;
constexpr int32_t SEAL_TICKS = 60;
constexpr int32_t P_CRACK = 250;
constexpr int32_t ZENITE_OPEN = 500;
constexpr int32_t MAX_SALTS = 5;

}  // namespace sim
