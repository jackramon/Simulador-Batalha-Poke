# Nova habilidade no motor

Use quando o cartao pedir implementar/completar uma habilidade existente na PokeAPI. Nao esperte handler orfao: a habilidade so existe quando o handler e importado pelo caminho ativo e o dado pt-BR esta publicado.

## Ordem

1. Confirme o identificador oficial (PokeAPI, `ability.slug`). No codigo, procure primeiro em `data/abilities_data/` (`ABILITY_EFFECTS`) e em `services/engine/handlers/abilities/`; habilidade que aparece na UI pode ainda nao ter handler.
2. Acrescente a entrada em `ABILITY_EFFECTS` no grupo alfabetico correto, com nome e descricao em pt-BR. Isso publica o nome; nao implementa regra.
3. Crie handler dedicado `services/engine/handlers/abilities/<ability>.ts` (nunca logica inline em `movePipeline`).
4. Conecte no ponto em que a regra realmente acontece:
   - habilidade de reacao ao acerto -> `services/engine/movePipeline.ts`;
   - se a regra usa HP apos o dano e antes de restauracao de item -> chame logo depois da aplicacao do dano e ANTES de `Effects.checkConsumableItems`;
   - garanta `hitLandsOnPokemon` para Substituto nao ativar;
   - capture o HP anterior em escopo amplo, antes do `if/else` que aplica dano;
   - habilidade de entrada -> `services/engine/handlers/abilities/entry.ts`, apos a checagem de `canAbilityTrigger` (que ja corta Gas/Gastro Acid) e no grupo das que leem `lastPokemon` (Costar/Hospitalidade). Em 1v1 nao ha aliado adjacente em campo: o "aliado" de Hospitality/Costar/Curious Medicine e o Pokemon que acabou de sair (`lastPokemon`, snapshot pre-reset). Longe da troca normal, o `performSwitch` ja zera os estagios de quem sai: habilidade que limpa estagios de aliado vira no-op sem log nesse caminho e so tem efeito real no Baton Pass (estagios herdados pelo portador).
5. Aplique supressoes antes do efeito:
   - `NeutralizingGas.canAbilityTrigger(defender, state)`;
   - `MoldBreaker.suppressesAbilities(attacker.ability)`;
   - reutilize regras unicas existentes (ex.: `SheerForce.isMoveBoosted`) — nao duplique listas.
6. Ajuste `statStages` com teto (`>= 6` nao sobe) e log em pt-BR.
7. Teste em `tests/abilities/<ability>.test.ts` pelo caminho publico (`runCoordinatorTurn`), cobrindo: ativa, nao ativa, restauracao de item antes/depois, supressao, teto de estagio e draw/PRNG.
8. Se a regra muda resultado de batalha, suba `REPLAY_ENGINE_REVISION` e atualize suites que fixam a revisao.

## Armadilhas

- `hpBeforeHit` precisa estar fora do `else` que aplica dano; `prevHp` local nao vaza para o bloco de habilidade e o TypeScript acusa `Cannot find name 'prevHp'`.
- Chamada depois de `checkConsumableItems` muda a regra: Sitrus/Custap podem restaurar HP e esconder a travessia de limiar. O teste deve fixar o HP exatamente esperado pela regra.
- Dano indireto (status/clima/hazard) nao deve ativar habilidade de "quando um golpe te atinge"; prove isso com um turno sem golpe de dano.
- Mensagem de log em teste de coordenador pode nao aparecer em `finalState.logs`/`steps.state.logs`: para a literal pt-BR, chame o handler direto com um array `logs` e asserte a mensagem; para o comportamento use o coordinator.
- Supressao nao e opcional: habilidade que reage ao acerto precisa respeitar Gás Neutralizante e Mold Breaker/Teravolt/Turboblaze, senao o teste de replay pode divergir quando o adversario tem uma dessas habilidades.
- Substituto nao conta como acerto no Pokemon; use `appliedDamage > 0 && hitLandsOnPokemon`.
- Nao deixe handler em `services/engine/handlers/abilities/` sem importador. O importador ativo e `services/engine/movePipeline.ts`; nao existe `abilities/index.ts` para roteamento geral.
- Nome pt-BR de habilidade nao tem fonte oficial unica conferivel: adjetivo/ordem podem divergir entre jogos/fas. Escolha o nome, declare-o no teste e no changelog, e nao trate a escolha como "o nome oficial" sem evidencia (ex.: Remedio Curioso em `curious-medicine`, 4.6.17).
- Habilidade que limpa estagios de aliados: a regra oficial so mira aliados adjacentes, NUNCA o proprio portador (Showdown `onStart`); no 1v1, limpar o portador so via Baton Pass herdado e documentar isso no handler.
- Replay de habilidade: prove paridade com `createBattleReplay`/`appendReplayCheckpoint`/`assertReplayCheckpoint` + `hashBattleReplayState` + `randomDraws`. Habilidade sem draw extra precisa manter cursor identico.
- Suite completa antes de commitar: uma habilidade adicionada no pipeline pode expor falha em guarda de revisao (`finalMatrixCoverageGuard`) ou em `logEvents`/outros arquivos que fixam `REPLAY_ENGINE_REVISION`.

## Validacao

Focados -> `npm run test` -> `npm run lint` -> `npm run build` -> `git diff --check`. Implementacao, testes e docs no mesmo commit. Para habilidade com efeito real, atualize `REPLAY_ENGINE_REVISION` e docs no mesmo commit.
