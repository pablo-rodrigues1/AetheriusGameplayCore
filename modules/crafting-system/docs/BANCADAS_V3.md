# Bancadas V3 para homologação

O pacote CommonJS `@aetherius/crafting-system` oferece o executor do servidor para Artífice, Cozinheiro, Alfaiate e Curtidor. A integração começa **desligada**. Importar o pacote não abre sessões nem instala callbacks. O pacote é distribuído separadamente do bundle principal. O aceite em jogo ainda está pendente.

O [Acervo](https://github.com/pablo-rodrigues1/AETHERIUS-ACERVO-DE-INFORMACOES/blob/main/02-sistemas/estacao-artesaos/README.md) registra as decisões. A [entrega privada](https://github.com/pablo-rodrigues1/Aetherius_Workstation_System/tree/v3.0.0-local-12-12) contém os adaptadores de integração, os testes que exigem o host, o cliente e o guia. Os seis mods estão na [pré-release](https://github.com/pablo-rodrigues1/Aetherius_Workstation_System/releases/tag/v3.0.0-local-12-12).

## Fronteira do servidor

1. Aplique a [migration 0015](../../../database/migrations/0015_gc_artificer_pending_failures.sql) pelo runner do Core no mesmo schema do host. Ela preserva a tabela de falhas pendentes de instalações anteriores. Confira a estrutura antes de reutilizá-la. Crie o store com `createPgPendingFailureStore({ pool, schema })`. O método `ready()` apenas verifica acesso.
2. No boot, `loadCatalog()` lê as 25 definições por carreira e grau. Valida identificadores, custos, quantidades e rotas e retorna um Map com 3.874 das 4.278 receitas. As dez receitas sem custo do Ferreiro estão desativadas. O Ferreiro conserva seu executor. A água do Cozinheiro é a única receita gratuita e o governador deve atribuir zero XP a ela.
3. O adapter do host resolve as StableFormKeys contra a versão da load order, valida requisitos e cria os registros de execução com `definitionId`, `stationKey`, `output.key`, `inputs[].key` e `alternatives`. Não exponha o Map ao cliente. A presença de uma definição no Map não dá permissão de uso.
4. Monte `createArtificerBench({ mp, benchPort, pendingFailures, deathHooks })` somente após verificar as capacidades do host. O contrato de referência está em [host.patch](https://github.com/pablo-rodrigues1/Aetherius_Workstation_System/blob/v3.0.0-local-12-12/01_SERVIDOR/patches/host.patch). O host fornece identidade, distância, vida, estação, inventário e filiação ao Colégio. Em `benchPort.prepare`, consulte o governador, revalide a estação e chame `selectRecipe(linhasAutorizadas, profissaoAtiva, recipeId)`. Recuse retorno nulo. O Animarium oferece uma única entrada virtual. Somente o replay pode determinar o grau da pedra.
5. `acquire` deve validar e travar o inventário de forma atômica. O cliente só solicita uma receita e envia ações. O avaliador controla sequência, tempo, custos e resultado. `runCraft`, `recoverCraft` e `chargeFailure` devem ser idempotentes por operação. Recupere pendências por personagem antes de liberar o inventário. O [governador](../../profession-system/README.md) mantém a autoridade sobre carreira, XP, grau e vigor.
6. Mantenha o veto ao craft nativo enquanto a bancada assumir a receita. Se faltar uma capacidade, mantenha a funcionalidade desativada. Valide primeiro no servidor local e avance por audit, shadow e canary antes de ativar.

## Configuração e verificação

Os [catálogos](../v3/definitions/catalog) controlam custos, produtos, graus e disponibilidade. A [chance de preservação](../v3/definitions/balance.json) em resultado perfeito começa em 20%, com validação inteira de 0 a 100. Os [gabaritos](../v3/avaliador-v3/data/gabaritos) e a [tabela de tempos mínimos](../v3/sim-v3/include/sim/minimums.h) são versionados. Mudanças da simulação exigem nova verificação de paridade, atualização conjunta de WASM e DLLs e revisão do manifesto.

Na raiz de uma cópia isolada do Core, com Node 22.14 e npm, execute

```sh
npm ci
node node_modules/typescript/bin/tsc -p modules/damage-system/compiler/tsconfig.json
npm run build
npm run typecheck
npm test --workspace @aetherius/crafting-system
npm run build --workspace @aetherius/crafting-system
```

O último comando gera `modules/crafting-system/dist/v3` após validar o catálogo e carregar a simulação sem imports. O build geral usa cópias temporárias para os pacotes. A suíte geral `npm test` exige os exports B2, a árvore de dados do host e o banco de testes do Core.

Para reproduzir o WASM com Zig 0.13.0 e comparar os 17 cenários com o executável nativo no Windows, execute em `modules/crafting-system/v3` com PowerShell 7 e VS 2026

```powershell
./sim-v3/build-wasm.ps1
cmake -S sim-v3 -B ../dist/native -G 'Visual Studio 18 2026' -A x64
cmake --build ../dist/native --config Release
ctest --test-dir ../dist/native -C Release
node sim-v3/tests/parity_v3.mjs wasm/sim.wasm ../dist/native/Release/sim_test.exe
```

O núcleo de simulação deriva de AetheriusForja e Hearthbrew, de evodube. O [código correspondente](../v3/sim-v3) e a [licença GPL-3.0](../v3/sim-v3/LICENSE.txt) acompanham o WASM do servidor. A versão de 12/12/2026 adapta a simulação às quatro bancadas com replay determinístico (SIM_VERSION 5).
