# Dados de golpe, cache da API e smoke pela UI

## Quando usar

Novo golpe/movimento, correção mecanica de golpe existente (especialmente recuo/drenagem/efeito secundario) e mudanca de esquema em `Move` exigindo versao de cache.

## Procedimento

1. **Fonte da regra em dados, não em handler especial**: recuo por dano em `data/moves/categories.ts` (`DAMAGE_RECOIL_MOVES`), recuo fixo em `HP_RECOIL_MOVES`. O motor aplica genericamente `move.recoilType`/`move.recoilValue`; não crie um segundo caminho no pipeline.
2. Traduza o golpe e a descrição em `data/translations/<tipo>.ts` e `data/translations/descriptions/<tipo>.ts`. O `MoveButton` usa `MOVE_TRANSLATIONS` e `MOVE_DESCRIPTIONS` antes do campo do golpe.
3. `data/moves/effects/<tipo>.ts` é apenas rótulo visual/efeito secundario: `{ status: 'recoil', chance: 100 }` não substitui `DAMAGE_RECOIL_MOVES`. Para efeitos auto-aplicáveis, `applyStatus` ignora `selfEffects` (incluindo `recoil`), então o mapa não deve implementar a regra.
4. Marque `IMPLEMENTED_MOVES` em `data/dev_registry.ts` somente depois que o comportamento público estiver provado por teste.
5. Versão de cache: bump de chave só quando `Move` ganha campo MECÂNICO que o registro antigo não pode ter (recuo, dano, multi-hit): `move_details_${moveUrl}` -> `move_details_v2_${moveUrl}`, e a cache antiga fica inacessível de propósito. Quando a falta no registro antigo é só RÓTULO/tradução, não crie cache paralela nem bumpei chave: na leitura do cache, atualize `displayName`/`description`/`effect` a partir dos dicionários atuais (`cachedMove.effect = MOVE_EFFECTS[cachedMove.name]` quando existir), preservando `pp`, `uses`/`maxUses` e os demais campos. Teste as duas pontas: registro antigo sem efeito recebe o efeito atual sem novo fetch, e a segunda chamada continua vindo do cache com tradução e PP preservados.
6. Replay: tradução + rótulo visual + cache SEM mudança de regra => NÃO bump. Regra de batalha mudou (ou teste revelou correção real) => suba `REPLAY_ENGINE_REVISION`; `REPLAY_FORMAT_VERSION` permanece. Renomeie o teste de revisão para a nova, atualize suites que fixam o valor (`logEvents`, guardas de matriz) e não crie tolerância nova.

## Testes

- Monte o golpe no teste com os campos lidos do próprio mapa de dados (`MOVE_EFFECTS`, `DAMAGE_RECOIL_MOVES`, `HIGH_CRIT_MOVES`); assim o teste falha se o dado sumir.
- Derive dano do HP anterior menos o HP final (não fixe número frágil) e asserte recuo `Math.floor(dano * valor)`.
- Prove interações por comparação com controle do mesmo cenário: Magic Guard, Rock Head, Reckless, Sheer Force, alvo protegido, imunidades existentes e KO simultâneo.
- PRNG: compare o cursor contra um controle do MESMO caminho mecânico. Efeito com sorteio (paralisia, flinch, tóxico) gasta 1 draw esperado; status com return antecipado no `secondaryEffectRouter` (`high-crit`, `always-crit`, `recharge`) não gasta draw nenhum — e um golpe SEM `effect` cai no sorteio genérico de chance (`nextBattleRandom` com chance 0) e gasta 1 draw, então "remover o rótulo" NÃO é controle neutro de PRNG. Recuo em si não sorteia.
- Golpe cujo efeito é só RÓTULO (alta chance de crítico): a regra continua vindo de `HIGH_CRIT_MOVES` via `getCritStage` — prove que `getCritStage` devolve o estágio mesmo com o `effect` removido (o rótulo não é a fonte da regra) e que não há crítico forçado varrendo ~48 seeds e afirmando que existem turnos com e sem `critical-hit`. Controle de cursor/dano: outro golpe JÁ implementado com o MESMO status de efeito, montado com o mesmo perfil de dano (tipo/poder/precisão/classe) — cursor e dano devem bater. `displayName`/`description` não entram em `canonicalMove`, então hash com rótulos em pt-BR == hash com rótulos em inglês; `effect` entra no hash.
- Em teste de cliente/API sem IndexedDB, mocke o pacote `idb-keyval` — mockar `services/api/cache` não substitui o módulo importado internamente por `client.ts`. Lembre do prefixo `poke_v1_` nas chaves reais.
- Não use `npx vitest run --reporter=basic`: neste ambiente o reporter customizado não carrega. Use o reporter padrão.
- Literal pt-BR se confere por igualdade exata: copie o nome/descrição do próprio mapa de traduções em teste e `grep` a forma correta em dados/testes/documentação antes de publicar. Grafia com uma letra a menos (`Lacração` vs `Laceração`) passa no motor e polui UI/relatório; o teste deve usar a string literal do dicionário, não uma string redigitada.

## Smoke pela UI

- Use importação Showdown para criar o cenário: selecione `showdown` em P1/P2, ajuste quantidade para 1, cole o texto no `textarea` e clique em **Importar texto**. Confirme `role=status` de sucesso e ausência de `role=alert` antes de iniciar.
- O importador é estrito: se a habilidade não pertencer à espécie, use uma habilidade que o erro listar como disponível; não invente habilidade "esperada".
- Antes de clicar no golpe, capture erros de console em `window.__errors` e restaure `console.error` só no teste/smoke que você controla.
- Descrição: o toast pode ser efêmero/não aparecer no `innerText`; capture o detalhe do evento `show-toast` disparado pelo botão "Ver descrição".
- Dois painéis Showdown (P1 verde, P2 vermelho): há dois `textarea` e dois botões **Importar texto** — índice 0 é P1 e 1 é P2. Espere cada `role=status`/`role=alert` exibir o sucesso ("✅ ... importados") E nenhum botão conter "Importando" antes de iniciar a batalha.
- Leia o painel do golpe por `button.btn-move` `textContent`: nome pt-BR + chance de acerto + `Poder: N` + `Tipo: X` + rótulo do efeito + `PP: u/m` vêm todos na mesma string — não assertions por span individual.
- Toast de descrição: instale o listener `show-toast` imediatamente antes do clique no `?` e leia `window.__toast`. Se a expressão devolver `undefined`, o resultado do `Runtime.evaluate` não traz a chave `value` ("NO VALUE") — é undefined, não falha da ferramenta.
- `process_manage(kill)` encerra pelo `session_id` devolvido por `terminal(background=true)`, não pelo PID do node impresso no start.
- Aprovação mínima: botão do golpe com nome pt-BR, poder/precisão/tipo/PP/log de recuo, dano real no alvo, recoil `floor(dano/2)` quando for o caso, zero `[role=alert]`, zero erros de console e porta do servidor liberada.

## Efeito de golpe não-secundário e aprisionamento mútuo

- Efeito físico determinístico que oficialmente NÃO é efeito secundário (ex.: Trava de Mandíbula prendendo usuário e alvo) não deve passar pelo sorteio genérico nem pelos blocos de `Overcoat`, `Shield Dust` e `Sheer Force`. Registre `effect` apenas quando servir para dado/UI/cache, mas roteie por `move.name` no `secondaryEffectRouter` ANTES desses blocos, chame o handler somente quando o golpe não foi absorvido por Substituto e retorne `{}`.
- `chance: 100` ainda gasta draw: o sorteio acontece no próprio `if (nextBattleRandom(...) * 100 < chance)`. Para efeito sem sorteio, use rota por nome/return antecipado e compare o cursor contra um controle do mesmo dano sem o efeito.
- `SheerForce.isMoveBoosted` decide por `move.effect.status`: efeito de aprisionamento precisa entrar na lista de exclusão (ou ter exceção por nome) para não ganhar bônus de poder indevido. Prove multiplicador e efeito persistindo com `Sheer Force`.
- Prender os dois lados exige limpeza mútua: `isVolatile` limpa somente quem sai de campo, então guarde a identidade do parceiro no status (ex.: `sourceId`) e apague o `cant-escape` do parceiro em `performSwitch` quando qualquer um sair. Cubra troca normal, troca forçada existente e parceiro não preso sozinho.
- Antes de aplicar aprisionamento, verifique imunidade Fantasma do usuário e do alvo e um `cant-escape` já presente em qualquer um; Substituto e proteção impedem o efeito.
- Queda de atributo no PRÓPRIO usuário como regra principal (ex.: V-create: -1 Def/DefEsp/Vel do usuário) é o inverso do aprisionamento: roteie por `move.name` ANTES dos bloqueios, mas NÃO condicione a `!hitSubstituteOnLastHit` — o Substituto absorve o dano ao alvo, não o custo do usuário, então a queda acontece mesmo assim. Consuma exatamente 1 sorteio (`nextBattleRandom` na rota) para manter paridade de cursor com o caminho genérico (chance 100) e retorne `{}` sem rodar o Stench no fim. Registre o status em `NON_BOOSTED_EFFECTS` (`SheerForce.isMoveBoosted` decide por `effect.status`, como `jaw-lock-trap`) e troque qualquer status órfão anterior (`self-atk-def-down`/`self-attack-defense-down` sem golpes) para o status novo nas três pontas: dados (`MOVE_EFFECTS`), `sheer_force.ts` e a lista de handlers ocultos do `PokemonCard`. Em teste, alvo padrão com `gooey`/`tangling-hair` contamina a queda de Velocidade de golpe de contato (Viscosidade aplica outra queda) — use habilidade neutra no alvo e prove o efeito por comparação com controle de MESMO tipo/poder (dano e cursor iguais). Branch órfão no router genérico sem nenhum golpe usando o status é código morto: ao implementar o golpe certo, substitua o branch em vez de deixar dois caminhos.

## Armadilha de ação em teste

`createMoveAction` do helper de coordinator define `tieBreaker`, mas não copia `priority` do golpe para a Action. Para testar Protect/Detect (prioridade +4) execute a ação defensora antes: construa a Action manualmente com `priority` explícito, senão o golpe de prioridade 0 pode resolver primeiro e o teste parece falhar sem falha de regra.
