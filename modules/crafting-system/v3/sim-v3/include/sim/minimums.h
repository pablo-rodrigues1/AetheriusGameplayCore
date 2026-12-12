#pragma once
// Única tabela de calibração, lida também por avaliador-v3/minimums.cjs.
// Inteiros decimais. Recompilar DLL e WASM juntos ao mudar a simulação.
// Ticks a 20 Hz. Só contam ticks na faixa térmica da fase atual.
namespace sim::minimum {
constexpr int PotTicks = 160;
constexpr int PotStirs = 3;
constexpr int OvenTicks = 200;
constexpr int GrillTicks = 140;
constexpr int GrillSideTicks = 1; // exposição mínima em cada face, além do total
constexpr int BrewTicks = 200;
constexpr int StillFermentTicks = 200;
constexpr int StillHeatTicks = 180;
constexpr int PrepWork = 4; // preparo de mesa, forno e grelha. Água não exige trabalho.
constexpr int StripsCoverage = 750; // milésimos do contorno
constexpr int DryTicks = 80;
constexpr int DryIdealStart = 120;
constexpr int DryIdealEnd = 200;
constexpr int StretchPulls = 3; // por borda, nas quatro bordas
constexpr int SewingParts = 4; // partes distintas. Pontos extras são acabamento.
constexpr int SewingPoints = 1; // por parte
constexpr int TraceDelta = 40; // mm por eixo a cada tick
constexpr int TraceTicks = 1200; // orçamento acumulado de amostras por sessão
}
