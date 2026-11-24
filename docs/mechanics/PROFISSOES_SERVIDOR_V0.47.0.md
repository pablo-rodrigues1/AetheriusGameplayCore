# Profissões no servidor oficial — v0.47.0 (23/11/2026)

> Documentação no Acervo Aetherius: [02-sistemas/profissoes](https://github.com/pablo-rodrigues1/AETHERIUS-ACERVO-DE-INFORMACOES/blob/main/02-sistemas/profissoes/README.md).

Este documento registra **o que foi implementado e decidido** no servidor oficial (`AetheriusRP/aetherius-server` e `aetherius-client`, release v0.47.0) para as profissões, a partir da lista de correções da staff de 20/11/2026. Os módulos de `modules/` continuam sendo a especificação normativa; onde a implementação diverge deles, vale o que está aqui (ADR-0003 do Acervo: o código prevalece) e a divergência está registrada nos ADRs do Acervo.

Código de referência: `server/gamemode/professions/` (mundo, catálogo, pools), `server/gamemode/smelter-service.js`, `server/gamemode/refinement-service.js`, `server/ts/systems/aetheriusAlchemyUi.ts`, `server/gameplay/professions/` (governador), `client/src/services/services/aetheriusUiService.ts`, `client/ui-core/`.

## 1. Estações e oficinas

| Estação | Quem usa | Comportamento |
|---|---|---|
| Forja e Curtume (bancadas compartilhadas) | Ferreiro, Artífice, Alfaiate, Curtidor | Abre **sempre a oficina da profissão do jogador** (todas as receitas dela), com a animação vanilla da bancada (`IdleBlackSmithForgeEnter` / `IdleTanningEnter`, saída `IdleChairExitStart`). |
| Demais estações de receitas (panela, tear etc.) | Profissão dona das receitas | Outros recebem "Apenas X pode usar esta estação." |
| Amolador e bancada de armadura (refino) | Ferreiro ou Curtidor | Conferido ao ativar e de novo ao iniciar a tentativa. |
| Mesa de alquimia | Alquimista | — |
| Mesa de encantamento (WBDT 3/4) | Encantador | Menu vanilla. O Encantador segue fechado à escolha do jogador (`professionEnabled.enchanter=false`), mas **a staff pode atribuí-lo** (`assignProfession`). |
| Fundição (`CraftingSmelter`) | Minerador | Serviço próprio, ver §2. |

**Divergência com `crafting-system/docs/WORKSTATION_AUTHORIZATION_AND_RECIPE_VISIBILITY.md`:** a especificação mostrava, na bancada compartilhada, só as receitas da profissão associadas àquela bancada. Por decisão do dev, a bancada compartilhada abre a oficina inteira da profissão do jogador.

A profissão é sempre lida no servidor (`globalThis.aetheriusProfessionOf`, com cache síncrono `aetheriusProfessionCached` de 60 s invalidado na troca/atribuição via `aetheriusProfessionInvalidate`).

## 2. Fundição do Minerador

- `gamemode/smelter-service.js`, liga junto com `AETHERIUS_PROFESSIONS_WORLD`. Fica **fora do governador**: a regra de domínio não admite receitas de produção para profissões de coleta, e mudar isso exigiria alterar `config.ts`, `rules.ts` e o XP. A fundição não dá XP.
- Receitas: as 12 COBJ de minério da estação `CraftingSmelter` (`gamemode/smelter/recipes.json`, exportadas pelo houseCARL). Sucata dwemer, quebra de equipamento e reciclagem de vidro ficam de fora.
- Taxa: **3 de cada minério da receita por lingote** (Aço = 3 Ferro + 3 Coríndon; confirmado pelo dev). Coincide com `CRAFTING_ECONOMY_DEFAULTS.conversions.oreToIngot`.
- Escrita única do inventário após as esperas assíncronas; recusa com ator morto, mochila travada (`aetheriusProfessionInventoryLocked`, `skySocialInventoryLocked`) ou longe da estação.

## 3. Troca de profissão

- Ação `change` do módulo `professions` (o cliente já a chamava; o servidor não a registrava). `selectProfession(..., allowChange=true)` reaproveita `assignCareer`: zera XP e grau, auditoria `profession.self.change`.
- Recusada com carreira suspensa/revogada (`CAREER_NOT_ACTIVE`).
- **Divergência:** a especificação tratava a especialização como permanente; a troca pelo jogador passa a ser permitida.

## 4. Coleta

- **Mineração:** o cliente equipa a picareta que o jogador tem e toca `IdlePickaxeEnter` durante o ciclo.
- **Herbalismo:** `IdleKneelingEnter` (ajoelhar). O cliente bloqueia a ativação local de Flora/Tree; quem decide a colheita é o servidor (antes o jogo colhia localmente). Alcance 220 → 300 (cogumelos em troncos).
- **Fazendeiro:** ferramenta = **forcado vanilla** (`Skyrim.esm|0F5D07` Pitchfork001 ou `0F5D08` Pitchfork002), substitui a Enxada/Hoe da especificação e o item `AetheriusFarmerTools` (plugin inexistente no modpack). Animação `IdleHoe`.
- Pose enviada pelo servidor (`aetheriusGatherPose`) e executada no `update` do cliente (Papyrus não roda no `tick`).

## 5. Fazendas e pools

Implementação de `FarmSiteDefinition` da especificação:

- **13 fazendas autorizadas** (`farming-local-canary.json` → `farmSites`): centro no marcador de mapa, raio 4000, mesmo worldspace. Plantas de cultivo dentro do raio (`farmCrops`: trigo, alho-poró, repolho, batata, cabaças, ninho de galinhas) são pontos de colheita. Cota/recarga por fazenda.
- **Pools** em `gameplay/professions/config/farm-pools.json`, editável sem recompilar (relido quando o arquivo muda, checagem a cada 60 s; JSON inválido mantém a versão anterior):
  - `poolShares`: planta 50, `fixedPool` da fazenda 15, `regionalPool` da posse 20, `rotationPool` 10, `importPool` 5.
  - 39 itens = matéria-prima das receitas do Cozinheiro (ervas alquímicas são do Herbalista; caça, do Caçador).
  - `rotationPool`: 4 ciclos de 7 dias (Colheita, Leite e ovos, Pomar, Mercado de peixe), âncora 23/11/2026, `activeCycleOverride` opcional.
- **Posse por Hold** (`sites.<id>.hold`): Whiterun, Rift, Eastmarch, Haafingar, Reach, Falkreath; Pale preparado. Adaptador dinâmico: `globalThis.aetheriusFarmOwnership.register(siteId => holdKey | null)`; `null` ou hold desconhecido cai no JSON.
- Controle da staff: **só por arquivo**, por enquanto.

## 6. Refino

Parâmetros conferidos com §7–§10 do `refinement-system`: molde de couro 1/2/3, ciclos 5/10/15, falhas toleradas 3/2/0, falha total regride um tier sem destruir o item, alinhamento + sequência de teclas em 5 s. Alterado apenas o acesso (Ferreiro/Curtidor) e a leitura de nomes com acento (UTF-8 com fallback windows-1252).

## 7. Painel F7

Profissão (`profession.inspect/assign/progress.set`) não depende mais de `ENABLE_GAMEPLAY_CORE`; profissão e Sobrenatural ficam sempre em `enabledActions`; Encantador na lista de profissões atribuíveis.

## 8. Pendências

- Pools do Fazendeiro e duas correções finais da fundição sem revisão cruzada (cota dos modelos esgotada).
- Sem teste automatizado de craft completo em bancada compartilhada e de lease de fazenda multi-cultura.
- Brighthorn (`Neugrad.esp`) atribuída a Falkreath pela posição; confirmar.
- Baixas adiadas: pré-computar mapas de keyword no `onActivate`; mensagem genérica do F7 quando as profissões estão desligadas.
