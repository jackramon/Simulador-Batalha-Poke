import { describe, expect, it } from 'vitest';
import { createBattleState, createMove, createPokemon, createSideHazards, createStatStages } from '../factories';
import { createBattleConfig, createMoveAction, createSwitchAction, runCoordinatorTurn } from '../integration/coordinator.helpers';
import { ABILITY_EFFECTS } from '../../data/abilities';
import { handleEelevateKnockoutBoost } from '../../services/engine/handlers/abilities/eelevate';
import { isGrounded } from '../../services/engine/handlers/terrain';
import { calculateTypeEffectiveness } from '../../services/engine/mechanics/effectiveness';
import {
  appendReplayCheckpoint,
  assertReplayCheckpoint,
  createBattleReplay,
  hashBattleReplayState,
  REPLAY_ENGINE_REVISION,
} from '../../services/replayLogic';
import type { LogEntry } from '../../types';

// Elevação (Eelevate) — Mega Eelektross: Levitação + Ultra Impulso.
// Flutua (imune a Terra e aos hazards de chão) e, ao nocautear com um golpe,
// aumenta em 1 estágio o atributo mais alto.

const earthquake = createMove({
  name: 'earthquake',
  displayName: 'Terremoto',
  power: 100,
  type: 'ground',
  accuracy: 100,
  isStatus: false,
  damageClass: 'physical',
});

const strongMove = createMove({ power: 100, type: 'normal', damageClass: 'physical' });
const weakMove = createMove({ power: 40, type: 'normal', damageClass: 'physical' });

const CONFIG = createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 90 });

describe('Elevação (Eelevate)', () => {
  it('expõe a habilidade no dicionário pt-BR', () => {
    expect(ABILITY_EFFECTS['eelevate']).toMatchObject({
      name: 'Elevação',
      type: 'immunity',
      value: 'ground',
    });
    expect(ABILITY_EFFECTS['eelevate'].desc).toContain('tipo Terra');
    expect(ABILITY_EFFECTS['eelevate'].desc).toContain('atributo mais alto');
  });

  it('imune a golpes do tipo Terra pelo caminho público', () => {
    const attacker = createPokemon({ id: 1, name: 'Atacante', moves: [earthquake] });
    const defender = createPokemon({
      id: 2,
      name: 'Defensor',
      ability: 'eelevate',
      hp: 100,
      maxHP: 100,
      moves: [weakMove],
    });
    const state = createBattleState([attacker], [defender]);

    const result = runCoordinatorTurn({
      seed: 5101,
      initialState: state,
      p1Action: createMoveAction(attacker, earthquake, 1),
      p2Action: undefined,
      config: CONFIG,
    });

    expect(result.finalState.currentPokemon2?.hp).toBe(100);
    expect(result.finalState.currentPokemon2?.isFainted).toBe(false);
  });

  it('perde a imunidade sob Gravidade (dano do Terremoto passa)', () => {
    const attacker = createPokemon({ id: 1, name: 'Atacante', moves: [earthquake] });
    const defender = createPokemon({
      id: 2,
      name: 'Defensor',
      ability: 'eelevate',
      hp: 100,
      maxHP: 100,
      moves: [weakMove],
    });
    const state = createBattleState([attacker], [defender], { gravity: true, gravityTurns: 5 });

    const result = runCoordinatorTurn({
      seed: 5102,
      initialState: state,
      p1Action: createMoveAction(attacker, earthquake, 1),
      p2Action: undefined,
      config: CONFIG,
    });

    expect(result.finalState.currentPokemon2?.hp).toBeLessThan(100);
  });

  it('Mold Breaker ignora a flutuação; sem ele a imunidade vale', () => {
    const immune = calculateTypeEffectiveness('ground', ['electric'], 'eelevate', 'none', 'earthquake');
    expect(immune.multiplier).toBe(0);

    const pierced = calculateTypeEffectiveness('ground', ['electric'], 'eelevate', 'mold-breaker', 'earthquake');
    expect(pierced.multiplier).not.toBe(0);
  });

  it('não toca o chão sem efeitos de aterramento', () => {
    const holder = createPokemon({ ability: 'eelevate', types: ['electric'] });
    expect(isGrounded(holder)).toBe(false);
  });

  it('Gravidade, Enraizar e Derrubada aterram o portador', () => {
    const gravityState = createBattleState([createPokemon({ ability: 'eelevate' })], [createPokemon()], {
      gravity: true,
      gravityTurns: 5,
    });
    expect(isGrounded(createPokemon({ ability: 'eelevate' }), gravityState)).toBe(true);
    expect(isGrounded(createPokemon({ ability: 'eelevate', statusEffects: { ingrain: { turns: -1 } } }))).toBe(true);
    expect(isGrounded(createPokemon({ ability: 'eelevate', statusEffects: { 'smack-down': { turns: -1 } } }))).toBe(true);
  });

  it('Ácido Gástrico suprime a flutuação', () => {
    const holder = createPokemon({
      ability: 'eelevate',
      statusEffects: { 'gastro-acid': { turns: -1 } },
    });
    expect(isGrounded(holder)).toBe(true);
  });

  it('entrar nos Espinhos não causa dano ao flutuador (caminho público)', () => {
    const makeRun = (ability: string) => {
      const fodder = createPokemon({ id: 11, name: 'Isca', hp: 400, maxHP: 400, moves: [weakMove] });
      const reserve = createPokemon({ id: 12, name: 'Reserva', ability, hp: 400, maxHP: 400, moves: [weakMove] });
      const opponent = createPokemon({ id: 22, name: 'Oponente', hp: 400, maxHP: 400, moves: [weakMove] });
      const state = createBattleState([fodder, reserve], [opponent], {
        p1Hazards: createSideHazards({ spikes: 3 }),
      });

      return runCoordinatorTurn({
        seed: 5103,
        initialState: state,
        p1Action: createSwitchAction(state.currentPokemon1!, reserve, 1),
        p2Action: undefined,
        config: createBattleConfig(),
      });
    };

    const floating = makeRun('eelevate');
    const grounded = makeRun('synchronize');

    expect(floating.finalState.currentPokemon1?.hp).toBe(400);
    expect(grounded.finalState.currentPokemon1?.hp).toBeLessThan(400);
  });

  it('aumenta o atributo mais alto ao nocautear (caminho público)', () => {
    const attacker = createPokemon({
      id: 1,
      name: 'Elevado',
      ability: 'eelevate',
      attackStat: 150,
      defenseStat: 80,
      spAttackStat: 90,
      spDefenseStat: 70,
      speedStat: 60,
      hp: 300,
      maxHP: 300,
      moves: [strongMove],
    });
    const defender = createPokemon({ id: 2, name: 'Alvo', hp: 10, maxHP: 100, moves: [weakMove] });
    const state = createBattleState([attacker], [defender]);

    const result = runCoordinatorTurn({
      seed: 5104,
      initialState: state,
      p1Action: createMoveAction(attacker, strongMove, 1),
      p2Action: undefined,
      config: CONFIG,
    });

    expect(result.finalState.currentPokemon2?.isFainted).toBe(true);
    expect(result.finalState.currentPokemon1?.statStages.attack).toBe(1);
    expect(result.finalState.currentPokemon1?.statStages.spAttack).toBe(0);
  });

  it('sem nocaute não há aumento', () => {
    const attacker = createPokemon({
      id: 1,
      name: 'Elevado',
      ability: 'eelevate',
      attackStat: 150,
      moves: [strongMove],
    });
    const defender = createPokemon({ id: 2, name: 'Alvo', hp: 100, maxHP: 400, moves: [weakMove] });
    const state = createBattleState([attacker], [defender]);

    const result = runCoordinatorTurn({
      seed: 5105,
      initialState: state,
      p1Action: createMoveAction(attacker, strongMove, 1),
      p2Action: undefined,
      config: CONFIG,
    });

    expect(result.finalState.currentPokemon2?.isFainted).toBe(false);
    expect(result.finalState.currentPokemon1?.statStages.attack).toBe(0);
  });

  it('emite log em português ao nocautear', () => {
    const attacker = createPokemon({
      name: 'Elevado',
      ability: 'eelevate',
      attackStat: 150,
      defenseStat: 80,
      spAttackStat: 90,
      spDefenseStat: 70,
      speedStat: 60,
    });
    const logs: LogEntry[] = [];

    const triggered = handleEelevateKnockoutBoost(attacker, logs);

    expect(triggered).toBe(true);
    expect(attacker.statStages.attack).toBe(1);
    expect(logs[0].message).toBe('Elevado aumentou seu Ataque devido a Elevação!');
  });

  it('escolhe o Atq. Especial quando é o atributo mais alto', () => {
    const attacker = createPokemon({
      name: 'Especial',
      ability: 'eelevate',
      attackStat: 70,
      defenseStat: 80,
      spAttackStat: 150,
      spDefenseStat: 90,
      speedStat: 60,
    });
    const logs: LogEntry[] = [];

    expect(handleEelevateKnockoutBoost(attacker, logs)).toBe(true);
    expect(attacker.statStages.spAttack).toBe(1);
    expect(attacker.statStages.attack).toBe(0);
  });

  it('respeita o teto de +6', () => {
    const attacker = createPokemon({
      name: 'Teto',
      ability: 'eelevate',
      attackStat: 150,
      statStages: createStatStages({ attack: 6 }),
    });
    const logs: LogEntry[] = [];

    expect(handleEelevateKnockoutBoost(attacker, logs)).toBe(false);
    expect(attacker.statStages.attack).toBe(6);
    expect(logs).toHaveLength(0);
  });

  it('não ativa sem a habilidade', () => {
    const attacker = createPokemon({ name: 'Comum', attackStat: 150 });
    const logs: LogEntry[] = [];

    expect(handleEelevateKnockoutBoost(attacker, logs)).toBe(false);
    expect(attacker.statStages.attack).toBe(0);
  });

  it('não ativa sob Gás Neutralizante', () => {
    const attacker = createPokemon({ name: 'Elevado', ability: 'eelevate', attackStat: 150 });
    const gasHolder = createPokemon({ id: 9, name: 'Gás', ability: 'neutralizing-gas' });
    const state = createBattleState([attacker], [gasHolder]);
    const logs: LogEntry[] = [];

    expect(handleEelevateKnockoutBoost(attacker, logs, state)).toBe(false);
    expect(attacker.statStages.attack).toBe(0);
  });

  it('mantém replay determinístico com Elevação ativada', () => {
    const seed = 91001;
    const createScenario = () => {
      const attacker = createPokemon({
        id: 1,
        name: 'Elevado',
        ability: 'eelevate',
        attackStat: 150,
        defenseStat: 80,
        spAttackStat: 90,
        spDefenseStat: 70,
        speedStat: 60,
        hp: 300,
        maxHP: 300,
        moves: [strongMove],
      });
      const defender = createPokemon({ id: 2, name: 'Alvo', hp: 10, maxHP: 100, moves: [weakMove] });
      return { attacker, defender, state: createBattleState([attacker], [defender]) };
    };

    const live = createScenario();
    const liveResult = runCoordinatorTurn({
      seed,
      initialState: live.state,
      p1Action: createMoveAction(live.attacker, strongMove, 1),
      p2Action: undefined,
      config: CONFIG,
    });

    expect(liveResult.finalState.currentPokemon1?.statStages.attack).toBe(1);

    const replay = createBattleReplay(live.state, CONFIG, seed);
    const withCheckpoint = appendReplayCheckpoint(replay, 1, liveResult.finalState);
    expect(() => assertReplayCheckpoint(withCheckpoint, 1, liveResult.finalState)).not.toThrow();

    const replayStart = createScenario();
    const replayed = runCoordinatorTurn({
      seed,
      initialState: replayStart.state,
      p1Action: createMoveAction(replayStart.attacker, strongMove, 1),
      p2Action: undefined,
      config: CONFIG,
    });

    const checkpoint = withCheckpoint.checkpoints!.find((entry) => entry.turn === 1)!;
    expect(hashBattleReplayState(replayed.finalState)).toBe(checkpoint.stateHash);
    expect(replayed.randomDraws).toBe(checkpoint.prngState.cursor);
    expect(REPLAY_ENGINE_REVISION).toBe('4.6.13');
  });
});
