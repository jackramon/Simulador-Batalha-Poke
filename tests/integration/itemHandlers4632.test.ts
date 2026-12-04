import { describe, expect, it } from 'vitest';
import type { Action, BattleState } from '../../types';
import { ITEMS_DATA } from '../../data/items';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, createSwitchAction, runCoordinatorTurn } from './coordinator.helpers';

// 4.6.3.2 — Berries restantes, Serviço de Quarto e metadados de itens pelo caminho
// público do coordenador. Um grupo por item; ativação, não ativação, consumo, supressões,
// espelho e cursor do PRNG.

const config = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 100,
});

const runTurn = (
  initialState: BattleState,
  actions: { p1Action?: Action; p2Action?: Action },
  seed: number,
) => runCoordinatorTurn({
  seed,
  initialState,
  p1Action: actions.p1Action,
  p2Action: actions.p2Action,
  config,
});

const trickRoom = createMove({
  name: 'trick-room',
  displayName: 'Sala Mágica',
  type: 'psychic',
  power: 0,
  damageClass: 'status',
  isStatus: true,
  accuracy: 100,
  uses: 5,
  maxUses: 5,
  effect: { status: 'trick-room', chance: 100 },
});

const weakStrike = createMove({
  name: 'tackle',
  displayName: 'Investida',
  power: 20,
  accuracy: 100,
  uses: 10,
  maxUses: 10,
});

describe('4.6.3.2 Serviço de Quarto (Room Service)', () => {
  const buildScenario = (holderOverrides: Record<string, unknown> = {}, stateOverrides: Record<string, unknown> = {}) => {
    const holder = createPokemon({
      name: 'Portador',
      hp: 100,
      maxHP: 100,
      speedStat: 50,
      heldItem: 'room-service',
      hadItem: true,
      moves: [trickRoom],
      ...holderOverrides,
    });
    const opponent = createPokemon({
      name: 'Oponente',
      hp: 100,
      maxHP: 100,
      speedStat: 80,
      moves: [weakStrike],
    });
    return {
      holder,
      opponent,
      initialState: createBattleState([holder], [opponent], stateOverrides),
    };
  };

  it('reduz a Velocidade em um estágio e consome ao ativar a Sala Mágica', () => {
    const { holder, initialState } = buildScenario();

    const result = runTurn(initialState, { p1Action: createMoveAction(holder, trickRoom, 1) }, 46320);

    expect(result.finalState.trickRoomActive).toBe(true);
    expect(result.finalState.team1[0].statStages.speed).toBe(-1);
    expect(result.finalState.team1[0].heldItem).toBeNull();
    expect(result.finalState.team1[0].consumedItem).toBe('room-service');
    expect(result.finalState.team1[0].hadItem).toBe(true);
    expect(result.steps.flatMap(step => step.logs).some(entry => entry.message.includes('Serviço de Quarto'))).toBe(true);
  });

  it('não consome ao desativar a Sala Mágica', () => {
    const { holder, initialState } = buildScenario({}, { trickRoomActive: true, trickRoomTurns: 3 });

    const result = runTurn(initialState, { p1Action: createMoveAction(holder, trickRoom, 1) }, 46321);

    expect(result.finalState.trickRoomActive).toBe(false);
    expect(result.finalState.team1[0].statStages.speed).toBe(0);
    expect(result.finalState.team1[0].heldItem).toBe('room-service');
    expect(result.finalState.team1[0].consumedItem).toBeUndefined();
  });

  it.each([
    ['Klutz', { ability: 'klutz' as const }, {}],
    ['Sala Mágica', {}, { magicRoomActive: true, magicRoomTurns: 5 }],
    ['Embargo', { statusEffects: { embargo: { turns: 5 } } }, {}],
  ])('não ativa sob %s', (_label, holderOverrides, stateOverrides) => {
    const { holder, initialState } = buildScenario(holderOverrides, stateOverrides);

    const result = runTurn(initialState, { p1Action: createMoveAction(holder, trickRoom, 1) }, 46322);

    expect(result.finalState.team1[0].statStages.speed).toBe(0);
    expect(result.finalState.team1[0].heldItem).toBe('room-service');
    expect(result.finalState.team1[0].consumedItem).toBeUndefined();
  });

  it('volta a ativar quando o Gás Neutralizante anula o Klutz', () => {
    const { holder, initialState } = buildScenario({ ability: 'klutz' });
    const opponent = createPokemon({ name: 'Oponente', ability: 'neutralizing-gas', moves: [weakStrike] });
    const state = createBattleState([holder], [opponent]);

    const result = runTurn(state, { p1Action: createMoveAction(holder, trickRoom, 1) }, 46323);

    expect(result.finalState.team1[0].statStages.speed).toBe(-1);
    expect(result.finalState.team1[0].consumedItem).toBe('room-service');
    expect(initialState.team2[0].ability).not.toBe('neutralizing-gas');
  });

  it('ativa nos dois lados em batalha espelho', () => {
    const p1 = createPokemon({ name: 'P1', heldItem: 'room-service', hadItem: true, moves: [trickRoom] });
    const p2 = createPokemon({ name: 'P2', heldItem: 'room-service', hadItem: true, moves: [weakStrike] });
    const state = createBattleState([p1], [p2]);

    const result = runTurn(state, { p1Action: createMoveAction(p1, trickRoom, 1) }, 46324);

    expect(result.finalState.team1[0].statStages.speed).toBe(-1);
    expect(result.finalState.team2[0].statStages.speed).toBe(-1);
    expect(result.finalState.team1[0].consumedItem).toBe('room-service');
    expect(result.finalState.team2[0].consumedItem).toBe('room-service');
  });

  it('a redução não atravessa a troca', () => {
    const { holder, initialState } = buildScenario();
    const reserve = createPokemon({ name: 'Reserva', moves: [weakStrike] });
    const state = createBattleState([holder, reserve], initialState.team2);

    const activated = runTurn(state, { p1Action: createMoveAction(holder, trickRoom, 1) }, 46325);
    expect(activated.finalState.team1[0].statStages.speed).toBe(-1);

    const switched = runTurn(activated.finalState, {
      p1Action: createSwitchAction(activated.finalState.team1[0], activated.finalState.team1[1], 1),
    }, 46326);

    expect(switched.finalState.currentPokemon1?.name).toBe('Reserva');
    expect(switched.finalState.team1[0].statStages.speed).toBe(0);
  });
});

describe('4.6.3.2 Fruta Custap (Custap Berry)', () => {
  const buildScenario = (holderHp: number, holderOverrides: Record<string, unknown> = {}, stateOverrides: Record<string, unknown> = {}) => {
    const holderMove = createMove({ name: 'tackle', displayName: 'Investida', power: 10, accuracy: 100, uses: 10, maxUses: 10 });
    const rivalMove = createMove({ name: 'scratch', displayName: 'Arranhão', power: 10, accuracy: 100, uses: 10, maxUses: 10 });
    const holder = createPokemon({
      id: 201,
      name: 'Lento',
      hp: holderHp,
      maxHP: 100,
      speedStat: 10,
      heldItem: 'custap-berry',
      hadItem: true,
      moves: [holderMove],
      ...holderOverrides,
    });
    const rival = createPokemon({
      id: 202,
      name: 'Rápido',
      hp: 100,
      maxHP: 100,
      speedStat: 100,
      moves: [rivalMove],
    });
    return {
      holder,
      rival,
      holderMove,
      rivalMove,
      initialState: createBattleState([holder], [rival], stateOverrides),
    };
  };

  const actionOrder = (steps: ReturnType<typeof runTurn>['steps']): number[] =>
    steps.filter(step => step.phase === 'after-action' && step.actionType === 'move')
      .map(step => step.activeActorId ?? 0);

  it('atua primeiro no limiar exato de 25% e consome uma única vez', () => {
    const { holder, rival, holderMove, rivalMove, initialState } = buildScenario(25);

    const result = runTurn(initialState, {
      p1Action: createMoveAction(holder, holderMove, 1),
      p2Action: createMoveAction(rival, rivalMove, 2),
    }, 46330);

    expect(actionOrder(result.steps)).toEqual([201, 202]);
    expect(result.finalState.team1[0].heldItem).toBeNull();
    expect(result.finalState.team1[0].consumedItem).toBe('custap-berry');
    expect(result.finalState.team1[0].hadItem).toBe(true);
  });

  it('não mantém o bônus no turno seguinte depois do consumo', () => {
    const { holder, rival, holderMove, rivalMove, initialState } = buildScenario(25);
    const first = runTurn(initialState, {
      p1Action: createMoveAction(holder, holderMove, 1),
      p2Action: createMoveAction(rival, rivalMove, 2),
    }, 46331);
    expect(actionOrder(first.steps)).toEqual([201, 202]);

    const p1 = first.finalState.team1[0];
    const p2 = first.finalState.team2[0];
    const second = runTurn(first.finalState, {
      p1Action: createMoveAction(p1, p1.moves[0], 1),
      p2Action: createMoveAction(p2, p2.moves[0], 2),
    }, 46332);

    expect(actionOrder(second.steps)).toEqual([202, 201]);
    expect(second.finalState.team1[0].heldItem).toBeNull();
    expect(second.finalState.team1[0].consumedItem).toBe('custap-berry');
  });

  it('não ativa acima de 25% e mantém o item', () => {
    const { holder, rival, holderMove, rivalMove, initialState } = buildScenario(26);

    const result = runTurn(initialState, {
      p1Action: createMoveAction(holder, holderMove, 1),
      p2Action: createMoveAction(rival, rivalMove, 2),
    }, 46333);

    expect(actionOrder(result.steps)).toEqual([202, 201]);
    expect(result.finalState.team1[0].heldItem).toBe('custap-berry');
    expect(result.finalState.team1[0].consumedItem).toBeUndefined();
  });

  it.each([
    ['Klutz', { ability: 'klutz' as const }, {}],
    ['Sala Mágica', {}, { magicRoomActive: true, magicRoomTurns: 5 }],
    ['Embargo', { statusEffects: { embargo: { turns: 5 } } }, {}],
  ])('não ativa sob %s', (_label, holderOverrides, stateOverrides) => {
    const { holder, rival, holderMove, rivalMove, initialState } = buildScenario(25, holderOverrides, stateOverrides);

    const result = runTurn(initialState, {
      p1Action: createMoveAction(holder, holderMove, 1),
      p2Action: createMoveAction(rival, rivalMove, 2),
    }, 46334);

    expect(actionOrder(result.steps)).toEqual([202, 201]);
    expect(result.finalState.team1[0].heldItem).toBe('custap-berry');
  });

  it('volta a ativar quando o Gás Neutralizante anula o Klutz', () => {
    const { holder, holderMove, rivalMove } = buildScenario(25, { ability: 'klutz' });
    const rival = createPokemon({ id: 202, name: 'Rápido', speedStat: 100, ability: 'neutralizing-gas', moves: [rivalMove] });
    const state = createBattleState([holder], [rival]);

    const result = runTurn(state, {
      p1Action: createMoveAction(holder, holderMove, 1),
      p2Action: createMoveAction(rival, rivalMove, 2),
    }, 46335);

    expect(actionOrder(result.steps)).toEqual([201, 202]);
    expect(result.finalState.team1[0].consumedItem).toBe('custap-berry');
  });
});

describe('4.6.3.2 Fruta Lansat (Lansat Berry)', () => {
  const thunderWave = createMove({
    name: 'thunder-wave',
    displayName: 'Onda de Choque',
    type: 'electric',
    power: 0,
    damageClass: 'status',
    isStatus: true,
    accuracy: 100,
    uses: 10,
    maxUses: 10,
    effect: { status: 'paralysis', chance: 100 },
  });

  const buildScenario = (holderOverrides: Record<string, unknown> = {}, stateOverrides: Record<string, unknown> = {}) => {
    const attacker = createPokemon({ id: 301, name: 'Atacante', speedStat: 120, moves: [thunderWave] });
    const holder = createPokemon({
      id: 302,
      name: 'Portador',
      hp: 25,
      maxHP: 100,
      speedStat: 50,
      heldItem: 'lansat-berry',
      hadItem: true,
      moves: [weakStrike],
      ...holderOverrides,
    });
    return {
      attacker,
      holder,
      initialState: createBattleState([attacker], [holder], stateOverrides),
    };
  };

  it('ativa no limiar exato de 25%, usa o Foco de Energia existente e consome', async () => {
    const { getCritStage } = await import('../../services/engine/handlers/abilities/critical');
    const { attacker, holder, initialState } = buildScenario();

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, thunderWave, 1) }, 46340);

    expect(result.finalState.team2[0].statusEffects['focus-energy']).toBeDefined();
    expect(getCritStage(result.finalState.team2[0], weakStrike, false)).toBe(2);
    expect(result.finalState.team2[0].heldItem).toBeNull();
    expect(result.finalState.team2[0].consumedItem).toBe('lansat-berry');
    expect(result.finalState.team2[0].hadItem).toBe(true);
    expect(result.steps.flatMap(step => step.logs).some(entry => entry.message.includes('Fruta Lansat'))).toBe(true);
    expect(holder.instanceId).toBe(result.finalState.team2[0].instanceId);
  });

  it('não ativa acima de 25% e mantém o item', () => {
    const { attacker, initialState } = buildScenario({ hp: 26 });

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, thunderWave, 1) }, 46341);

    expect(result.finalState.team2[0].statusEffects['focus-energy']).toBeUndefined();
    expect(result.finalState.team2[0].heldItem).toBe('lansat-berry');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it('não consome nem empilha quando o portador já está concentrado', () => {
    const { attacker, initialState } = buildScenario({
      statusEffects: { 'focus-energy': { turns: -1 } },
    });

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, thunderWave, 1) }, 46342);

    expect(result.finalState.team2[0].statusEffects['focus-energy']).toBeDefined();
    expect(result.finalState.team2[0].heldItem).toBe('lansat-berry');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it.each([
    ['Klutz', { ability: 'klutz' as const }, {}],
    ['Sala Mágica', {}, { magicRoomActive: true, magicRoomTurns: 5 }],
    ['Embargo', { statusEffects: { embargo: { turns: 5 } } }, {}],
  ])('não ativa sob %s', (_label, holderOverrides, stateOverrides) => {
    const { attacker, initialState } = buildScenario(holderOverrides, stateOverrides);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, thunderWave, 1) }, 46343);

    expect(result.finalState.team2[0].statusEffects['focus-energy']).toBeUndefined();
    expect(result.finalState.team2[0].heldItem).toBe('lansat-berry');
  });

  it('volta a ativar quando o Gás Neutralizante anula o Klutz', () => {
    const { attacker, holder } = buildScenario({ ability: 'klutz' });
    const gasAttacker = createPokemon({ id: 301, name: 'Atacante', ability: 'neutralizing-gas', moves: [thunderWave] });
    const state = createBattleState([gasAttacker], [holder]);

    const result = runTurn(state, { p1Action: createMoveAction(gasAttacker, thunderWave, 1) }, 46344);

    expect(result.finalState.team2[0].statusEffects['focus-energy']).toBeDefined();
    expect(result.finalState.team2[0].consumedItem).toBe('lansat-berry');
    expect(attacker.ability).not.toBe('neutralizing-gas');
  });
});

describe('4.6.3.2 Fruta Leppa (Leppa Berry)', () => {
  const buildScenario = (moveOverrides: Record<string, unknown> = {}, holderOverrides: Record<string, unknown> = {}, stateOverrides: Record<string, unknown> = {}) => {
    const move = createMove({
      name: 'tackle',
      displayName: 'Investida',
      power: 10,
      accuracy: 100,
      uses: 1,
      maxUses: 20,
      ...moveOverrides,
    });
    const attacker = createPokemon({
      id: 401,
      name: 'Atacante',
      heldItem: 'leppa-berry',
      hadItem: true,
      moves: [move],
      ...holderOverrides,
    });
    const defender = createPokemon({ id: 402, name: 'Defensor', hp: 400, maxHP: 400, moves: [weakStrike] });
    return {
      attacker,
      defender,
      move,
      initialState: createBattleState([attacker], [defender], stateOverrides),
    };
  };

  it('restaura 10 PP quando o golpe bem-sucedido zera o PP e consome', () => {
    const { attacker, move, initialState } = buildScenario();

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, move, 1) }, 46350);

    expect(result.finalState.team1[0].moves[0].uses).toBe(10);
    expect(result.finalState.team1[0].heldItem).toBeNull();
    expect(result.finalState.team1[0].consumedItem).toBe('leppa-berry');
    expect(result.finalState.team1[0].hadItem).toBe(true);
    expect(result.steps.flatMap(step => step.logs).some(entry => entry.message.includes('Fruta Leppa'))).toBe(true);
  });

  it('restaura PP também no erro de precisão, depois de o PP ter sido consumido', () => {
    const { attacker, move, initialState } = buildScenario();
    const missConfig = createBattleConfig({ forceAccuracyOutcome: 'miss', fixedRoll: 100 });

    const result = runCoordinatorTurn({
      seed: 46351,
      initialState,
      p1Action: createMoveAction(attacker, move, 1),
      config: missConfig,
    });

    expect(result.finalState.team1[0].moves[0].uses).toBe(10);
    expect(result.finalState.team1[0].consumedItem).toBe('leppa-berry');
    expect(result.steps.flatMap(step => step.logs).some(entry => entry.message.includes('O ataque falhou!'))).toBe(true);
  });

  it('não restaura quando o golpe já começa com 0 PP', () => {
    const { attacker, move, initialState } = buildScenario({ uses: 0 });

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, move, 1) }, 46352);

    expect(result.finalState.team1[0].moves[0].uses).toBe(0);
    expect(result.finalState.team1[0].heldItem).toBe('leppa-berry');
    expect(result.finalState.team1[0].consumedItem).toBeUndefined();
  });

  it('não ultrapassa o maxUses do golpe', () => {
    const { attacker, move, initialState } = buildScenario({ maxUses: 5 });

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, move, 1) }, 46353);

    expect(result.finalState.team1[0].moves[0].maxUses).toBe(5);
    expect(result.finalState.team1[0].moves[0].uses).toBe(5);
    expect(result.finalState.team1[0].consumedItem).toBe('leppa-berry');
  });

  it('não restaura quando o golpe ainda tem PP depois do uso', () => {
    const { attacker, move, initialState } = buildScenario({ uses: 2 });

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, move, 1) }, 46354);

    expect(result.finalState.team1[0].moves[0].uses).toBe(1);
    expect(result.finalState.team1[0].heldItem).toBe('leppa-berry');
    expect(result.finalState.team1[0].consumedItem).toBeUndefined();
  });

  it.each([
    ['Klutz', { ability: 'klutz' as const }, {}],
    ['Sala Mágica', {}, { magicRoomActive: true, magicRoomTurns: 5 }],
    ['Embargo', { statusEffects: { embargo: { turns: 5 } } }, {}],
  ])('não ativa sob %s', (_label, holderOverrides, stateOverrides) => {
    const { attacker, move, initialState } = buildScenario({}, holderOverrides, stateOverrides);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, move, 1) }, 46355);

    expect(result.finalState.team1[0].moves[0].uses).toBe(0);
    expect(result.finalState.team1[0].heldItem).toBe('leppa-berry');
  });

  it('volta a ativar quando o Gás Neutralizante anula o Klutz', () => {
    const { attacker, move } = buildScenario({}, { ability: 'klutz' });
    const defender = createPokemon({ id: 402, name: 'Defensor', hp: 400, maxHP: 400, ability: 'neutralizing-gas', moves: [weakStrike] });
    const state = createBattleState([attacker], [defender]);

    const result = runTurn(state, { p1Action: createMoveAction(attacker, move, 1) }, 46356);

    expect(result.finalState.team1[0].moves[0].uses).toBe(10);
    expect(result.finalState.team1[0].consumedItem).toBe('leppa-berry');
  });
});

describe('4.6.3.2 Fruta Starf (Starf Berry)', () => {
  const CORE_STATS = ['attack', 'defense', 'spAttack', 'spDefense', 'speed'] as const;

  const buildScenario = (holderOverrides: Record<string, unknown> = {}, stateOverrides: Record<string, unknown> = {}) => {
    const statusMove = createMove({
      name: 'thunder-wave',
      displayName: 'Onda de Choque',
      type: 'electric',
      power: 0,
      damageClass: 'status',
      isStatus: true,
      accuracy: 100,
      uses: 10,
      maxUses: 10,
      effect: { status: 'paralysis', chance: 100 },
    });
    const attacker = createPokemon({ id: 501, name: 'Atacante', speedStat: 120, moves: [statusMove] });
    const holder = createPokemon({
      id: 502,
      name: 'Portador',
      hp: 25,
      maxHP: 100,
      speedStat: 50,
      heldItem: 'starf-berry',
      hadItem: true,
      moves: [weakStrike],
      ...holderOverrides,
    });
    return {
      attacker,
      holder,
      statusMove,
      initialState: createBattleState([attacker], [holder], stateOverrides),
    };
  };

  it('sobe exatamente um atributo em +2, consome e usa um único draw', () => {
    const { attacker, holder, statusMove, initialState } = buildScenario();
    const controlHolder = createPokemon({ id: 502, name: 'Portador', hp: 25, maxHP: 100, speedStat: 50, moves: [weakStrike] });
    const controlAttacker = createPokemon({ id: 501, name: 'Atacante', speedStat: 120, moves: [statusMove] });
    const controlState = createBattleState([controlAttacker], [controlHolder]);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, statusMove, 1) }, 46360);
    const control = runTurn(controlState, { p1Action: createMoveAction(controlAttacker, statusMove, 1) }, 46360);

    const finalHolder = result.finalState.team2[0];
    const raised = CORE_STATS.filter(stat => finalHolder.statStages[stat] === 2);
    expect(raised).toHaveLength(1);
    CORE_STATS.filter(stat => stat !== raised[0]).forEach(stat => {
      expect(finalHolder.statStages[stat]).toBe(0);
    });
    expect(finalHolder.statStages.accuracy).toBe(0);
    expect(finalHolder.statStages.evasion).toBe(0);
    expect(finalHolder.heldItem).toBeNull();
    expect(finalHolder.consumedItem).toBe('starf-berry');
    expect(finalHolder.hadItem).toBe(true);
    expect(result.randomDraws).toBe(control.randomDraws + 1);
    expect(result.steps.flatMap(step => step.logs).some(entry => entry.message.includes('Fruta Starf'))).toBe(true);
    expect(holder.instanceId).toBe(finalHolder.instanceId);
  });

  it('não ativa acima de 25% e não consome draw', () => {
    const { attacker, statusMove, initialState } = buildScenario({ hp: 26 });

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, statusMove, 1) }, 46361);

    expect(result.finalState.team2[0].heldItem).toBe('starf-berry');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
    expect(result.finalState.team2[0].statStages.attack).toBe(0);
  });

  it('não consome nem sorteia quando todos os atributos elegíveis já estão em +6', () => {
    const { attacker, statusMove, initialState } = buildScenario({
      statStages: { attack: 6, defense: 6, spAttack: 6, spDefense: 6, speed: 6, accuracy: 0, evasion: 0 },
    });
    const controlHolder = createPokemon({
      id: 502, name: 'Portador', hp: 25, maxHP: 100, speedStat: 50, moves: [weakStrike],
      statStages: { attack: 6, defense: 6, spAttack: 6, spDefense: 6, speed: 6, accuracy: 0, evasion: 0 },
    });
    const controlAttacker = createPokemon({ id: 501, name: 'Atacante', speedStat: 120, moves: [statusMove] });
    const controlState = createBattleState([controlAttacker], [controlHolder]);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, statusMove, 1) }, 46362);
    const control = runTurn(controlState, { p1Action: createMoveAction(controlAttacker, statusMove, 1) }, 46362);

    expect(result.finalState.team2[0].heldItem).toBe('starf-berry');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
    expect(result.randomDraws).toBe(control.randomDraws);
    CORE_STATS.forEach(stat => expect(result.finalState.team2[0].statStages[stat]).toBe(6));
  });

  it('não empilha ativações no turno seguinte', () => {
    const { attacker, statusMove, initialState } = buildScenario();
    const first = runTurn(initialState, { p1Action: createMoveAction(attacker, statusMove, 1) }, 46363);
    const raised = CORE_STATS.filter(stat => first.finalState.team2[0].statStages[stat] === 2);

    const p1 = first.finalState.team1[0];
    const p2 = first.finalState.team2[0];
    const second = runTurn(first.finalState, {
      p1Action: createMoveAction(p1, p1.moves[0], 1),
      p2Action: createMoveAction(p2, p2.moves[0], 2),
    }, 46364);

    expect(raised).toHaveLength(1);
    expect(second.finalState.team2[0].statStages[raised[0]]).toBe(2);
    expect(second.finalState.team2[0].heldItem).toBeNull();
    expect(second.finalState.team2[0].consumedItem).toBe('starf-berry');
  });

  it.each([
    ['Klutz', { ability: 'klutz' as const }, {}],
    ['Sala Mágica', {}, { magicRoomActive: true, magicRoomTurns: 5 }],
    ['Embargo', { statusEffects: { embargo: { turns: 5 } } }, {}],
  ])('não ativa sob %s', (_label, holderOverrides, stateOverrides) => {
    const { attacker, statusMove, initialState } = buildScenario(holderOverrides, stateOverrides);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, statusMove, 1) }, 46365);

    expect(result.finalState.team2[0].heldItem).toBe('starf-berry');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
    CORE_STATS.forEach(stat => expect(result.finalState.team2[0].statStages[stat]).toBe(0));
  });

  it('volta a ativar quando o Gás Neutralizante anula o Klutz', () => {
    const { holder, statusMove } = buildScenario({ ability: 'klutz' });
    const attacker = createPokemon({ id: 501, name: 'Atacante', ability: 'neutralizing-gas', speedStat: 120, moves: [statusMove] });
    const state = createBattleState([attacker], [holder]);

    const result = runTurn(state, { p1Action: createMoveAction(attacker, statusMove, 1) }, 46366);

    expect(result.finalState.team2[0].consumedItem).toBe('starf-berry');
    expect(CORE_STATS.some(stat => result.finalState.team2[0].statStages[stat] === 2)).toBe(true);
  });

  it('ativa nos dois lados em batalha espelho', () => {
    const p1Move = createMove({ name: 'tackle', displayName: 'Investida', power: 10, accuracy: 100, uses: 10, maxUses: 10 });
    const p2Move = createMove({ name: 'scratch', displayName: 'Arranhão', power: 10, accuracy: 100, uses: 10, maxUses: 10 });
    const p1 = createPokemon({ id: 511, name: 'P1', hp: 25, maxHP: 100, heldItem: 'starf-berry', hadItem: true, moves: [p1Move] });
    const p2 = createPokemon({ id: 512, name: 'P2', hp: 25, maxHP: 100, heldItem: 'starf-berry', hadItem: true, moves: [p2Move] });
    const state = createBattleState([p1], [p2]);

    const result = runTurn(state, {
      p1Action: createMoveAction(p1, p1Move, 1),
      p2Action: createMoveAction(p2, p2Move, 2),
    }, 46367);

    expect(result.finalState.team1[0].consumedItem).toBe('starf-berry');
    expect(result.finalState.team2[0].consumedItem).toBe('starf-berry');
    expect(CORE_STATS.some(stat => result.finalState.team1[0].statStages[stat] === 2)).toBe(true);
    expect(CORE_STATS.some(stat => result.finalState.team2[0].statStages[stat] === 2)).toBe(true);
  });
});

describe('4.6.3.2 metadados de itens', () => {
  it.each([
    ['white-herb', 'Erva Branca'],
    ['mental-herb', 'Erva Mental'],
    ['quick-claw', 'Garra Rápida'],
    ['lagging-tail', 'Cauda Pesada'],
    ['full-incense', 'Incenso Cheio'],
  ])('completa o metadado de %s', (itemId, expectedName) => {
    const item = ITEMS_DATA[itemId];

    expect(item).toBeDefined();
    expect(item.name).toBe(expectedName);
    expect(item.desc.length).toBeGreaterThan(10);
    expect(item.category).toBe('held');
  });

  it('trata o Mel como item fora de batalha, sem inventar cura de combate', () => {
    const honey = ITEMS_DATA.honey;

    expect(honey).toBeDefined();
    expect(honey.name).toBe('Mel');
    expect(honey.desc).toMatch(/fora de batalha/i);
    expect(honey.desc).not.toMatch(/recupera\s+(um pouco de\s+)?PV/i);
  });
});
