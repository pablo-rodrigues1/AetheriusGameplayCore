// Aritmetica de ponto fixo Q16.16 em int64_t (DESIGN_MINIGAME v2 §1.2).
// Regras: sem float, sem >> em valores com sinal, divisao com arredondamento
// simetrico em torno de zero, clamp explicito. Sem dependencia de libc.
#pragma once
#include <stdint.h>

namespace sim {

typedef int64_t q_t;

constexpr int64_t QONE = 65536;

// inteiro -> Q16.16
constexpr q_t Q(int64_t x) { return x * QONE; }
// fracao num/den -> Q16.16 (constantes; arredonda ao mais proximo)
constexpr q_t QF(int64_t num, int64_t den) { return (num * QONE + den / 2) / den; }

// (a + sign(a)*b/2) / b, com b > 0 (se b < 0, troca os sinais).
inline int64_t qdiv(int64_t a, int64_t b) {
    if (b < 0) { a = -a; b = -b; }
    return a >= 0 ? (a + b / 2) / b : -((-a + b / 2) / b);
}
inline q_t qmul(q_t a, q_t k) { return qdiv(a * k, QONE); }
inline int64_t clampi(int64_t v, int64_t lo, int64_t hi) { return v < lo ? lo : (v > hi ? hi : v); }
inline int64_t absi(int64_t v) { return v < 0 ? -v : v; }
inline int64_t mini(int64_t a, int64_t b) { return a < b ? a : b; }
inline int64_t maxi(int64_t a, int64_t b) { return a > b ? a : b; }
// Q16.16 -> inteiro arredondado
inline int32_t qint(q_t a) { return (int32_t)qdiv(a, QONE); }

// PRNG xorshift32 (sem RNG do sistema). Seed 0 e trocada por constante.
inline uint32_t xorshift32(uint32_t& s) {
    if (s == 0) s = 0x9E3779B9u;
    s ^= s << 13; s ^= s >> 17; s ^= s << 5;
    return s;
}

}  // namespace sim
