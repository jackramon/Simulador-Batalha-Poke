import { describe, expect, it } from 'vitest';
import type { Action, BattleState } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// 4.6.3.1 — Itens de sobrevivência e proteção pelo caminho público do coordenador.
// Um grupo por item; ativação, não ativação, consumo, supressões, espelho e cursor do PRNG.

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

const lethalStrike = createMove({
  name: 'tackle',
  displayName: 'Investida',
  power: 250,
  accuracy: 100,
  uses: 10,
  maxUses: 10,
});

const weakStrike = createMove({
  name: 'scratch',
  displayName: 'Arranhão',
  power: 20,
  accuracy: 100,
  uses: 10,
  maxUses: 10,
});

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

const buildSashScenario = (holderOverrides: Record<string, unknown> = {}, stateOverrides: Record<string, unknown> = {}) => {
  const attacker = createPokemon({ name: 'Atacante', hp: 300, maxHP: 300, speedStat: 120, moves: [lethalStrike] });
  const holder = createPokemon({
    name: 'Portador',
    hp: 100,
    maxHP: 100,
    speedStat: 50,
    heldItem: 'focus-sash',
    hadItem: true,
    ...holderOverrides,
  });
  const initialState = createBattleState([attacker], [holder], stateOverrides);
  return { attacker, holder, initialState };
};

describe('4.6.3.1 Faixa de Foco (Focus Sash)', () => {
  it('sobrevive com 1 PV a um golpe fatal com PV cheio e consome o item', () => {
    const { attacker, holder, initialState } = buildSashScenario();

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, lethalStrike, 1) }, 46310);

    expect(result.finalState.team2[0].hp).toBe(1);
    expect(result.finalState.team2[0].isFainted).toBe(false);
    expect(result.finalState.team2[0].heldItem).toBeNull();
    expect(result.finalState.team2[0].consumedItem).toBe('focus-sash');
    expect(result.finalState.team2[0].hadItem).toBe(true);
    expect(result.finalState.team1[0].hp).toBe(300);
    expect(result.steps.flatMap(step => step.logs).some(entry => entry.message.includes('Faixa de Foco'))).toBe(true);
    expect(holder.instanceId).toBe(result.finalState.team2[0].instanceId);
  });

  it('não ativa fora do PV cheio e o portador desmaia segurando o item', () => {
    const { attacker, initialState } = buildSashScenario({ hp: 50 });

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, lethalStrike, 1) }, 46311);

    expect(result.finalState.team2[0].hp).toBe(0);
    expect(result.finalState.team2[0].isFainted).toBe(true);
    expect(result.finalState.team2[0].heldItem).toBe('focus-sash');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it('não ativa com golpe não fatal e mantém o item', () => {
    const attacker = createPokemon({ name: 'Atacante', hp: 300, maxHP: 300, speedStat: 120, moves: [weakStrike] });
    const holder = createPokemon({
      name: 'Portador', hp: 100, maxHP: 100, speedStat: 50,
      heldItem: 'focus-sash', hadItem: true,
    });
    const initialState = createBattleState([attacker], [holder]);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, weakStrike, 1) }, 46312);

    expect(result.finalState.team2[0].hp).toBeLessThan(100);
    expect(result.finalState.team2[0].hp).toBeGreaterThan(0);
    expect(result.finalState.team2[0].heldItem).toBe('focus-sash');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it('não ativa com golpe de status', () => {
    const attacker = createPokemon({ name: 'Atacante', hp: 300, maxHP: 300, speedStat: 120, moves: [thunderWave] });
    const holder = createPokemon({
      name: 'Portador', hp: 100, maxHP: 100, speedStat: 50,
      heldItem: 'focus-sash', hadItem: true,
    });
    const initialState = createBattleState([attacker], [holder]);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, thunderWave, 1) }, 46313);

    expect(result.finalState.team2[0].hp).toBe(100);
    expect(result.finalState.team2[0].statusEffects.paralysis).toBeDefined();
    expect(result.finalState.team2[0].heldItem).toBe('focus-sash');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it('não ativa quando o item foi removido', () => {
    const { attacker, initialState } = buildSashScenario({ heldItem: null, hadItem: true });

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, lethalStrike, 1) }, 46314);

    expect(result.finalState.team2[0].isFainted).toBe(true);
    expect(result.finalState.team2[0].heldItem).toBeNull();
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it.each([
    ['Klutz', { ability: 'klutz' as const }, {}],
    ['Sala Mágica', {}, { magicRoomActive: true, magicRoomTurns: 5 }],
    ['Embargo', { statusEffects: { embargo: { turns: 5 } } }, {}],
  ])('não ativa sob %s', (_label, holderOverrides, stateOverrides) => {
    const { attacker, initialState } = buildSashScenario(holderOverrides, stateOverrides);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, lethalStrike, 1) }, 46315);

    expect(result.finalState.team2[0].isFainted).toBe(true);
    expect(result.finalState.team2[0].heldItem).toBe('focus-sash');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it('volta a ativar quando o Gás Neutralizante anula o Klutz do portador', () => {
    const { initialState } = buildSashScenario({ ability: 'klutz' });
    const attacker = createPokemon({
      name: 'Atacante', hp: 300, maxHP: 300, speedStat: 120,
      moves: [lethalStrike], ability: 'neutralizing-gas',
    });
    const state = createBattleState([attacker], [initialState.team2[0]]);

    const result = runTurn(state, { p1Action: createMoveAction(attacker, lethalStrike, 1) }, 46316);

    expect(result.finalState.team2[0].hp).toBe(1);
    expect(result.finalState.team2[0].consumedItem).toBe('focus-sash');
  });

  it('em multi-hit oficial sobrevive ao primeiro acerto fatal e desmaia no seguinte', () => {
    const multiHit = createMove({
      name: 'tackle',
      displayName: 'Investida Dupla',
      power: 250,
      accuracy: 100,
      uses: 10,
      maxUses: 10,
      minHits: 2,
      maxHits: 2,
    });
    const attacker = createPokemon({
      name: 'Atacante', hp: 300, maxHP: 300, speedStat: 120,
      moves: [multiHit], ability: 'skill-link',
    });
    const holder = createPokemon({
      name: 'Portador', hp: 100, maxHP: 100, speedStat: 50,
      heldItem: 'focus-sash', hadItem: true,
    });
    const initialState = createBattleState([attacker], [holder]);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, multiHit, 1) }, 46317);

    expect(result.finalState.team2[0].isFainted).toBe(true);
    expect(result.finalState.team2[0].hp).toBe(0);
    expect(result.finalState.team2[0].heldItem).toBeNull();
    expect(result.finalState.team2[0].consumedItem).toBe('focus-sash');
  });

  it('em multi-hit não ativa quando o primeiro acerto já tirou o PV cheio', () => {
    const multiHit = createMove({
      name: 'tackle',
      displayName: 'Investida Dupla',
      power: 30,
      accuracy: 100,
      uses: 10,
      maxUses: 10,
      minHits: 2,
      maxHits: 2,
    });
    const attacker = createPokemon({
      name: 'Atacante', hp: 300, maxHP: 300, speedStat: 120,
      moves: [multiHit], ability: 'skill-link',
    });
    const holder = createPokemon({
      name: 'Portador', hp: 100, maxHP: 100, speedStat: 50,
      heldItem: 'focus-sash', hadItem: true,
    });
    const initialState = createBattleState([attacker], [holder]);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, multiHit, 1) }, 46318);

    expect(result.finalState.team2[0].hp).toBeGreaterThan(0);
    expect(result.finalState.team2[0].hp).toBeLessThan(100);
    expect(result.finalState.team2[0].heldItem).toBe('focus-sash');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it('não consome sorteio extra em relação ao mesmo golpe sem o item', () => {
    const withSash = buildSashScenario();
    const withoutSash = buildSashScenario({ heldItem: null });

    const activation = runTurn(withSash.initialState, { p1Action: createMoveAction(withSash.attacker, lethalStrike, 1) }, 46319);
    const control = runTurn(withoutSash.initialState, { p1Action: createMoveAction(withoutSash.attacker, lethalStrike, 1) }, 46319);

    expect(activation.randomDraws).toBe(control.randomDraws);
  });
});

const fireMove = createMove({
  name: 'flamethrower',
  displayName: 'Lança-Chamas',
  type: 'fire',
  power: 60,
  accuracy: 100,
  uses: 10,
  maxUses: 10,
});

const lethalFire = createMove({
  name: 'flamethrower',
  displayName: 'Lança-Chamas',
  type: 'fire',
  power: 500,
  accuracy: 100,
  uses: 10,
  maxUses: 10,
});

const sleepPowder = createMove({
  name: 'sleep-powder',
  displayName: 'Pó do Sono',
  type: 'grass',
  power: 0,
  damageClass: 'status',
  isStatus: true,
  accuracy: 100,
  uses: 10,
  maxUses: 10,
  effect: { status: 'sleep', chance: 100 },
});

const buildPolicyScenario = (
  holderOverrides: Record<string, unknown> = {},
  stateOverrides: Record<string, unknown> = {},
  move = fireMove,
) => {
  const attacker = createPokemon({
    name: 'Atacante', hp: 400, maxHP: 400, speedStat: 120, types: ['fire'], moves: [move],
  });
  const holder = createPokemon({
    name: 'Portador', hp: 300, maxHP: 300, speedStat: 50, types: ['grass'],
    heldItem: 'weakness-policy', hadItem: true,
    ...holderOverrides,
  });
  const initialState = createBattleState([attacker], [holder], stateOverrides);
  return { attacker, holder, initialState };
};

describe('4.6.3.1 Seguro Fraqueza (Weakness Policy)', () => {
  it('sobe +2 Ataque e +2 Ataque Especial ao sofrer golpe super efetivo e consome o item', () => {
    const { attacker, initialState } = buildPolicyScenario();

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, fireMove, 1) }, 46320);

    expect(result.finalState.team2[0].statStages.attack).toBe(2);
    expect(result.finalState.team2[0].statStages.spAttack).toBe(2);
    expect(result.finalState.team2[0].statStages.defense).toBe(0);
    expect(result.finalState.team2[0].heldItem).toBeNull();
    expect(result.finalState.team2[0].consumedItem).toBe('weakness-policy');
    expect(result.finalState.team2[0].hadItem).toBe(true);
    expect(result.finalState.team1[0].statStages.attack).toBe(0);
    expect(result.steps.flatMap(step => step.logs).some(entry => entry.message.includes('Seguro Fraqueza'))).toBe(true);
  });

  it('não ativa com dano neutro e mantém o item', () => {
    const neutralMove = createMove({ name: 'tackle', displayName: 'Investida', power: 60, accuracy: 100, uses: 10, maxUses: 10 });
    const attacker = createPokemon({ name: 'Atacante', hp: 400, maxHP: 400, speedStat: 120, moves: [neutralMove] });
    const holder = createPokemon({
      name: 'Portador', hp: 300, maxHP: 300, speedStat: 50, types: ['grass'],
      heldItem: 'weakness-policy', hadItem: true,
    });
    const initialState = createBattleState([attacker], [holder]);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, neutralMove, 1) }, 46321);

    expect(result.finalState.team2[0].hp).toBeLessThan(300);
    expect(result.finalState.team2[0].statStages.attack).toBe(0);
    expect(result.finalState.team2[0].statStages.spAttack).toBe(0);
    expect(result.finalState.team2[0].heldItem).toBe('weakness-policy');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it('não ativa com dano resistido e mantém o item', () => {
    const { attacker, initialState } = buildPolicyScenario({ types: ['water'] });

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, fireMove, 1) }, 46322);

    expect(result.finalState.team2[0].hp).toBeLessThan(300);
    expect(result.finalState.team2[0].statStages.attack).toBe(0);
    expect(result.finalState.team2[0].heldItem).toBe('weakness-policy');
  });

  it('não ativa com golpe de status', () => {
    const attacker = createPokemon({ name: 'Atacante', hp: 400, maxHP: 400, speedStat: 120, moves: [sleepPowder] });
    const holder = createPokemon({
      name: 'Portador', hp: 300, maxHP: 300, speedStat: 50, types: ['grass'],
      heldItem: 'weakness-policy', hadItem: true,
    });
    const initialState = createBattleState([attacker], [holder]);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, sleepPowder, 1) }, 46323);

    expect(result.finalState.team2[0].hp).toBe(300);
    expect(result.finalState.team2[0].statStages.attack).toBe(0);
    expect(result.finalState.team2[0].heldItem).toBe('weakness-policy');
  });

  it('não ativa quando o Substituto absorve o golpe', () => {
    const { attacker, initialState } = buildPolicyScenario({
      statusEffects: { substitute: { turns: 5, hp: 80 } },
    });

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, fireMove, 1) }, 46324);

    expect(result.finalState.team2[0].hp).toBe(300);
    expect(result.finalState.team2[0].statStages.attack).toBe(0);
    expect(result.finalState.team2[0].heldItem).toBe('weakness-policy');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it('não ativa quando o portador desmaia com o golpe', () => {
    const { attacker, initialState } = buildPolicyScenario({ hp: 100, maxHP: 100 }, {}, lethalFire);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, lethalFire, 1) }, 46325);

    expect(result.finalState.team2[0].isFainted).toBe(true);
    expect(result.finalState.team2[0].statStages.attack).toBe(0);
    expect(result.finalState.team2[0].heldItem).toBe('weakness-policy');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it.each([
    ['Klutz', { ability: 'klutz' as const }, {}],
    ['Sala Mágica', {}, { magicRoomActive: true, magicRoomTurns: 5 }],
    ['Embargo', { statusEffects: { embargo: { turns: 5 } } }, {}],
  ])('não ativa sob %s', (_label, holderOverrides, stateOverrides) => {
    const { attacker, initialState } = buildPolicyScenario(holderOverrides, stateOverrides);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, fireMove, 1) }, 46326);

    expect(result.finalState.team2[0].statStages.attack).toBe(0);
    expect(result.finalState.team2[0].heldItem).toBe('weakness-policy');
  });

  it('volta a ativar quando o Gás Neutralizante anula o Klutz do portador', () => {
    const { initialState } = buildPolicyScenario({ ability: 'klutz' });
    const attacker = createPokemon({
      name: 'Atacante', hp: 400, maxHP: 400, speedStat: 120, types: ['fire'],
      moves: [fireMove], ability: 'neutralizing-gas',
    });
    const state = createBattleState([attacker], [initialState.team2[0]]);

    const result = runTurn(state, { p1Action: createMoveAction(attacker, fireMove, 1) }, 46327);

    expect(result.finalState.team2[0].statStages.attack).toBe(2);
    expect(result.finalState.team2[0].consumedItem).toBe('weakness-policy');
  });

  it('não acumula nem ativa de novo depois de consumido', () => {
    const { attacker, initialState } = buildPolicyScenario();

    const first = runTurn(initialState, { p1Action: createMoveAction(attacker, fireMove, 1) }, 46328);
    expect(first.finalState.team2[0].statStages.attack).toBe(2);

    const second = runTurn(first.finalState, { p1Action: createMoveAction(attacker, fireMove, 1) }, 46329);

    expect(second.finalState.team2[0].statStages.attack).toBe(2);
    expect(second.finalState.team2[0].statStages.spAttack).toBe(2);
    expect(second.finalState.team2[0].heldItem).toBeNull();
  });

  it('ativa no lado espelhado sem afetar o atacante', () => {
    const holder = createPokemon({
      name: 'Portador P1', hp: 300, maxHP: 300, speedStat: 50, types: ['grass'],
      heldItem: 'weakness-policy', hadItem: true,
    });
    const attacker = createPokemon({
      name: 'Atacante P2', hp: 400, maxHP: 400, speedStat: 120, types: ['fire'], moves: [fireMove],
    });
    const initialState = createBattleState([holder], [attacker]);

    const result = runTurn(initialState, { p2Action: createMoveAction(attacker, fireMove, 2) }, 46330);

    expect(result.finalState.team1[0].statStages.attack).toBe(2);
    expect(result.finalState.team1[0].consumedItem).toBe('weakness-policy');
    expect(result.finalState.team2[0].statStages.attack).toBe(0);
    expect(result.finalState.team2[0].heldItem).toBeNull();
  });

  it('não consome sorteio extra em relação ao mesmo golpe sem o item', () => {
    const withPolicy = buildPolicyScenario();
    const withoutPolicy = buildPolicyScenario({ heldItem: null });

    const activation = runTurn(withPolicy.initialState, { p1Action: createMoveAction(withPolicy.attacker, fireMove, 1) }, 46331);
    const control = runTurn(withoutPolicy.initialState, { p1Action: createMoveAction(withoutPolicy.attacker, fireMove, 1) }, 46331);

    expect(activation.randomDraws).toBe(control.randomDraws);
  });
});

const earthquake = createMove({
  name: 'earthquake',
  displayName: 'Terremoto',
  type: 'ground',
  power: 100,
  accuracy: 100,
  uses: 10,
  maxUses: 10,
});

const recoilMove = createMove({
  name: 'take-down',
  displayName: 'Corpo a Corpo',
  power: 60,
  accuracy: 100,
  uses: 10,
  maxUses: 10,
  recoilType: 'damage',
  recoilValue: 0.25,
});

const buildBalloonScenario = (
  holderOverrides: Record<string, unknown> = {},
  stateOverrides: Record<string, unknown> = {},
) => {
  const attacker = createPokemon({ name: 'Atacante', hp: 400, maxHP: 400, speedStat: 120, moves: [earthquake, weakStrike] });
  const holder = createPokemon({
    name: 'Portador', hp: 300, maxHP: 300, speedStat: 50,
    heldItem: 'air-balloon', hadItem: true,
    ...holderOverrides,
  });
  const initialState = createBattleState([attacker], [holder], stateOverrides);
  return { attacker, holder, initialState };
};

describe('4.6.3.1 Balão de Ar (Air Balloon)', () => {
  it('mantém a imunidade aos golpes de Terra enquanto intacto e não consome o item', () => {
    const { attacker, initialState } = buildBalloonScenario();

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, earthquake, 1) }, 46340);

    expect(result.finalState.team2[0].hp).toBe(300);
    expect(result.finalState.team2[0].heldItem).toBe('air-balloon');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
    expect(result.steps.flatMap(step => step.logs).some(entry => entry.message.includes('Balão de Ar'))).toBe(true);
  });

  it('estoura e é consumido ao ser atingido por movimento de dano', () => {
    const { attacker, initialState } = buildBalloonScenario();

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, weakStrike, 1) }, 46341);

    expect(result.finalState.team2[0].hp).toBeLessThan(300);
    expect(result.finalState.team2[0].heldItem).toBeNull();
    expect(result.finalState.team2[0].consumedItem).toBe('air-balloon');
    expect(result.finalState.team2[0].hadItem).toBe(true);
    expect(result.steps.flatMap(step => step.logs).some(entry => entry.message.includes('Balão de Ar'))).toBe(true);
  });

  it('depois do estouro perde a imunidade e permite golpes de Terra', () => {
    const { attacker, initialState } = buildBalloonScenario();

    const popped = runTurn(initialState, { p1Action: createMoveAction(attacker, weakStrike, 1) }, 46342);
    expect(popped.finalState.team2[0].heldItem).toBeNull();

    const groundHit = runTurn(popped.finalState, { p1Action: createMoveAction(attacker, earthquake, 1) }, 46343);

    expect(groundHit.finalState.team2[0].hp).toBeLessThan(popped.finalState.team2[0].hp);
  });

  it('não estoura com golpe de status', () => {
    const attacker = createPokemon({ name: 'Atacante', hp: 400, maxHP: 400, speedStat: 120, moves: [thunderWave] });
    const holder = createPokemon({
      name: 'Portador', hp: 300, maxHP: 300, speedStat: 50,
      heldItem: 'air-balloon', hadItem: true,
    });
    const initialState = createBattleState([attacker], [holder]);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, thunderWave, 1) }, 46344);

    expect(result.finalState.team2[0].statusEffects.paralysis).toBeDefined();
    expect(result.finalState.team2[0].heldItem).toBe('air-balloon');
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it('não estoura por efeito próprio (recuo do próprio golpe)', () => {
    const attacker = createPokemon({ name: 'Portador', hp: 300, maxHP: 300, speedStat: 120, moves: [recoilMove] });
    attacker.heldItem = 'air-balloon';
    attacker.hadItem = true;
    const foe = createPokemon({ name: 'Oponente', hp: 400, maxHP: 400, speedStat: 50 });
    const initialState = createBattleState([attacker], [foe]);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, recoilMove, 1) }, 46345);

    expect(result.finalState.team1[0].hp).toBeLessThan(300);
    expect(result.finalState.team1[0].heldItem).toBe('air-balloon');
    expect(result.finalState.team1[0].consumedItem).toBeUndefined();
  });

  it.each([
    ['Klutz', { ability: 'klutz' as const }, {}],
    ['Sala Mágica', {}, { magicRoomActive: true, magicRoomTurns: 5 }],
    ['Embargo', { statusEffects: { embargo: { turns: 5 } } }, {}],
  ])('perde a imunidade ao solo sob %s', (_label, holderOverrides, stateOverrides) => {
    const { attacker, initialState } = buildBalloonScenario(holderOverrides, stateOverrides);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, earthquake, 1) }, 46346);

    expect(result.finalState.team2[0].hp).toBeLessThan(300);
    expect(result.finalState.team2[0].consumedItem).toBe('air-balloon');
  });

  it('não concede imunidade quando o item foi removido', () => {
    const { attacker, initialState } = buildBalloonScenario({ heldItem: null });

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, earthquake, 1) }, 46347);

    expect(result.finalState.team2[0].hp).toBeLessThan(300);
    expect(result.finalState.team2[0].heldItem).toBeNull();
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it('funciona no lado espelhado', () => {
    const holder = createPokemon({
      name: 'Portador P1', hp: 300, maxHP: 300, speedStat: 50,
      heldItem: 'air-balloon', hadItem: true,
    });
    const attacker = createPokemon({ name: 'Atacante P2', hp: 400, maxHP: 400, speedStat: 120, moves: [earthquake] });
    const initialState = createBattleState([holder], [attacker]);

    const result = runTurn(initialState, { p2Action: createMoveAction(attacker, earthquake, 2) }, 46348);

    expect(result.finalState.team1[0].hp).toBe(300);
    expect(result.finalState.team1[0].heldItem).toBe('air-balloon');
    expect(result.finalState.team2[0].hp).toBe(400);
  });

  it('não consome sorteio extra para a imunidade nem para o estouro', () => {
    const balloonImmune = buildBalloonScenario();
    const flyingImmune = buildBalloonScenario({ heldItem: null, types: ['flying'] });
    const immunity = runTurn(balloonImmune.initialState, { p1Action: createMoveAction(balloonImmune.attacker, earthquake, 1) }, 46349);
    const flying = runTurn(flyingImmune.initialState, { p1Action: createMoveAction(flyingImmune.attacker, earthquake, 1) }, 46349);
    expect(immunity.randomDraws).toBe(flying.randomDraws);

    const withBalloon = buildBalloonScenario();
    const withoutItem = buildBalloonScenario({ heldItem: null });
    const popped = runTurn(withBalloon.initialState, { p1Action: createMoveAction(withBalloon.attacker, weakStrike, 1) }, 46350);
    const control = runTurn(withoutItem.initialState, { p1Action: createMoveAction(withoutItem.attacker, weakStrike, 1) }, 46350);
    expect(popped.randomDraws).toBe(control.randomDraws);
  });
});

const weatherConfig = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 100,
  weatherEnabled: true,
});

const runWeatherTurn = (initialState: BattleState, actions: { p1Action?: Action; p2Action?: Action }, seed: number) =>
  runCoordinatorTurn({
    seed,
    initialState,
    p1Action: actions.p1Action,
    p2Action: actions.p2Action,
    config: weatherConfig,
  });

describe('4.6.3.1 Óculos de Proteção (Safety Goggles)', () => {
  it('bloqueia movimentos de pó e mantém o item', () => {
    const attacker = createPokemon({ name: 'Atacante', hp: 400, maxHP: 400, speedStat: 120, moves: [sleepPowder] });
    const holder = createPokemon({
      name: 'Portador', hp: 300, maxHP: 300, speedStat: 50,
      heldItem: 'safety-goggles', hadItem: true,
    });
    const initialState = createBattleState([attacker], [holder]);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, sleepPowder, 1) }, 46360);

    expect(result.finalState.team2[0].statusEffects.sleep).toBeUndefined();
    expect(result.finalState.team2[0].hp).toBe(300);
    expect(result.finalState.team2[0].heldItem).toBe('safety-goggles');
  });

  it('sem os Óculos o mesmo movimento de pó aplica o status (controle)', () => {
    const attacker = createPokemon({ name: 'Atacante', hp: 400, maxHP: 400, speedStat: 120, moves: [sleepPowder] });
    const holder = createPokemon({ name: 'Portador', hp: 300, maxHP: 300, speedStat: 50 });
    const initialState = createBattleState([attacker], [holder]);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, sleepPowder, 1) }, 46361);

    expect(result.finalState.team2[0].statusEffects.sleep).toBeDefined();
  });

  it('impede o dano residual de clima sem consumir o item', () => {
    const attacker = createPokemon({ name: 'Atacante', hp: 400, maxHP: 400, speedStat: 120 });
    const holder = createPokemon({
      name: 'Portador', hp: 300, maxHP: 300, speedStat: 50,
      heldItem: 'safety-goggles', hadItem: true,
    });
    const foe = createPokemon({ name: 'Oponente', hp: 300, maxHP: 300, speedStat: 40 });
    const initialState = createBattleState([holder], [foe], { weather: 'sand', weatherTurns: 5 });

    const result = runWeatherTurn(initialState, {}, 46362);

    expect(result.finalState.team1[0].hp).toBe(300);
    expect(result.finalState.team2[0].hp).toBe(282);
    expect(result.finalState.team1[0].heldItem).toBe('safety-goggles');
  });

  it('sem os Óculos o clima causa o dano residual (controle)', () => {
    const holder = createPokemon({ name: 'Portador', hp: 300, maxHP: 300, speedStat: 50 });
    const foe = createPokemon({ name: 'Oponente', hp: 300, maxHP: 300, speedStat: 40 });
    const initialState = createBattleState([holder], [foe], { weather: 'sand', weatherTurns: 5 });

    const result = runWeatherTurn(initialState, {}, 46363);

    expect(result.finalState.team1[0].hp).toBe(282);
  });

  it('também impede o dano residual de Granizo', () => {
    const holder = createPokemon({
      name: 'Portador', hp: 300, maxHP: 300, speedStat: 50,
      heldItem: 'safety-goggles', hadItem: true,
    });
    const foe = createPokemon({ name: 'Oponente', hp: 300, maxHP: 300, speedStat: 40 });
    const initialState = createBattleState([holder], [foe], { weather: 'hail', weatherTurns: 5 });

    const result = runWeatherTurn(initialState, {}, 46364);

    expect(result.finalState.team1[0].hp).toBe(300);
    expect(result.finalState.team2[0].hp).toBe(282);
  });

  it('preserva os demais efeitos climáticos com o item equipado', () => {
    const holder = createPokemon({
      name: 'Portador', hp: 200, maxHP: 300, speedStat: 50, ability: 'rain-dish',
      heldItem: 'safety-goggles', hadItem: true,
    });
    const foe = createPokemon({ name: 'Oponente', hp: 300, maxHP: 300, speedStat: 40 });
    const initialState = createBattleState([holder], [foe], { weather: 'rain', weatherTurns: 5 });

    const result = runWeatherTurn(initialState, {}, 46365);

    expect(result.finalState.team1[0].hp).toBe(218);
    expect(result.finalState.team1[0].heldItem).toBe('safety-goggles');
  });

  it.each([
    ['Klutz', { ability: 'klutz' as const }, {}],
    ['Sala Mágica', {}, { magicRoomActive: true, magicRoomTurns: 5 }],
    ['Embargo', { statusEffects: { embargo: { turns: 5 } } }, {}],
  ])('respeita a supressão do item com %s', (_label, holderOverrides, stateOverrides) => {
    const holder = createPokemon({
      name: 'Portador', hp: 300, maxHP: 300, speedStat: 50,
      heldItem: 'safety-goggles', hadItem: true,
      ...holderOverrides,
    });
    const foe = createPokemon({ name: 'Oponente', hp: 300, maxHP: 300, speedStat: 40 });
    const initialState = createBattleState([holder], [foe], {
      weather: 'sand', weatherTurns: 5, ...stateOverrides,
    });

    const result = runWeatherTurn(initialState, {}, 46366);

    expect(result.finalState.team1[0].hp).toBe(282);
  });

  it('não protege quando o item foi removido', () => {
    const holder = createPokemon({
      name: 'Portador', hp: 300, maxHP: 300, speedStat: 50, heldItem: null, hadItem: true,
    });
    const foe = createPokemon({ name: 'Oponente', hp: 300, maxHP: 300, speedStat: 40 });
    const initialState = createBattleState([holder], [foe], { weather: 'sand', weatherTurns: 5 });

    const result = runWeatherTurn(initialState, {}, 46367);

    expect(result.finalState.team1[0].hp).toBe(282);
    expect(result.finalState.team1[0].consumedItem).toBeUndefined();
  });

  it('protege somente o lado do portador em batalha espelhada', () => {
    const holder = createPokemon({
      name: 'Portador P1', hp: 300, maxHP: 300, speedStat: 50,
      heldItem: 'safety-goggles', hadItem: true,
    });
    const foe = createPokemon({ name: 'Oponente P2', hp: 300, maxHP: 300, speedStat: 40 });
    const initialState = createBattleState([holder], [foe], { weather: 'sand', weatherTurns: 5 });

    const result = runWeatherTurn(initialState, {}, 46368);

    expect(result.finalState.team1[0].hp).toBe(300);
    expect(result.finalState.team2[0].hp).toBe(282);
  });

  it('não consome sorteio extra em relação ao mesmo turno sem o item', () => {
    const withGoggles = createPokemon({
      name: 'Portador', hp: 300, maxHP: 300, speedStat: 50,
      heldItem: 'safety-goggles', hadItem: true,
    });
    const withoutGoggles = createPokemon({ name: 'Portador', hp: 300, maxHP: 300, speedStat: 50 });
    const foe = createPokemon({ name: 'Oponente', hp: 300, maxHP: 300, speedStat: 40 });

    const protectedTurn = runWeatherTurn(createBattleState([withGoggles], [foe], { weather: 'sand', weatherTurns: 5 }), {}, 46369);
    const exposedTurn = runWeatherTurn(createBattleState([withoutGoggles], [foe], { weather: 'sand', weatherTurns: 5 }), {}, 46369);

    expect(protectedTurn.randomDraws).toBe(exposedTurn.randomDraws);
  });
});

describe('4.6.3.1 remoção de item e espelho', () => {
  it('Derrubada remove a Faixa de Foco e o item não ativa depois', () => {
    const knockOff = createMove({
      name: 'knock-off', displayName: 'Derrubada', type: 'dark', power: 65,
      accuracy: 100, uses: 10, maxUses: 10,
      effect: { status: 'knock-off-effect', chance: 100 },
    });
    const attacker = createPokemon({
      name: 'Atacante', hp: 300, maxHP: 300, speedStat: 120, moves: [knockOff, lethalStrike],
    });
    const holder = createPokemon({
      name: 'Portador', hp: 100, maxHP: 100, speedStat: 50,
      heldItem: 'focus-sash', hadItem: true,
    });
    const initialState = createBattleState([attacker], [holder]);

    const knocked = runTurn(initialState, { p1Action: createMoveAction(attacker, knockOff, 1) }, 46370);

    expect(knocked.finalState.team2[0].hp).toBeLessThan(100);
    expect(knocked.finalState.team2[0].hp).toBeGreaterThan(0);
    expect(knocked.finalState.team2[0].heldItem).toBeNull();
    expect(knocked.finalState.team2[0].consumedItem).toBeUndefined();

    const lethal = runTurn(knocked.finalState, { p1Action: createMoveAction(attacker, lethalStrike, 1) }, 46371);

    expect(lethal.finalState.team2[0].isFainted).toBe(true);
    expect(lethal.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it('a Faixa de Foco ativa no lado espelhado sem afetar o atacante', () => {
    const holder = createPokemon({
      name: 'Portador P1', hp: 100, maxHP: 100, speedStat: 50,
      heldItem: 'focus-sash', hadItem: true,
    });
    const attacker = createPokemon({ name: 'Atacante P2', hp: 300, maxHP: 300, speedStat: 120, moves: [lethalStrike] });
    const initialState = createBattleState([holder], [attacker]);

    const result = runTurn(initialState, { p2Action: createMoveAction(attacker, lethalStrike, 2) }, 46372);

    expect(result.finalState.team1[0].hp).toBe(1);
    expect(result.finalState.team1[0].consumedItem).toBe('focus-sash');
    expect(result.finalState.team2[0].hp).toBe(300);
  });

  it('o Seguro Fraqueza não ativa quando o item já foi removido', () => {
    const { attacker, initialState } = buildPolicyScenario({ heldItem: null, hadItem: true });

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, fireMove, 1) }, 46373);

    expect(result.finalState.team2[0].hp).toBeLessThan(300);
    expect(result.finalState.team2[0].statStages.attack).toBe(0);
    expect(result.finalState.team2[0].heldItem).toBeNull();
    expect(result.finalState.team2[0].consumedItem).toBeUndefined();
  });

  it('os Óculos de Proteção suprimidos não bloqueiam o pó', () => {
    const attacker = createPokemon({ name: 'Atacante', hp: 400, maxHP: 400, speedStat: 120, moves: [sleepPowder] });
    const holder = createPokemon({
      name: 'Portador', hp: 300, maxHP: 300, speedStat: 50, ability: 'klutz',
      heldItem: 'safety-goggles', hadItem: true,
    });
    const initialState = createBattleState([attacker], [holder]);

    const result = runTurn(initialState, { p1Action: createMoveAction(attacker, sleepPowder, 1) }, 46374);

    expect(result.finalState.team2[0].statusEffects.sleep).toBeDefined();
    expect(result.finalState.team2[0].heldItem).toBe('safety-goggles');
  });
});
