# AetheriusUI Northstar — o que toca no GameplayCore

> Documentação do sistema no Acervo Aetherius: [02-sistemas/northstar](https://github.com/pablo-rodrigues1/AETHERIUS-ACERVO-DE-INFORMACOES/blob/main/02-sistemas/northstar/README.md). Repositório da interface (ainda não publicado): https://github.com/pablo-rodrigues1/AetheriusUI_Northstar.

Estado em 29/11/2026. A Northstar roda só no ambiente local de teste do dev; nada foi integrado ao servidor oficial. **Nenhum arquivo de código deste repositório foi alterado.** Este documento lista o que a interface lê do Core, o que ela **não** escreve e as decisões de profissões que afetam as especificações dos módulos daqui.

## O que é

Padrão de interface do Aetherius com o visual do Norden UI, fonte Sovngarde e pt-BR, e política **nativo-primeiro**: inventário, magia, favoritos, baús, mapa, ficha do personagem e lista de receitas das bancadas usam os menus do jogo (SWF); o CEF do Skyrim Platform fica para Classe, Sobrenatural, Grupo, Casas, Loja e as oficinas das profissões. Meridian UI, Prisma UI e Untarnished saem. O TAB abre o Tween Menu no lugar do radial CEF. A UI continua só enviando intenções; o servidor é dono do estado.

## Pontos de contato com o Core

| Dado | Fonte no Core | Onde a Northstar mostra | Acesso |
|---|---|---|---|
| Classe escolhida | `gc_character_class` (migration `0006`) + nome, arquétipo e descrição de `modules/class-system/config/classes-config.json` | Character Menu SE (aba Personagem, `InfoHolder.attrClass`) e tela CEF CLASSE. Sem classe → "Sem classe" | Leitura |
| Nível da Classe e progresso | `gc_leveling_progress` (migration `0007`), pela mesma identidade da ficha; envia `level` e `progressPercent` | `LevelMeter` do Character Menu e losango do STB Widgets (`lvlWidget.swf` adaptado) | Leitura |
| Profissão e grau | executor `server/gameplay/professions` (fora do Core) via `aetheriusProfessionOf` + snapshot | Character Menu e filtro do menu de criação nativo | Leitura (espelho para exibição) |
| Grupo para XP | `gameplay-core-bridge.js` do servidor consulta o SkySocial (`mp.__skySocial.group`) e chama `core.awardLevelingXp` para os membros | Tela CEF de Grupo (dono: SkySocial) | Inalterado |

Regras mantidas:

- `LevelingSystem` continua o **único owner** de XP, nível e fadiga. A ficha e o losango só exibem; não há caminho de escrita a partir da interface.
- A troca de classe continua pelo comando `classes.set` do Core; a Northstar não cria comando novo.
- O XP por abates continua vindo do `gameplay-core-bridge.js` do servidor (morte decidida pelo servidor, grupo do SkySocial). Nada de XP derivado da tela.
- Nível exibido: sem classe mostra nível 1 com barra vazia; nível 40 (máximo) mostra barra cheia, como o read-model do Core.

## Contrato de dados do personagem

A Northstar propôs um contrato comum (rascunho v0, no repositório da Northstar em `docs/contrato-dados-personagem.md`) para os menus lerem o personagem de uma fonte só. Os campos que vêm do Core:

```jsonc
{
  "rev": 42,
  "class": { "id": "string|null", "name": "string|null", "level": 0, "icon": "string|null" }, // gc_character_class + gc_leveling_progress
  "professions": [ { "id": "miner", "name": "Minerador", "level": 0, "xp": 0, "xpNext": 0 } ]   // executor de profissões
}
```

- Transporte por `customPacket` (`snapshot` no login, `patch` com `rev` crescente). Pedidos de mudança mandam só a intenção (`{ requestId, action, args, expectedRev }`).
- Hoje a ficha usa o pacote `aetheriusCharacterSheet`, montado no servidor a partir dessas fontes. O contrato ainda é rascunho e precisa ser validado com o dono do Core antes de virar protocolo.

## Decisões de profissões que afetam as especificações daqui

Tomadas pelo dev entre 27 e 29/11/2026, aplicadas ao executor do servidor (`server/gameplay/professions`) no ambiente local. ADRs no Acervo: ADR-0039 a ADR-0041.

| Tema | Decisão | Especificação afetada |
|---|---|---|
| Ponte das profissões | Lista de receitas no Crafting Menu nativo, filtrada pela profissão e grau; a escolha abre a oficina CEF de receita única. Itens sem COBJ ganham receita em memória pela bridge; um arquivo liga/desliga cada um. O servidor revalida tudo no `craftingWorkshopBegin` | `crafting-system` (supressão do menu vanilla: o menu nativo vira só a lista, nunca entrega item) |
| Fazendeiro | Ferramenta = forcado `Pitchfork001/002` (`Skyrim.esm\|0F5D07/0F5D08`), desde a v0.47.0 | `gathering-system` e `profession-system` (diziam Enxada/Hoe) |
| Artífice | Novato fabrica picaretas (exceção: também no Ferreiro), forcados, bolsa `ARMOAlchSatchelLight` (1 couro + 4 tiras) e tochas | `crafting-system` e `profession-system` (diziam Enxadas) |
| Alfaiate | Atadura de Linho: 1 couro → 2 ataduras (Novato). Exceção de preparo: a receita que produz o próprio preparo não exige o preparo para começar | `crafting-system` |
| Carvão | O preparo do Artífice (`Charcoal`, `Skyrim.esm\|033760`) vem do bônus do Minerador Novato; nenhuma fonte nova | `gathering-system` |
| Picareta nórdica | `Dragonborn.esm\|0398E6` e `0206F2`: só Ferreiro Mestre, +3 `IngotEbony`; aceita como ferramenta de mineração | `profession-system` (culturais do Mestre) e `gathering-system` (ferramentas) |
| Cozinheiro | 64 receitas sem estação seguem indisponíveis (57 sem ingredientes); panela, forno e moinho por keyword | `crafting-system` |
| Herbalista | 107 plantas botânicas governadas (60 s agachado, distância 300, estoque 1, recarga 72 h, bolsa). Trigo, produtos animais e maços pendurados ficam vanilla | `gathering-system` |

Validado em jogo pelo dev: Ferreiro (catálogo nativo e abertura da oficina), Minerador e nível da Classe no Character Menu. O resto aguarda reteste.

## Impacto no `class-system` (baseline)

O `modules/class-system/` guarda a apresentação Meridian de classes e grupos. Com a Northstar o Meridian sai do cliente; essa apresentação passa a ser só referência histórica. A tela CLASSE segue em CEF, e uma versão SWF está bloqueada até haver os fontes SWF da base CEF.
