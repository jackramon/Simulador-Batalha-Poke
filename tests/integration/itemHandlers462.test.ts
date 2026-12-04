import { describe, expect, it } from 'vitest';
import { getItemPriorityMod } from '../../services/engine/handlers/items/priority';
import type { Action } from '../../types';
import { BattlePRNG } from '../../utils/prng';
import { createBagItem, createBattleState, createMove, createPlayerInventory, createPokemon } from '../factories';
import { createBattleConfig, createItemAction, createMoveAction, createSwitchAction, runCoordinatorTurn } from './coordinator.helpers';

// 4.6.2 — Auditoria dos handlers de itens pelo caminho público do coordenador.
// Os handlers já existentes (itemAction, consumíveis, Botão de Ejeção, Cartão Vermelho e
// itens de prioridade) precisam provar ativação, não ativação, consumo e supressões.
// Nada aqui cria mecânica nova: apenas exercita o wiring já implementado.

const config = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 100,
});

const strike = createMove({
  name: 'tackle',
  displayName: 'Investida',
  power: 60,
  accuracy: 100,
  uses: 10,
  maxUses: 10,
});

const lethalStrike = createMove({
  name: 'tackle',
  displayName: 'Investida',
  power: 250,
  accuracy: 100,
  uses: 10,
  maxUses: 10,
});

const runTurn = (
  initialState: ReturnType<typeof createBattleState>,
  actions: { p1Action?: Action; p2Action?: Action },
  seed: number,
  chooseForcedSwitch?: Parameters<typeof runCoordinatorTurn>[0]['chooseForcedSwitch'],
) => runCoordinatorTurn({
  seed,
  initialState,
  p1Action: actions.p1Action,
  p2Action: actions.p2Action,
  config,
  chooseForcedSwitch,
});

const hasSwitchPrompt = (steps: ReturnType<typeof runCoordinatorTurn>['steps'], player: 1 | 2) =>
  steps.some(step => step.phase === 'switch-forced' && step.switchPrompt?.player === player);

describe('4.6.2 itens da mochila e consumíveis segurados', () => {
  it('usa a Poção no alvo da instância e desconta uma unidade do inventário', () => {
    const active = createPokemon({ name: 'Ativo', hp: 50, maxHP: 100 });
    const foe = createPokemon({ name: 'Oponente', hp: 100, maxHP: 100 });
    const initialState = createBattleState([active], [foe], {
      p1Inventory: createPlayerInventory({ items: [createBagItem({ id: 'potion', quantity: 2 })] }),
    });
    const action = createItemAction(active, active.id, 'potion', 1);
    action.data.targetInstanceId = active.instanceId;

    const result = runTurn(initialState, { p1Action: action }, 4620);

    expect(result.completed).toBe(true);
    expect(result.finalState.team1[0].hp).toBe(70);
    expect(result.finalState.p1Inventory.items).toEqual([{ id: 'potion', quantity: 1 }]);
    expect(result.finalState.p2Inventory.items).toEqual([]);
  });

  it('cura status com Cura Total e consome o item do inventário correto', () => {
    const active = createPokemon({
      name: 'Ativo',
      hp: 80,
      maxHP: 100,
      statusEffects: { burn: { turns: 1 }, poison: { turns: 1 } },
    });
    const foe = createPokemon({ name: 'Oponente', hp: 100, maxHP: 100 });
    const initialState = createBattleState([active], [foe], {
      p2Inventory: createPlayerInventory({ items: [createBagItem({ id: 'full-heal', quantity: 1 })] }),
    });
    const action = createItemAction(foe, foe.id, 'full-heal', 2);
    action.data.targetInstanceId = foe.instanceId;

    const result = runTurn(initialState, { p2Action: action }, 4621);

    expect(result.finalState.team2[0].statusEffects).toEqual({});
    expect(result.finalState.p1Inventory.items).toEqual([]);
    expect(result.finalState.p2Inventory.items).toEqual([]);
  });

  it('equipa um item da mochila, marca hadItem e libera o travamento do item anterior', () => {
    const active = createPokemon({ name: 'Ativo', hp: 100, maxHP: 100, heldItem: 'choice-band', lockedMove: 'tackle' });
    const foe = createPokemon({ name: 'Oponente', hp: 100, maxHP: 100 });
    const initialState = createBattleState([active], [foe], {
      p1Inventory: createPlayerInventory({ items: [createBagItem({ id: 'leftovers', quantity: 1 })] }),
    });
    const action = createItemAction(active, active.id, 'leftovers', 1);
    action.data.targetInstanceId = active.instanceId;
    action.data.isGive = true;

    const result = runTurn(initialState, { p1Action: action }, 4629);

    expect(result.finalState.team1[0].heldItem).toBe('leftovers');
    expect(result.finalState.team1[0].hadItem).toBe(true);
    expect(result.finalState.team1[0].lockedMove).toBeNull();
    expect(result.finalState.p1Inventory.items).toEqual([]);
  });

  it('revive o reserva desmaiado com o Reviver e preserva o ativo', () => {
    const active = createPokemon({ name: 'Ativo', hp: 100, maxHP: 100 });
    const reserve = createPokemon({ name: 'Reserva', hp: 0, maxHP: 100, isFainted: true });
    const foe = createPokemon({ name: 'Oponente', hp: 100, maxHP: 100 });
    const initialState = createBattleState([active, reserve], [foe], {
      p1Inventory: createPlayerInventory({ items: [createBagItem({ id: 'revive', quantity: 1 })] }),
    });
    const action = createItemAction(active, reserve.id, 'revive', 1);
    action.data.targetInstanceId = reserve.instanceId;

    const result = runTurn(initialState, { p1Action: action }, 4622);

    expect(result.finalState.team1[1].isFainted).toBe(false);
    expect(result.finalState.team1[1].hp).toBe(50);
    expect(result.finalState.team1[0].hp).toBe(100);
    expect(result.finalState.p1Inventory.items).toEqual([]);
  });

  it('ativa a Fruta Sitrus abaixo de 50% de PV, consome e registra hadItem/consumedItem', () => {
    const holder = createPokemon({ name: 'Portador', hp: 40, maxHP: 100, heldItem: 'sitrus-berry', hadItem: true });
    const foe = createPokemon({ name: 'Oponente', hp: 100, maxHP: 100 });
    const initialState = createBattleState([holder], [foe]);

    const result = runTurn(initialState, {}, 4623);

    expect(result.finalState.team1[0].hp).toBe(65);
    expect(result.finalState.team1[0].heldItem).toBeNull();
    expect(result.finalState.team1[0].consumedItem).toBe('sitrus-berry');
    expect(result.finalState.team1[0].hadItem).toBe(true);
  });

  it('não ativa a Fruta Sitrus acima do limiar e mantém o item segurado', () => {
    const holder = createPokemon({ name: 'Portador', hp: 80, maxHP: 100, heldItem: 'sitrus-berry', hadItem: true });
    const foe = createPokemon({ name: 'Oponente', hp: 100, maxHP: 100 });
    const initialState = createBattleState([holder], [foe]);

    const result = runTurn(initialState, {}, 4624);

    expect(result.finalState.team1[0].hp).toBe(80);
    expect(result.finalState.team1[0].heldItem).toBe('sitrus-berry');
    expect(result.finalState.team1[0].consumedItem).toBeUndefined();
  });

  it('cura o status com a Fruta Lum e consome a fruta', () => {
    const holder = createPokemon({
      name: 'Portador',
      hp: 80,
      maxHP: 100,
      heldItem: 'lum-berry',
      hadItem: true,
      statusEffects: { burn: { turns: 1 } },
    });
    const foe = createPokemon({ name: 'Oponente', hp: 100, maxHP: 100 });
    const initialState = createBattleState([holder], [foe]);

    const result = runTurn(initialState, {}, 4625);

    expect(result.finalState.team1[0].statusEffects.burn).toBeUndefined();
    expect(result.finalState.team1[0].heldItem).toBeNull();
    expect(result.finalState.team1[0].consumedItem).toBe('lum-berry');
  });

  it('recupera PV com Restos no fim do turno', () => {
    const holder = createPokemon({ name: 'Portador', hp: 80, maxHP: 100, heldItem: 'leftovers', hadItem: true });
    const foe = createPokemon({ name: 'Oponente', hp: 100, maxHP: 100 });
    const initialState = createBattleState([holder], [foe]);

    const result = runTurn(initialState, {}, 4626);

    expect(result.finalState.team1[0].hp).toBe(86);
    expect(result.finalState.team1[0].heldItem).toBe('leftovers');
  });

  it.each([
    ['Klutz', { ability: 'klutz' as const }, {}],
    ['Sala Mágica', {}, { magicRoomActive: true, magicRoomTurns: 5 }],
    ['Embargo', { statusEffects: { embargo: { turns: 5 } } }, {}],
  ])('suprime a fruta segurada com %s', (_label, pokemonOverrides, stateOverrides) => {
    const holder = createPokemon({
      name: 'Portador',
      hp: 40,
      maxHP: 100,
      heldItem: 'sitrus-berry',
      hadItem: true,
      ...pokemonOverrides,
    });
    const foe = createPokemon({ name: 'Oponente', hp: 100, maxHP: 100 });
    const initialState = createBattleState([holder], [foe], stateOverrides);

    const result = runTurn(initialState, {}, 4627);

    expect(result.finalState.team1[0].hp).toBe(40);
    expect(result.finalState.team1[0].heldItem).toBe('sitrus-berry');
  });

  it('bloqueia fruta segurada pelo oponente com Tensão', () => {
    const holder = createPokemon({ name: 'Portador', hp: 40, maxHP: 100, heldItem: 'sitrus-berry', hadItem: true });
    const foe = createPokemon({ name: 'Oponente', hp: 100, maxHP: 100, ability: 'unnerve' });
    const initialState = createBattleState([holder], [foe]);

    const result = runTurn(initialState, {}, 4628);

    expect(result.finalState.team1[0].hp).toBe(40);
    expect(result.finalState.team1[0].heldItem).toBe('sitrus-berry');
  });
});

describe('4.6.2 Botão de Ejeção pelo coordenador', () => {
  const buildEjectScenario = (holderOverrides: Record<string, unknown> = {}, stateOverrides: Record<string, unknown> = {}) => {
    const attacker = createPokemon({ name: 'Atacante', hp: 300, maxHP: 300, speedStat: 120, moves: [strike] });
    const holder = createPokemon({
      name: 'Portador',
      hp: 300,
      maxHP: 300,
      speedStat: 50,
      heldItem: 'eject-button',
      hadItem: true,
      ...holderOverrides,
    });
    const reserve = createPokemon({ name: 'Reserva', hp: 200, maxHP: 200, speedStat: 60 });
    const initialState = createBattleState([attacker], [holder, reserve], stateOverrides);
    return { attacker, holder, reserve, initialState };
  };

  it('consome o item e força a troca do lado atingido', () => {
    const { attacker, holder, reserve, initialState } = buildEjectScenario();
    const result = runTurn(
      initialState,
      { p1Action: createMoveAction(attacker, strike, 1) },
      4630,
      step => step.switchPrompt?.player === 2 ? createSwitchAction(holder, reserve, 2) : undefined,
    );

    expect(hasSwitchPrompt(result.steps, 2)).toBe(true);
    expect(hasSwitchPrompt(result.steps, 1)).toBe(false);
    expect(result.finalState.currentPokemon2?.instanceId).toBe(reserve.instanceId);
    expect(result.finalState.team2[0].heldItem).toBeNull();
    expect(result.finalState.team2[0].consumedItem).toBe('eject-button');
    expect(result.finalState.team1[0].heldItem).toBeNull();
    expect(result.finalState.team2[0].hp).toBeLessThan(300);
  });

  it('não ativa sem reserva viva e mantém o Botão de Ejeção', () => {
    const attacker = createPokemon({ name: 'Atacante', hp: 300, maxHP: 300, speedStat: 120, moves: [strike] });
    const holder = createPokemon({
      name: 'Portador',
      hp: 300,
      maxHP: 300,
      speedStat: 50,
      heldItem: 'eject-button',
      hadItem: true,
    });
    const initialState = createBattleState([attacker], [holder]);
    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, strike, 1) }, 4631);

    expect(hasSwitchPrompt(result.steps, 2)).toBe(false);
    expect(result.finalState.team2[0].heldItem).toBe('eject-button');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it.each([
    ['Klutz', { ability: 'klutz' as const }],
    ['Sala Mágica', {}],
    ['Embargo', { statusEffects: { embargo: { turns: 5 } } }],
  ])('não ativa sob %s', (_label, holderOverrides) => {
    const stateOverrides = _label === 'Sala Mágica' ? { magicRoomActive: true, magicRoomTurns: 5 } : {};
    const { attacker, holder, reserve, initialState } = buildEjectScenario(holderOverrides, stateOverrides);
    const result = runTurn(
      initialState,
      { p1Action: createMoveAction(attacker, strike, 1) },
      4632,
      step => step.switchPrompt?.player === 2 ? createSwitchAction(holder, reserve, 2) : undefined,
    );

    expect(hasSwitchPrompt(result.steps, 2)).toBe(false);
    expect(result.finalState.team2[0].heldItem).toBe('eject-button');
  });

  it('volta a ativar quando o Gás Neutralizante anula o Klutz do portador', () => {
    const attacker = createPokemon({
      name: 'Atacante',
      hp: 300,
      maxHP: 300,
      speedStat: 120,
      moves: [strike],
      ability: 'neutralizing-gas',
    });
    const holder = createPokemon({
      name: 'Portador',
      hp: 300,
      maxHP: 300,
      speedStat: 50,
      heldItem: 'eject-button',
      hadItem: true,
      ability: 'klutz',
    });
    const reserve = createPokemon({ name: 'Reserva', hp: 200, maxHP: 200, speedStat: 60 });
    const state = createBattleState([attacker], [holder, reserve]);
    const result = runTurn(
      state,
      { p1Action: createMoveAction(attacker, strike, 1) },
      4633,
      step => step.switchPrompt?.player === 2 ? createSwitchAction(holder, reserve, 2) : undefined,
    );

    expect(hasSwitchPrompt(result.steps, 2)).toBe(true);
    expect(result.finalState.team2[0].consumedItem).toBe('eject-button');
  });

  it('não consome o item quando o portador desmaia com o golpe', () => {
    const attacker = createPokemon({ name: 'Atacante', hp: 300, maxHP: 300, speedStat: 120, moves: [lethalStrike] });
    const holder = createPokemon({
      name: 'Portador',
      hp: 1,
      maxHP: 300,
      speedStat: 50,
      heldItem: 'eject-button',
      hadItem: true,
    });
    const reserve = createPokemon({ name: 'Reserva', hp: 200, maxHP: 200, speedStat: 60 });
    const initialState = createBattleState([attacker], [holder, reserve]);
    const result = runTurn(
      initialState,
      { p1Action: createMoveAction(attacker, lethalStrike, 1) },
      4634,
      step => step.switchPrompt?.player === 2 ? createSwitchAction(holder, reserve, 2) : undefined,
    );

    expect(result.finalState.team2[0].isFainted).toBe(true);
    expect(result.finalState.team2[0].heldItem).toBe('eject-button');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
    expect(hasSwitchPrompt(result.steps, 2)).toBe(false);
    expect(result.finalState.currentPokemon2?.instanceId).toBe(holder.instanceId);
  });
});

describe('4.6.2 Cartão Vermelho pelo coordenador', () => {
  const buildRedCardScenario = (holderOverrides: Record<string, unknown> = {}, stateOverrides: Record<string, unknown> = {}) => {
    const attacker = createPokemon({ name: 'Atacante', hp: 300, maxHP: 300, speedStat: 120, moves: [strike] });
    const attackerReserve = createPokemon({ name: 'Reserva do Atacante', hp: 250, maxHP: 250, speedStat: 70 });
    const holder = createPokemon({
      name: 'Portador',
      hp: 300,
      maxHP: 300,
      speedStat: 50,
      heldItem: 'red-card',
      hadItem: true,
      ...holderOverrides,
    });
    const initialState = createBattleState([attacker, attackerReserve], [holder], stateOverrides);
    return { attacker, attackerReserve, holder, initialState };
  };

  it('expulsa o atacante e consome o Cartão Vermelho', () => {
    const { attacker, attackerReserve, initialState } = buildRedCardScenario();
    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, strike, 1) }, 4640);

    expect(result.finalState.currentPokemon1?.instanceId).toBe(attackerReserve.instanceId);
    expect(result.finalState.currentPokemon2?.instanceId).toBe('p2-slot-0');
    expect(result.finalState.team2[0].heldItem).toBeNull();
    expect(result.finalState.team2[0].consumedItem).toBe('red-card');
  });

  it('funciona no lado espelhado sem trocar o atacante errado', () => {
    const attacker = createPokemon({ name: 'Atacante P2', hp: 300, maxHP: 300, speedStat: 120, moves: [strike] });
    const attackerReserve = createPokemon({ name: 'Reserva P2', hp: 250, maxHP: 250, speedStat: 70 });
    const holder = createPokemon({
      name: 'Portador P1',
      hp: 300,
      maxHP: 300,
      speedStat: 50,
      heldItem: 'red-card',
      hadItem: true,
    });
    const initialState = createBattleState([holder], [attacker, attackerReserve]);
    const result = runTurn(initialState, { p2Action: createMoveAction(attacker, strike, 2) }, 4641);

    expect(result.finalState.currentPokemon2?.instanceId).toBe(attackerReserve.instanceId);
    expect(result.finalState.currentPokemon1?.instanceId).toBe(holder.instanceId);
    expect(result.finalState.team1[0].heldItem).toBeNull();
    expect(result.finalState.team1[0].consumedItem).toBe('red-card');
    expect(result.finalState.team2[0].heldItem).toBeNull();
  });

  it('não ativa sem reserva viva do atacante e mantém o item', () => {
    const attacker = createPokemon({ name: 'Atacante', hp: 300, maxHP: 300, speedStat: 120, moves: [strike] });
    const holder = createPokemon({
      name: 'Portador',
      hp: 300,
      maxHP: 300,
      speedStat: 50,
      heldItem: 'red-card',
      hadItem: true,
    });
    const initialState = createBattleState([attacker], [holder]);
    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, strike, 1) }, 4642);

    expect(result.finalState.currentPokemon1?.instanceId).toBe(attacker.instanceId);
    expect(result.finalState.team2[0].heldItem).toBe('red-card');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it.each([
    ['Klutz', { ability: 'klutz' as const }],
    ['Sala Mágica', {}],
    ['Embargo', { statusEffects: { embargo: { turns: 5 } } }],
  ])('não ativa sob %s', (_label, holderOverrides) => {
    const stateOverrides = _label === 'Sala Mágica' ? { magicRoomActive: true, magicRoomTurns: 5 } : {};
    const { attacker, initialState } = buildRedCardScenario(holderOverrides, stateOverrides);
    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, strike, 1) }, 4643);

    expect(result.finalState.currentPokemon1?.instanceId).toBe(attacker.instanceId);
    expect(result.finalState.team2[0].heldItem).toBe('red-card');
  });

  it('volta a ativar quando o Gás Neutralizante anula o Klutz do portador', () => {
    const { attackerReserve } = buildRedCardScenario();
    const attacker = createPokemon({ name: 'Atacante', hp: 300, maxHP: 300, speedStat: 120, moves: [strike], ability: 'neutralizing-gas' });
    const holder = createPokemon({
      name: 'Portador',
      hp: 300,
      maxHP: 300,
      speedStat: 50,
      heldItem: 'red-card',
      hadItem: true,
      ability: 'klutz',
    });
    const state = createBattleState([attacker, attackerReserve], [holder]);
    const result = runTurn(state, { p1Action: createMoveAction(attacker, strike, 1) }, 4644);

    expect(result.finalState.currentPokemon1?.instanceId).toBe(attackerReserve.instanceId);
    expect(result.finalState.team2[0].consumedItem).toBe('red-card');
  });

  it('não expulsa o atacante quando o portador desmaia com o golpe', () => {
    const attacker = createPokemon({ name: 'Atacante', hp: 300, maxHP: 300, speedStat: 120, moves: [lethalStrike] });
    const attackerReserve = createPokemon({ name: 'Reserva do Atacante', hp: 250, maxHP: 250, speedStat: 70 });
    const holder = createPokemon({
      name: 'Portador',
      hp: 1,
      maxHP: 300,
      speedStat: 50,
      heldItem: 'red-card',
      hadItem: true,
    });
    const initialState = createBattleState([attacker, attackerReserve], [holder]);
    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, lethalStrike, 1) }, 4645);

    expect(result.finalState.team2[0].isFainted).toBe(true);
    expect(result.finalState.team2[0].heldItem).toBe('red-card');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
    expect(result.finalState.currentPokemon1?.instanceId).toBe(attacker.instanceId);
  });
});

describe('4.6.2 itens de prioridade já conectados', () => {
  const pokemon = (overrides: Record<string, unknown> = {}) => createPokemon({ name: 'Prioridade', ...overrides });
  const foe = () => createPokemon({ name: 'Oponente' });
  const stateFor = (holder = pokemon(), opponent = foe(), overrides: Record<string, unknown> = {}) =>
    createBattleState([holder], [opponent], overrides);

  it('ativa a Garra Rápida em 20% e mantém o cursor do PRNG', () => {
    const holder = pokemon({ heldItem: 'quick-claw' });
    const state = stateFor(holder);
    const prng = new BattlePRNG(7);

    expect(getItemPriorityMod(holder, state, [], prng)).toBeCloseTo(0.1);
    expect(prng.snapshot().cursor).toBe(1);
  });

  it('não ativa a Garra Rápida fora da faixa de 20%', () => {
    const holder = pokemon({ heldItem: 'quick-claw' });
    const state = stateFor(holder);
    const prng = new BattlePRNG(1);

    expect(getItemPriorityMod(holder, state, [], prng)).toBe(0);
    expect(prng.snapshot().cursor).toBe(1);
  });

  it('aplica Cauda Pesada e Incenso Cheio sem consumir sorteio', () => {
    const tail = pokemon({ heldItem: 'lagging-tail' });
    const incense = pokemon({ heldItem: 'full-incense' });

    expect(getItemPriorityMod(tail, stateFor(tail), [], new BattlePRNG(1))).toBe(-0.1);
    expect(getItemPriorityMod(incense, stateFor(incense), [], new BattlePRNG(1))).toBe(-0.1);
  });

  it('ativa a Fruta Custap somente com PV até 25%', () => {
    const low = pokemon({ heldItem: 'custap-berry', hp: 20, maxHP: 100 });
    const high = pokemon({ heldItem: 'custap-berry', hp: 80, maxHP: 100 });

    expect(getItemPriorityMod(low, stateFor(low), [], new BattlePRNG(1))).toBeCloseTo(0.1);
    expect(getItemPriorityMod(high, stateFor(high), [], new BattlePRNG(1))).toBe(0);
  });

  it.each([
    ['Klutz', { ability: 'klutz' as const }, {}],
    ['Sala Mágica', {}, { magicRoomActive: true, magicRoomTurns: 5 }],
    ['Embargo', { statusEffects: { embargo: { turns: 5 } } }, {}],
  ])('suprime os itens de prioridade com %s sem consumir sorteio', (_label, holderOverrides, stateOverrides) => {
    const holder = pokemon({ heldItem: 'quick-claw', ...holderOverrides });
    const state = stateFor(holder, foe(), stateOverrides);
    const prng = new BattlePRNG(7);

    expect(getItemPriorityMod(holder, state, [], prng)).toBe(0);
    expect(prng.snapshot().cursor).toBe(0);
  });
});
