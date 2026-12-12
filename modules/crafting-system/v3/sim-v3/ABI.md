# Contrato da bancada do Artífice · SIM_VERSION 5

Integração em desenvolvimento. A DLL inclui `include/sim/sim.h` e compila `src/sim.cpp` e `src/ForgeSim.cpp`. O servidor carrega a compilação bare das mesmas fontes com `src/sim_c.cpp`. `sim::ForgeSim` (alias de integração `sim::Bench`) mantém `init(Recipe, seed)`, `apply(Action)`, `advanceTo(tick)`, `clearEvents()`, `s`, `ev`, `hash()` e leituras de temperatura/brasas. `Recipe` conserva a disposição v2 com `rankTier` uint8 acrescentado ao final. `Open.physical.rankTier` vem do servidor (1–5). `sim_open` acrescenta rankTier depois de seed. Os demais exports C mantêm assinatura v2.

O log mantém `[tick,op,a,b,c]`. Conservar a ordem de inserção dentro do tick; só avançar física em passos de 50 ms. Drenar eventos durante o lote. Gerar hash depois de avançar até `toTick`, em 16 dígitos hex minúsculos. Larguras, enums v2 e eventos já existentes estão no cabeçalho. Os novos opcodes são:

| Op | Ação | a | b | c |
|---|---|---|---|---|
| 31 | BELLOWS_BEGIN | 0 | 0 | 0 |
| 32 | BELLOWS_END | 0 | 0 | 0 |
| 33 | HAMMER_BEGIN | 0 | 0 | alvo StrikeTarget |
| 34 | HAMMER_RELEASE | X local normalizado ×1000 | Y local normalizado ×1000 | alvo do BEGIN |
| 35 | HAMMER_CANCEL | 0 | 0 | 0 |
| 36 | QUENCH_BEGIN | 0 | 0 | 0 |
| 37 | QUENCH_RELEASE | 0 | 0 | 0 |
| 38 | VISE_SAMPLE | X local normalizado ×1000 | Y local normalizado ×1000 | flags (1 contato, 2 pedal) |
| 39 | VISE_CANCEL | 0 | 0 | 0 |

Coordenadas locais em [-1000,1000]. Emitir no máximo uma amostra de morsa por tick físico. O avaliador limita essas amostras pela cadência de ticks e pelo teto global do lote. Usar o canal `trace` para a faca. Encerrar fole, cancelar martelo e morsa ao perder foco, preservando a ordem do log. A recuperação avança os ticks sem aceitar input novo. O núcleo calcula carga, temperatura, força, acerto e qualidade. No martelo, a DLL nunca inclui força pronta. `OP_STRIKE` continua reservado a usos próprios sem bigorna. `OP_BELLOWS` com `a=FIRE_SMELTER` aplica uma soprada na fundição. Os gestos 31/32 controlam a corda da fornalha.

O render usa `s.targetX/targetY` nos alvos da bigorna, `s.charging/hammerCharge` na força, `s.submerged/quenchProgress` na têmpera e `s.viseContact/wheelSpeed` no rebolo. `hammerCharge` e `quenchProgress` usam milionésimos e `wheelSpeed` usa milésimos. `s.hearth.BellowsPosition()` retorna milionésimos. O evento `EV_QUENCH` conserva a temperatura de entrada no balde. `EV_FORGE_OVERHEAT`, `EV_HAMMER_WEAK`, `EV_HAMMER_HARD` e `EV_QUENCH_SHORT` sinalizam desvios de qualidade. `EV_COAL_LOW` sinaliza reposição. Os eventos de resultado já conhecidos continuam alimentando as regras no servidor.

### Morsa e conteúdo

- `viseGesture()` indica o gesto que o servidor reproduz. Ferramentas seguem girar → rebitar → rebolo, joias contornar → pedra e couro com fivela enrolar → tensionar. `s.viseStep`, `s.viseReps`, `s.visePhase` e `s.viseTravel` expõem o progresso. `visePhase` usa milésimos e `s.viseDirection` indica o próximo lado do zigue-zague. A sequência, a força e a qualidade são calculadas pelo núcleo. A DLL envia também a soltura (bit de contato desmarcado), no tick correspondente.
- Os eventos 79–81 são extensões de saída. `EV_VISE_WARNING(a=gesto,b=motivo)` indica 1 fora da faixa, 2 rápido demais, 3 erro de ritmo, 4 tensão excessiva, 5 roda lenta ou 6 superaquecimento. `EV_VISE_STEP(a=gesto,b=passos concluídos)` libera o próximo gesto. `EV_PROCESS_WARNING(a=op,b=motivo)` sinaliza tentativa corrigível. Esses avisos vão no rodapé vermelho. `EV_HARVEST` preserva em `a` os conjuntos efetivos de sais e fornece em `b` o tamanho limitado pelo rank.
- Geometria inteira dos gestos em `src/sim.cpp`. Rebites em `(-420,110)`, `(0,-110)`, `(420,110)`; janela do anel 560–840. Tensão parte de `(-430,0)` até `(430,0)`; contorno tem raio 630. Sempre usar as coordenadas locais da peça.
- Fundição e coleta conservam `OP_POUR`, `OP_DEMOLD`, `OP_MOLD_MOVE`, `OP_VALVE`, `OP_SALT_INSERT` e `OP_HARVEST`. Usar molde de joia na fundição de joias e molde geral para flechas, fivela e vidro. `OP_MOLD_CHECK` continua disponível no molde de ferramenta. A faca conserva o canal trace, e a costura deduplica cada ponto dentro de sua parte. Flechas registram corte de hastes e montagem separadamente.
