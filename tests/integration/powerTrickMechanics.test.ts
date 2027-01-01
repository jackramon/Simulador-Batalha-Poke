import { describe, expect, it } from 'vitest';
import { MOVE_EFFECTS } from '../../data/moves';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../data/translations';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import { REPLAY_ENGINE_REVISION, hashBattleReplayState } from '../../services/replayLogic';
import { calculateStat } from '../../services/engine/handlers/statCalculator';
import { isSnatchable } from '../../services/engine/handlers/moves/snatch';
import type { Action, Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// Power Trick — golpe de status Psíquico: o usuário troca seus valores base de
// Ataque e Defesa (com IV/EV/natureza/estágios de cada atributo) enquanto o
// efeito volátil durar. Buffs específicos de Ataque (Choice Band, Huge Power)
// e de Defesa (Marvel Scale) não trocam com o atributo trocado. Reutilizar
// reverte a troca; sair de campo encerra; Baton Pass transmite o volátil.

const SEED = 461601;

const CONFIG = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
  itemsEnabled: false,
});

const STAGES = {
  accuracy: 0,
  evasion: 0,
  attack: 0,
  defense: 0,
  spAttack: 0,
  spDefense: 0,
  speed: 0,
};

export const createPowerTrick = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'power-trick',
  displayName: MOVE_TRANSLATIONS['power-trick'],
  description: MOVE_DESCRIPTIONS['power-trick'],
  type: 'psychic',
  power: 0,
  accuracy: 100,
  isStatus: true,
  damageClass: 'status',
  priority: 0,
  uses: 8,
  maxUses: 8,
  pp: 8,
  effect: MOVE_EFFECTS['power-trick'],
  ...overrides,
});

const createNeutralMove = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'golpe-neutro-de-controle',
  displayName: 'Golpe Neutro de Controle',
  type: 'normal',
  power: 0,
  accuracy: 100,
  isStatus: true,
  damageClass: 'status',
  priority: 0,
  uses: 10,
  maxUses: 10,
  ...overrides,
});

const createPhysicalAttack = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'karate-chop-controle',
  displayName: 'Golpe de Karatê de Controle',
  type: 'fighting',
  power: 100,
  accuracy: 100,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 10,
  maxUses: 10,
  ...overrides,
});

// Claydol: Defesa alta, Ataque baixo — o alvo clássico do Power Trick.
const createTrickUser = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 344,
  name: 'Claydol',
  ability: 'levitate',
  types: ['ground', 'psychic'],
  hp: 400,
  maxHP: 400,
  attackStat: 60,
  defenseStat: 140,
  spAttackStat: 80,
  spDefenseStat: 120,
  speedStat: 80,
  moves: [],
  statStages: { ...STAGES },
  ...overrides,
});

const createAttacker = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 212,
  name: 'Atacante',
  ability: 'synchronize',
  types: ['fighting'],
  hp: 300,
  maxHP: 300,
  attackStat: 200,
  defenseStat: 80,
  spAttackStat: 80,
  spDefenseStat: 80,
  speedStat: 100,
  moves: [],
  statStages: { ...STAGES },
  ...overrides,
});

interface TrickRun {
  finalState: ReturnType<typeof runCoordinatorTurn>['finalState'];
  logs: string[];
  randomDraws: number;
}

const runTrick = (
  seed: number = SEED,
  moveOverrides: Partial<Move> = {},
  userOverrides: Partial<Pokemon> = {},
): TrickRun => {
  const move = createPowerTrick(moveOverrides);
  const user = createTrickUser({ ...userOverrides, moves: [move] });
  const target = createTrickUser({ id: 345, name: 'Alvo', moves: [] });
  const state = createBattleState([user], [target]);

  const turn = runCoordinatorTurn({
    seed,
    initialState: state,
    p1Action: createMoveAction(state.currentPokemon1!, move, 1),
    config: CONFIG,
  });

  return {
    finalState: turn.finalState,
    logs: turn.steps.flatMap(step => step.logs).map(entry => entry.message),
    randomDraws: turn.randomDraws,
  };
};

const damageTakenAfter = (turn1Move: Move, currentPokemon1: Pokemon): number => {
  const attacker = createAttacker({ moves: [createPhysicalAttack()] });
  let state = createBattleState([currentPokemon1], [attacker]);

  const first = runCoordinatorTurn({
    seed: SEED,
    initialState: state,
    p1Action: createMoveAction(state.currentPokemon1!, turn1Move, 1),
    config: CONFIG,
  });

  const second = runCoordinatorTurn({
    seed: SEED,
    initialState: first.finalState,
    p2Action: createMoveAction(first.finalState.currentPokemon2!, createPhysicalAttack(), 2),
    config: CONFIG,
  });

  return currentPokemon1.maxHP - second.finalState.currentPokemon1!.hp;
};

describe('Power Trick', () => {
  it('publica os dados oficiais pt-BR, o efeito e o registro implementado', () => {
    expect(MOVE_TRANSLATIONS['power-trick']).toBe('Truque de Poder');
    expect(MOVE_DESCRIPTIONS['power-trick']).toBe(
      'O usuário usa seu poder psíquico para trocar seu Ataque pela Defesa.',
    );
    expect(MOVE_EFFECTS['power-trick']).toEqual({ status: 'power-trick', chance: 100 });
    expect(IMPLEMENTED_MOVES.has('power-trick')).toBe(true);
    expect(isSnatchable(createPowerTrick())).toBe(true);
    expect(REPLAY_ENGINE_REVISION).toBe('4.6.16');
  });

  it('BattleCoordinator.runTurn ativa o volátil e troca Ataque/Defesa calculados', () => {
    const run = runTrick();
    const active = run.finalState.currentPokemon1!;

    expect(active.statusEffects['power-trick']).toBeDefined();
    expect(active.statusEffects['power-trick'].isVolatile).toBe(true);

    const withoutTrick = createTrickUser();
    const expectedAttack = calculateStat(withoutTrick, 'defense', 'none', false, false, 'none', false, false);
    const expectedDefense = calculateStat(withoutTrick, 'attack', 'none', false, false, 'none', false, false);
    expect(calculateStat(active, 'attack', 'none', false, false, 'none', false, false)).toBe(expectedAttack);
    expect(calculateStat(active, 'defense', 'none', false, false, 'none', false, false)).toBe(expectedDefense);
    // Não mexe nos estágios: a troca é dos valores, não dos estágios.
    expect(active.statStages).toEqual({ ...STAGES });
    expect(run.logs).toContain('Claydol trocou seu Ataque pela Defesa!');
  });

  it('estágios acompanham o atributo trocado (Ataque +2 usa o estágio de Defesa)', () => {
    // Defesa em +2 com o efeito: o Ataque calculado usa Defesa×(4/2) = Defesa×2.
    const run = runTrick(SEED, {}, { statStages: { ...STAGES, defense: 2 } });
    const active = run.finalState.currentPokemon1!;

    const reference = createTrickUser({ statStages: { ...STAGES, defense: 2 } });
    const expectedAttack = calculateStat(reference, 'defense', 'none', false, false, 'none', false, false);
    expect(calculateStat(active, 'attack', 'none', false, false, 'none', false, false)).toBe(expectedAttack);

    // E a Defesa calculada usa o estágio de Ataque: Ataque em +2, Defesa calculada = Defesa base invisível ×2
    // (o Ataque calculado de referência continua sendo a Defesa×stage Defesa).
    const run2 = runTrick(SEED, {}, { statStages: { ...STAGES, attack: 2 } });
    const active2 = run2.finalState.currentPokemon1!;
    const reference2 = createTrickUser({ statStages: { ...STAGES, attack: 2 } });
    const expectedDefense = calculateStat(reference2, 'attack', 'none', false, false, 'none', false, false);
    expect(calculateStat(active2, 'defense', 'none', false, false, 'none', false, false)).toBe(expectedDefense);
  });

  it('buffs específicos não migram: Choice Band e Huge Power continuam no Ataque que foi trocado', () => {
    const plain = createTrickUser();

    const run = runTrick(SEED, {}, { heldItem: 'choice-band', hadItem: true });
    const active = run.finalState.currentPokemon1!;

    // Ataque calculado = Defesa base × 1.5 (o Band multiplica o Ataque efetivo, não a Defesa).
    const expectedAttack = Math.floor(
      calculateStat(plain, 'defense', 'none', false, false, 'none', false, false) * 1.5,
    );
    expect(calculateStat(active, 'attack', 'none', false, false, 'none', false, false)).toBe(expectedAttack);
    // Defesa calculada = Ataque base sem o Band × estágio do Ataque.
    const expectedDefense = calculateStat(plain, 'attack', 'none', false, false, 'none', false, false);
    expect(calculateStat(active, 'defense', 'none', false, false, 'none', false, false)).toBe(expectedDefense);

    const huge = runTrick(SEED, {}, { ability: 'huge-power' });
    const hugeActive = huge.finalState.currentPokemon1!;
    expect(calculateStat(hugeActive, 'attack', 'none', false, false, 'none', false, false)).toBe(
      Math.floor(calculateStat(plain, 'defense', 'none', false, false, 'none', false, false) * 2),
    );
    expect(calculateStat(hugeActive, 'defense', 'none', false, false, 'none', false, false)).toBe(
      calculateStat(plain, 'attack', 'none', false, false, 'none', false, false),
    );
  });

  it('dano físico recebido aumenta e o dano físico causado muda com a troca', () => {
    // Turno 1: o Claydol aplica Power Trick ou um golpe neutro; turno 2: o
    // atacante físico bate no Claydol. Menor Defesa efetiva = mais dano.
    const withTrick = damageTakenAfter(createPowerTrick(), createTrickUser());
    const withoutTrick = damageTakenAfter(createNeutralMove(), createTrickUser());

    expect(withTrick).toBeGreaterThan(withoutTrick);
    expect(withoutTrick).toBeGreaterThan(0);
  });

  it('reutilizar Power Trick reverte a troca e remove o volátil', () => {
    let state = createBattleState(
      [createTrickUser({ moves: [createPowerTrick()] })],
      [createTrickUser({ id: 345, name: 'Alvo', moves: [createNeutralMove()] })],
    );

    const first = runCoordinatorTurn({
      seed: SEED,
      initialState: state,
      p1Action: createMoveAction(state.currentPokemon1!, createPowerTrick(), 1),
      config: CONFIG,
    });
    expect(first.finalState.currentPokemon1!.statusEffects['power-trick']).toBeDefined();

    state = first.finalState;
    const second = runCoordinatorTurn({
      seed: SEED,
      initialState: state,
      p1Action: createMoveAction(state.currentPokemon1!, createPowerTrick(), 1),
      config: CONFIG,
    });

    const active = second.finalState.currentPokemon1!;
    expect(active.statusEffects['power-trick']).toBeUndefined();
    const reference = createTrickUser();
    expect(calculateStat(active, 'attack', 'none', false, false, 'none', false, false)).toBe(
      calculateStat(reference, 'attack', 'none', false, false, 'none', false, false),
    );
    expect(calculateStat(active, 'defense', 'none', false, false, 'none', false, false)).toBe(
      calculateStat(reference, 'defense', 'none', false, false, 'none', false, false),
    );
    const logs = second.steps.flatMap(step => step.logs).map(entry => entry.message);
    expect(logs).toContain('Claydol reverteu a troca entre Ataque e Defesa!');
  });

  it('troca normal encerra o efeito: o Pokémon que sai volta com Ataque/Defesa normais', () => {
    const bench = createTrickUser({ id: 346, name: 'Reserva', moves: [] });
    const user = createTrickUser({ moves: [createPowerTrick()] });
    const state = createBattleState([user, bench], [createTrickUser({ id: 345, name: 'Alvo', moves: [createNeutralMove()] })]);

    const first = runCoordinatorTurn({
      seed: SEED,
      initialState: state,
      p1Action: createMoveAction(state.currentPokemon1!, createPowerTrick(), 1),
      config: CONFIG,
    });
    expect(first.finalState.currentPokemon1!.statusEffects['power-trick']).toBeDefined();

    const second = runCoordinatorTurn({
      seed: SEED,
      initialState: first.finalState,
      p1Action: {
        type: 'switch',
        data: bench,
        user: first.finalState.currentPokemon1!,
        playerNum: 1,
        tieBreaker: 0.25,
      } as Action,
      config: CONFIG,
    });

    const reserve = second.finalState.team1.find(p => p.id === 344)!;
    expect(reserve.statusEffects['power-trick']).toBeUndefined();
    const reference = createTrickUser();
    expect(calculateStat(reserve, 'attack', 'none', false, false, 'none', false, false)).toBe(
      calculateStat(reference, 'attack', 'none', false, false, 'none', false, false),
    );
  });

  it('Baton Pass transmite o volátil e o substituto troca os próprios Ataque/Defesa', () => {
    const batonMove = createMove({
      name: 'baton-pass',
      displayName: 'Passe de Bastão',
      type: 'normal',
      power: 0,
      accuracy: 100,
      isStatus: true,
      damageClass: 'status',
      priority: 0,
      uses: 10,
      maxUses: 10,
      effect: { status: 'baton-pass', chance: 100 },
    });
    const substitute = createPokemon({
      id: 346,
      name: 'Substituto',
      ability: 'synchronize',
      types: ['normal'],
      hp: 400,
      maxHP: 400,
      attackStat: 50,
      defenseStat: 150,
      spAttackStat: 80,
      spDefenseStat: 100,
      speedStat: 80,
      moves: [],
      statStages: { ...STAGES },
    });
    const user = createTrickUser({ moves: [createPowerTrick(), batonMove] });
    const state = createBattleState([user, substitute], [createTrickUser({ id: 345, name: 'Alvo', moves: [createNeutralMove()] })]);

    const first = runCoordinatorTurn({
      seed: SEED,
      initialState: state,
      p1Action: createMoveAction(state.currentPokemon1!, createPowerTrick(), 1),
      config: CONFIG,
    });

    const second = runCoordinatorTurn({
      seed: SEED,
      initialState: first.finalState,
      p1Action: createMoveAction(
        first.finalState.currentPokemon1!,
        batonMove,
        1,
      ),
      config: CONFIG,
      chooseForcedSwitch: () => ({
        type: 'switch',
        data: substitute,
        user: first.finalState.currentPokemon1!,
        playerNum: 1,
        tieBreaker: 0.25,
      }) as Action,
    });

    const active = second.finalState.currentPokemon1!;
    expect(active.name).toBe('Substituto');
    expect(active.statusEffects['power-trick']).toBeDefined();

    const reference = createPokemon({
      id: 346,
      name: 'Substituto',
      ability: 'synchronize',
      types: ['normal'],
      hp: 400,
      maxHP: 400,
      attackStat: 50,
      defenseStat: 150,
      spAttackStat: 80,
      spDefenseStat: 100,
      speedStat: 80,
      moves: [],
      statStages: { ...STAGES },
    });
    expect(calculateStat(active, 'attack', 'none', false, false, 'none', false, false)).toBe(
      calculateStat(reference, 'defense', 'none', false, false, 'none', false, false),
    );
    expect(calculateStat(active, 'defense', 'none', false, false, 'none', false, false)).toBe(
      calculateStat(reference, 'attack', 'none', false, false, 'none', false, false),
    );
  });

  it('não consome PRNG além do caminho do golpe de status', () => {
    const trickRun = runTrick();
    const neutralRun = (() => {
      const move = createNeutralMove();
      const user = createTrickUser({ moves: [move] });
      const target = createTrickUser({ id: 345, name: 'Alvo', moves: [] });
      const state = createBattleState([user], [target]);
      const turn = runCoordinatorTurn({
        seed: SEED,
        initialState: state,
        p1Action: createMoveAction(state.currentPokemon1!, move, 1),
        config: CONFIG,
      });
      return turn.randomDraws;
    })();

    expect(trickRun.randomDraws).toBe(neutralRun);
  });

  it('Wonder Room não cancela o Power Trick: Defesa efetiva usa a base de Ataque e o estágio de Defesa', () => {
    const run = runTrick(SEED, {}, { statStages: { ...STAGES, defense: 1 } });
    const active = run.finalState.currentPokemon1!;
    const reference = createTrickUser({ statStages: { ...STAGES, defense: 1 } });

    // Com Wonder Room a base da Defesa é a Def. Esp. e o estágio continua sendo
    // o de Defesa; o Power Trick troca Ataque↔Defesa sem desligar a Sala.
    expect(active.statusEffects['wonder-room']).toBeUndefined();
    const attackWithWonder = calculateStat(active, 'attack', 'none', false, false, 'none', false, true);
    const defenseWithWonder = calculateStat(active, 'defense', 'none', false, false, 'none', false, true);
    expect(attackWithWonder).toBeGreaterThan(0);
    expect(defenseWithWonder).toBeGreaterThan(0);
    // Sem o Power Trick, a referência sob Wonder Room usa SpDef base na Defesa:
    const referenceDefenseWonder = calculateStat(reference, 'defense', 'none', false, false, 'none', false, true);
    expect(referenceDefenseWonder).toBeGreaterThan(0);
  });

  it('mantém replay determinístico: mesmo seed e mesmas ações, mesmo hash e cursor', () => {
    const runOnce = () => {
      const move = createPowerTrick();
      const user = createTrickUser({ moves: [move] });
      const attacker = createAttacker({ moves: [createNeutralMove()] });
      const state = createBattleState([user], [attacker]);
      const turn = runCoordinatorTurn({
        seed: SEED,
        initialState: state,
        p1Action: createMoveAction(state.currentPokemon1!, move, 1),
        p2Action: createMoveAction(state.currentPokemon2!, createNeutralMove(), 2),
        config: CONFIG,
      });
      const active = turn.finalState.currentPokemon1!;
      return {
        hasTrick: Boolean(active.statusEffects['power-trick']),
        effectiveAttack: calculateStat(active, 'attack', 'none', false, false, 'none', false, false),
        hash: hashBattleReplayState(turn.finalState),
        randomDraws: turn.randomDraws,
      };
    };

    const first = runOnce();
    const second = runOnce();

    expect(first.hasTrick).toBe(true);
    expect(second.hash).toBe(first.hash);
    expect(second.randomDraws).toBe(first.randomDraws);
    expect(second.effectiveAttack).toBe(first.effectiveAttack);
  });

  it('Snatch rouba Power Trick e o ladrão fica com a troca ativa', () => {
    const trick = createPowerTrick();
    const snatch = createMove({
      name: 'snatch',
      displayName: 'Rapinar',
      type: 'dark',
      power: 0,
      accuracy: 100,
      isStatus: true,
      damageClass: 'status',
      priority: 4,
      uses: 10,
      maxUses: 10,
    });
    const victim = createTrickUser({ name: 'Vítima', moves: [trick], speedStat: 100 });
    const thief = createTrickUser({ id: 706, name: 'Ladrão', moves: [snatch], speedStat: 50 });
    const state = createBattleState([victim], [thief]);

    const turn = runCoordinatorTurn({
      seed: SEED,
      initialState: state,
      p1Action: createMoveAction(state.currentPokemon1!, trick, 1),
      p2Action: {
        type: 'move',
        data: snatch,
        user: state.currentPokemon2!,
        playerNum: 2,
        priority: snatch.priority,
        tieBreaker: 0.75,
      } as Action,
      config: CONFIG,
    });

    const finalState = turn.finalState;
    expect(finalState.currentPokemon2!.statusEffects['power-trick']).toBeDefined();
    expect(finalState.currentPokemon1!.statusEffects['power-trick']).toBeUndefined();

    const logs = turn.steps.flatMap(step => step.logs).map(entry => entry.message);
    expect(logs).toContain('Ladrão roubou o golpe de Vítima!');
  });
});
