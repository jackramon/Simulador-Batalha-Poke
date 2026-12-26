import { describe, expect, it } from 'vitest';
import { MOVE_EFFECTS } from '../../data/moves';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS, STATUS_TRANSLATIONS } from '../../data/translations';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import { isTrapped } from '../../services/battleUtils';
import { isGrounded } from '../../services/engine/handlers/terrain';
import type { Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, createSwitchAction, runCoordinatorTurn } from './coordinator.helpers';

// Enraizar (Ingrain): golpe de status Grama, alvo no próprio usuário. Cura 1/16 do HP
// máximo no fim de cada turno (Big Root amplia em 30%), impede a troca voluntária e a
// troca forçada (Roar/Whirlwind/Dragon Tail/Circle Throw) e aterra o usuário. Cura
// bloqueada por Heal Block/Psychic Noise. Isenção total: tipo Fantasma não fica preso.

const SEED = 461100;

const CONFIG = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
  itemsEnabled: false,
});

const createIngrainMove = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'ingrain',
  displayName: MOVE_TRANSLATIONS['ingrain'],
  description: MOVE_DESCRIPTIONS['ingrain'],
  type: 'grass',
  power: 0,
  accuracy: 100,
  isStatus: true,
  damageClass: 'status',
  priority: 0,
  uses: 20,
  maxUses: 20,
  pp: 20,
  effect: MOVE_EFFECTS['ingrain'],
  ...overrides,
});

const createNeutralMove = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'golpe-neutro',
  displayName: 'Golpe Neutro',
  type: 'normal',
  power: 40,
  accuracy: 100,
  isStatus: false,
  damageClass: 'physical',
  uses: 10,
  maxUses: 10,
  ...overrides,
});

const createUser = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 407,
  name: 'Roserade',
  ability: 'synchronize',
  types: ['grass', 'poison'],
  hp: 160,
  maxHP: 160,
  attackStat: 120,
  defenseStat: 100,
  spAttackStat: 140,
  spDefenseStat: 100,
  speedStat: 130,
  weight: 145,
  moves: [],
  ...overrides,
});

const createOpponent = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 516,
  name: 'Munna',
  ability: 'synchronize',
  types: ['psychic'],
  hp: 160,
  maxHP: 160,
  attackStat: 80,
  defenseStat: 100,
  spAttackStat: 120,
  spDefenseStat: 100,
  speedStat: 60,
  moves: [createNeutralMove()],
  ...overrides,
});

const createReserve = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 7001,
  name: 'Reserva',
  ability: 'synchronize',
  types: ['normal'],
  hp: 160,
  maxHP: 160,
  moves: [createNeutralMove()],
  ...overrides,
});

interface IngrainRun {
  finalState: ReturnType<typeof createBattleState>;
  user: Pokemon;
  opponent: Pokemon;
  logs: string[];
}

const runIngrainTurn = (options: {
  seed?: number;
  userOverrides?: Partial<Pokemon>;
  opponentOverrides?: Partial<Pokemon>;
  moveOverrides?: Partial<Move>;
  config?: Partial<ReturnType<typeof createBattleConfig>>;
  withReserve?: boolean;
} = {}): IngrainRun => {
  const move = createIngrainMove(options.moveOverrides);
  const user = createUser({ ...options.userOverrides, moves: [move] });
  const opponent = createOpponent(options.opponentOverrides);
  const reserve = options.withReserve ? createReserve() : undefined;
  const initialState = createBattleState([user], reserve ? [opponent, reserve] : [opponent]);

  const turn = runCoordinatorTurn({
    seed: options.seed ?? SEED,
    initialState,
    p1Action: createMoveAction(initialState.currentPokemon1!, move, 1),
    config: createBattleConfig({ ...CONFIG, ...options.config }),
  });

  return {
    finalState: turn.finalState,
    user: turn.finalState.currentPokemon1!,
    opponent: turn.finalState.currentPokemon2!,
    logs: turn.steps.flatMap(step => step.logs).map(entry => entry.message),
  };
};

describe('Enraizar — dados oficiais', () => {
  it('publica efeito explícito, tradução e descrição em pt-BR', () => {
    expect(MOVE_EFFECTS['ingrain']).toEqual({ status: 'ingrain', chance: 100 });
    expect(MOVE_TRANSLATIONS['ingrain']).toBe('Enraizar');
    expect(MOVE_DESCRIPTIONS['ingrain']).toBe(
      'O usuário lança raízes que restauram HP a cada turno, mas o impedem de fugir.',
    );
    expect(IMPLEMENTED_MOVES.has('ingrain')).toBe(true);
  });

  it('traduz o status agregado em pt-BR', () => {
    expect(STATUS_TRANSLATIONS['ingrain']).toBeDefined();
    expect(STATUS_TRANSLATIONS['ingrain'].name).toBe('Enraizar');
  });
});

describe('Enraizar — comportamento pelo coordenador público', () => {
  it('aplica o volátil, loga a raiz e consome PP sem causar dano', () => {
    const run = runIngrainTurn({ userOverrides: { hp: 160 } });

    expect(run.user.statusEffects['ingrain']).toMatchObject({ turns: -1 });
    expect(run.logs).toContain('Roserade lançou suas raízes no chão!');
    expect(run.user.moves[0].uses).toBe(19);
    // Sem dano ao oponente (160 - 0) e sem cura no mesmo turno com HP cheio.
    expect(run.opponent.hp).toBe(160);
  });

  it('cura 1/16 do HP máximo ao fim do turno seguinte', () => {
    const run = runIngrainTurn({ userOverrides: { hp: 80 } });

    // 160/16 = 10 de cura no tick do próprio turno do golpe.
    expect(run.user.hp).toBe(90);
  });

  it('falha quando o usuário já está enraizado', () => {
    const run = runIngrainTurn({
      userOverrides: {
        hp: 160,
        statusEffects: { ingrain: { turns: -1 } },
      },
    });

    expect(run.logs.some(message => message.includes('já lançou suas raízes'))).toBe(true);
  });
});

describe('Enraizar — aprisionamento voluntário', () => {
  it('isTrapped devolve true para o usuário enraizado', () => {
    const user = createUser({ statusEffects: { ingrain: { turns: -1 } } });
    const opponent = createOpponent();

    expect(isTrapped(user, opponent)).toBe(true);
  });

  it('não prende um usuário Fantasma', () => {
    const user = createUser({
      types: ['ghost', 'grass'],
      statusEffects: { ingrain: { turns: -1 } },
    });
    const opponent = createOpponent();

    expect(isTrapped(user, opponent)).toBe(false);
  });

  it('voluntário: a troca sai de campo mesmo enraizado (performSwitch canônico)', () => {
    // A troca voluntária direta via performSwitch é o caminho do coordenador; o
    // bloqueio vive na camada de decisão (isTrapped -> UI/IA). Este teste só fixa
    // que performSwitch não é o gate — o gate é isTrapped.
    const user = createUser({ statusEffects: { ingrain: { turns: -1 } } });
    const reserve = createReserve();
    const state = createBattleState([user, reserve], [createOpponent()]);

    const turn = runCoordinatorTurn({
      seed: SEED,
      initialState: state,
      p1Action: createSwitchAction(state.currentPokemon1!, state.team1[1], 1),
      config: CONFIG,
    });

    expect(turn.finalState.currentPokemon1).toBe(turn.finalState.team1[1]);
  });
});

describe('Enraizar — aterramento', () => {
  it('aterra até um Voador/Levitação', () => {
    const flying = createUser({
      types: ['grass', 'flying'],
      statusEffects: { ingrain: { turns: -1 } },
    });
    const levitator = createUser({
      ability: 'levitate',
      statusEffects: { ingrain: { turns: -1 } },
    });

    expect(isGrounded(flying)).toBe(true);
    expect(isGrounded(levitator)).toBe(true);
  });
});

describe('Enraizar — cura bloqueada e Big Root', () => {
  it('Heal Block impede a cura de fim de turno', () => {
    const run = runIngrainTurn({
      userOverrides: {
        hp: 80,
        statusEffects: { 'heal-block': { turns: 3 } },
      },
    });

    expect(run.user.hp).toBe(80);
  });

  it('Big Root amplia a cura em 30% (10 -> 13)', () => {
    const run = runIngrainTurn({
      userOverrides: { hp: 80, heldItem: 'big-root' },
      config: { itemsEnabled: true },
    });

    expect(run.user.hp).toBe(93);
  });
});

describe('Enraizar — troca forçada bloqueada', () => {
  it('Roar não arrasta o usuário enraizado', () => {
    const roar = createMove({
      name: 'roar',
      displayName: 'Rugido',
      type: 'normal',
      power: 0,
      accuracy: 100,
      isStatus: true,
      damageClass: 'status',
      priority: -6,
      uses: 8,
      maxUses: 8,
      pp: 8,
      effect: { status: 'force-switch', chance: 100 },
    });
    const user = createUser({ statusEffects: { ingrain: { turns: -1 } } });
    const opponent = createOpponent({ moves: [roar] });
    const reserve = createReserve();
    const initialState = createBattleState([user, reserve], [opponent]);

    const turn = runCoordinatorTurn({
      seed: SEED,
      initialState,
      p1Action: createMoveAction(initialState.currentPokemon1!, createNeutralMove(), 1),
      p2Action: createMoveAction(initialState.currentPokemon2!, roar, 2),
      config: CONFIG,
    });

    expect(turn.finalState.currentPokemon1).toBe(turn.finalState.team1[0]);
    const logs = turn.steps.flatMap(step => step.logs).map(entry => entry.message);
    expect(logs.some(message => message.includes('preso ao chão pelas raízes'))).toBe(true);
  });
});
