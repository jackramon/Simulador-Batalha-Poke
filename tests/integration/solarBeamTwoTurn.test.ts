import { describe, expect, it } from 'vitest';
import type { BattleState, Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';
import {
  appendReplayCheckpoint,
  assertReplayCheckpoint,
  createBattleReplay,
  hashBattleReplayState,
} from '../../services/replayLogic';
import {
  createBattleConfig,
  createMoveAction,
  createSwitchAction,
  runCoordinatorTurn,
} from './coordinator.helpers';

const createSolarBeam = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'solar-beam',
  displayName: 'Raio Solar',
  type: 'grass',
  power: 120,
  accuracy: 100,
  damageClass: 'special',
  uses: 10,
  maxUses: 10,
  pp: 10,
  ...overrides,
});

const createSolarBeamUser = (moves: Move[], overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 3,
  name: 'Atacante',
  types: ['grass'],
  hp: 300,
  maxHP: 300,
  spAttackStat: 120,
  defenseStat: 80,
  spDefenseStat: 80,
  speedStat: 100,
  moves,
  ...overrides,
});

const createDefender = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 4,
  name: 'Alvo',
  ability: 'synchronize',
  types: ['fire'],
  hp: 400,
  maxHP: 400,
  defenseStat: 80,
  spDefenseStat: 80,
  speedStat: 50,
  moves: [],
  ...overrides,
});

const runSolarBeamTurns = (
  totalTurns: number,
  stateOverrides: Partial<BattleState> = {},
  configOverrides: Partial<Parameters<typeof createBattleConfig>[0]> = {},
  moveOverrides: Partial<Move> = {},
): { turns: ReturnType<typeof runCoordinatorTurn>[] } => {
  const solarBeam = createSolarBeam(moveOverrides);
  const attacker = createSolarBeamUser([solarBeam]);
  const defender = createDefender();
  let state = createBattleState([attacker], [defender], stateOverrides);
  const turns: ReturnType<typeof runCoordinatorTurn>[] = [];

  for (let turn = 0; turn < totalTurns; turn += 1) {
    const activeMove = state.currentPokemon1?.moves.find(move => move.name === 'solar-beam') ?? solarBeam;
    const turnResult = runCoordinatorTurn({
      seed: 468001,
      initialState: state,
      p1Action: createMoveAction(state.currentPokemon1!, activeMove, 1),
      config: createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 92.5, ...configOverrides }),
    });
    turns.push(turnResult);
    state = turnResult.finalState;
  }

  return { turns };
};

describe('Raio Solar (Solar Beam)', () => {
  it('carrega no primeiro turno sem dano e consome PP uma única vez', () => {
    const solarBeam = createMove({
      name: 'solar-beam',
      displayName: 'Raio Solar',
      type: 'grass',
      power: 120,
      accuracy: 100,
      damageClass: 'special',
      uses: 10,
      maxUses: 10,
      pp: 10,
    });
    const attacker = createPokemon({
      id: 3,
      name: 'Atacante',
      types: ['grass'],
      hp: 300,
      maxHP: 300,
      spAttackStat: 120,
      spDefenseStat: 80,
      speedStat: 100,
      moves: [solarBeam],
    });
    const defender = createPokemon({
      id: 4,
      name: 'Alvo',
      ability: 'synchronize',
      types: ['fire'],
      hp: 400,
      maxHP: 400,
      defenseStat: 80,
      spDefenseStat: 80,
      speedStat: 50,
      moves: [],
    });
    const initialState = createBattleState([attacker], [defender]);

    const turn = runCoordinatorTurn({
      seed: 468001,
      initialState,
      p1Action: createMoveAction(initialState.currentPokemon1!, solarBeam, 1),
      config: createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 92.5 }),
    });

    const actionStep = turn.steps.find(step => step.phase === 'after-action' && step.actionType === 'move');
    const logs = turn.steps.flatMap(step => step.logs).map(entry => entry.message);

    expect(logs).toContain('Atacante usou Raio Solar!');
    expect(logs).toContain('Atacante absorveu luz!');
    expect(actionStep?.state.currentPokemon2?.hp).toBe(400);
    expect(actionStep?.state.currentPokemon1?.chargingMove).toBe('solar-beam');
    expect(turn.steps.some(step => step.phase === 'after-action' && step.damageDealt)).toBe(false);
    expect(turn.finalState.currentPokemon1?.moves[0].uses).toBe(9);
  });

  it('dispara o dano no segundo turno sem consumir PP novamente', () => {
    const { turns } = runSolarBeamTurns(2);
    const chargeTurn = turns[0];
    const damageTurn = turns[1];
    const actionStep = damageTurn.steps.find(step => step.phase === 'after-action' && step.actionType === 'move');
    const logs = damageTurn.steps.flatMap(step => step.logs).map(entry => entry.message);

    expect(chargeTurn.finalState.currentPokemon1?.chargingMove).toBe('solar-beam');
    expect(actionStep?.damageDealt).toBe(true);
    expect(actionStep?.state.currentPokemon2?.hp).toBeLessThan(400);
    expect(logs.some(message => /Causou \d+ de dano!/.test(message))).toBe(true);
    expect(damageTurn.finalState.currentPokemon1?.chargingMove).toBeNull();
    expect(damageTurn.finalState.currentPokemon1?.moves[0].uses).toBe(9);
  });

  it('dispara no primeiro turno sob Sol sem deixar estado de carga', () => {
    const solarBeam = createSolarBeam();
    const attacker = createSolarBeamUser([solarBeam]);
    const defender = createDefender();
    const initialState = createBattleState([attacker], [defender], {
      weather: 'sun',
      weatherTurns: 5,
    });

    const turn = runCoordinatorTurn({
      seed: 468001,
      initialState,
      p1Action: createMoveAction(initialState.currentPokemon1!, solarBeam, 1),
      config: createBattleConfig({ weatherEnabled: true, forceAccuracyOutcome: 'hit', fixedRoll: 92.5 }),
    });

    const actionStep = turn.steps.find(step => step.phase === 'after-action' && step.actionType === 'move');
    const logs = turn.steps.flatMap(step => step.logs).map(entry => entry.message);

    expect(logs).toContain('Atacante usou Raio Solar!');
    expect(logs).not.toContain('Atacante absorveu luz!');
    expect(actionStep?.damageDealt).toBe(true);
    expect(actionStep?.state.currentPokemon2?.hp).toBeLessThan(400);
    expect(actionStep?.state.currentPokemon1?.chargingMove).toBeNull();
    expect(turn.finalState.currentPokemon1?.moves[0].uses).toBe(9);
  });

it('não executa o Raio Solar automaticamente quando o carregamento é interrompido por troca', () => {
  const solarBeam = createSolarBeam();
  const attacker = createSolarBeamUser([solarBeam]);
  const reserve = createSolarBeamUser([], { id: 5, name: 'Reserva', types: ['normal'] });
  const defender = createDefender();
  let state = createBattleState([attacker, reserve], [defender]);

  const charge = runCoordinatorTurn({
    seed: 468001,
    initialState: state,
    p1Action: createMoveAction(state.currentPokemon1!, solarBeam, 1),
    config: createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 92.5 }),
  });

  const switchTurn = runCoordinatorTurn({
    seed: 468001,
    initialState: charge.finalState,
    p1Action: createSwitchAction(charge.finalState.currentPokemon1!, reserve, 1),
    config: createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 92.5 }),
  });

  expect(charge.finalState.currentPokemon1?.chargingMove).toBe('solar-beam');
  expect(switchTurn.steps.some(step => step.phase === 'after-action' && step.actionType === 'move')).toBe(false);
  expect(switchTurn.finalState.currentPokemon2?.hp).toBe(400);
  expect(switchTurn.finalState.currentPokemon1?.chargingMove).toBeNull();
  expect(switchTurn.finalState.currentPokemon1?.moves).toHaveLength(0);
  expect(switchTurn.finalState.team1[0].chargingMove).toBeNull();
  expect(switchTurn.finalState.team1[0].instanceId).toBe(attacker.instanceId);
});

it('Sonâmbulo sem Sol falha apropriadamente e não guarda dano do Raio Solar', () => {
  const solarBeam = createSolarBeam();
  const sleepTalk = createMove({
    name: 'sleep-talk',
    displayName: 'Sonâmbulo',
    type: 'psychic',
    power: 0,
    accuracy: 100,
    isStatus: true,
    damageClass: 'status',
    uses: 10,
    maxUses: 10,
  });
  const attacker = createSolarBeamUser([sleepTalk, solarBeam], {
    ability: 'comatose',
  });
  const defender = createDefender();
  const initialState = createBattleState([attacker], [defender]);

  const turn = runCoordinatorTurn({
    seed: 468001,
    initialState,
    p1Action: createMoveAction(initialState.currentPokemon1!, sleepTalk, 1),
    config: createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 92.5 }),
  });

  const logs = turn.steps.flatMap(step => step.logs).map(entry => entry.message);

  expect(logs).toContain('Mas falhou! Raio Solar não pode ser usado via Sonâmbulo.');
  expect(turn.steps.some(step => step.phase === 'after-action' && step.damageDealt)).toBe(false);
  expect(turn.finalState.currentPokemon2?.hp).toBe(400);
  expect(turn.finalState.currentPokemon1?.chargingMove).toBeNull();
  expect(turn.finalState.currentPokemon1?.moves[0].uses).toBe(9);
  expect(turn.finalState.currentPokemon1?.moves[1].uses).toBe(10);
});

const WEATHERS = [
  { label: 'Chuva', weather: 'rain' as const },
  { label: 'Areia', weather: 'sand' as const },
  { label: 'Neve', weather: 'snow' as const },
  { label: 'Granizo', weather: 'hail' as const },
];

it.each(WEATHERS)('continua carregando em $label e reduz o poder à metade no segundo turno', ({ weather }) => {
  const runWeatherDamage = (power: number) => {
    const { turns } = runSolarBeamTurns(
      2,
      { weather, weatherTurns: 5 },
      { weatherEnabled: true },
      { power },
    );
    const chargeStep = turns[0].steps.find(step => step.phase === 'after-action' && step.actionType === 'move');
    const damageStep = turns[1].steps.find(step => step.phase === 'after-action' && step.actionType === 'move');
    const damageLogs = turns[1].steps.flatMap(step => step.logs).map(entry => entry.message);

    return { chargeStep, damageStep, damageLogs };
  };

  const reduced = runWeatherDamage(120);

  expect(reduced.chargeStep?.state.currentPokemon2?.hp).toBe(400);
  expect(reduced.chargeStep?.state.currentPokemon1?.chargingMove).toBe('solar-beam');
  expect(reduced.damageStep?.damageDealt).toBe(true);
  expect(reduced.damageStep?.state.currentPokemon2?.hp).toBeLessThan(400);
  expect(reduced.damageLogs).toContain('O poder de Raio Solar foi reduzido pelo clima!');

  const readDirectDamage = (logs: string[]): number => {
    const damageLog = [...logs].reverse().find(message => /^Causou \d+ de dano!$/.test(message));
    const amount = damageLog?.match(/^Causou (\d+) de dano!$/)?.[1];
    if (!amount) throw new Error(`Dano direto não encontrado para o clima ${weather}`);
    return Number(amount);
  };

  // O poder 120 cai para 60 pelo clima: o dano direto é o mesmo de um golpe de
  // poder 60 sem redução climática. O HP final pode diferir pelo dano residual,
  // então a comparação é feita no dano direto, não no PV restante.
  const noWeatherHalfPower = runSolarBeamTurns(
    2,
    { weather: 'none', weatherTurns: 0 },
    { weatherEnabled: false },
    { power: 60 },
  );
  const halfPowerLogs = noWeatherHalfPower.turns[1].steps
    .flatMap(step => step.logs)
    .map(entry => entry.message);

  expect(readDirectDamage(reduced.damageLogs)).toBe(readDirectDamage(halfPowerLogs));
});

const TWO_TURN_REGRESSIONS = [
  { label: 'Lâmina Solar', name: 'solar-blade', displayName: 'Lâmina Solar', type: 'grass', damageClass: 'special' as const },
  { label: 'Ataque Aéreo', name: 'sky-attack', displayName: 'Ataque Aéreo', type: 'flying', damageClass: 'physical' as const },
  { label: 'Cavar', name: 'dig', displayName: 'Cavar', type: 'ground', damageClass: 'physical' as const },
];

it.each(TWO_TURN_REGRESSIONS)('preserva a carga de dois turnos de $label', ({ name, displayName, type, damageClass }) => {
  const move = createMove({
    name,
    displayName,
    type,
    power: 100,
    accuracy: 100,
    damageClass,
    uses: 10,
    maxUses: 10,
  });
  const attacker = createPokemon({
    id: 6,
    name: 'Regressão',
    ability: 'synchronize',
    types: ['normal'],
    hp: 300,
    maxHP: 300,
    attackStat: 150,
    spAttackStat: 150,
    defenseStat: 80,
    spDefenseStat: 80,
    speedStat: 100,
    moves: [move],
  });
  const defender = createDefender();
  let state = createBattleState([attacker], [defender]);

  const turns: ReturnType<typeof runCoordinatorTurn>[] = [];
  for (let turn = 0; turn < 2; turn += 1) {
    const turnResult = runCoordinatorTurn({
      seed: 468001,
      initialState: state,
      p1Action: createMoveAction(state.currentPokemon1!, state.currentPokemon1!.moves[0], 1),
      config: createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 92.5 }),
    });
    turns.push(turnResult);
    state = turnResult.finalState;
  }

  const chargeStep = turns[0].steps.find(step => step.phase === 'after-action' && step.actionType === 'move');
  const damageStep = turns[1].steps.find(step => step.phase === 'after-action' && step.actionType === 'move');

  expect(chargeStep?.state.currentPokemon2?.hp).toBe(400);
  expect(chargeStep?.state.currentPokemon1?.chargingMove).toBe(name);
  expect(damageStep?.damageDealt).toBe(true);
  expect(damageStep?.state.currentPokemon2?.hp).toBeLessThan(400);
  expect(turns[1].finalState.currentPokemon1?.chargingMove).toBeNull();
  expect(turns[1].finalState.currentPokemon1?.moves[0].uses).toBe(9);
});

it('preserva determinismo e continua rejeitando divergência real no replay', () => {
  const runTwoTurns = () => runSolarBeamTurns(2).turns;
  const first = runTwoTurns();
  const second = runTwoTurns();
  const firstFinal = first[1].finalState;
  const secondFinal = second[1].finalState;

  expect(secondFinal.currentPokemon1?.moves[0].uses).toBe(firstFinal.currentPokemon1?.moves[0].uses);
  expect(hashBattleReplayState(secondFinal)).toBe(hashBattleReplayState(firstFinal));
  expect(second[1].randomDraws).toBe(first[1].randomDraws);

  const initialState = createBattleState(
    [createSolarBeamUser([createSolarBeam()])],
    [createDefender()],
  );
  const replay = createBattleReplay(
    initialState,
    createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 92.5 }),
    468001,
  );
  const withCheckpoint = appendReplayCheckpoint(replay, 2, firstFinal);
  const tampered = structuredClone(firstFinal);
  if (tampered.currentPokemon2) tampered.currentPokemon2.hp -= 1;

  expect(() => assertReplayCheckpoint(withCheckpoint, 2, tampered))
    .toThrow(/Divergência de replay no turno 2/);
});
});