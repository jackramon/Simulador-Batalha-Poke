import { describe, expect, it } from 'vitest';
import { MOVE_EFFECTS } from '../../data/moves';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../data/translations';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import { hashBattleReplayState } from '../../services/replayLogic';
import { isSnatchable } from '../../services/engine/handlers/moves/snatch';
import type { Action, Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// Shelter — golpe de status de Aço que aumenta a Defesa do usuário em 2 estágios.
// Nenhum handler especial: o caminho genérico de status (statusMoveRouter ->
// applyMoveStatChange) já resolve o efeito; a magnitude 2 vem da lista de
// magnitudeTwoMoves em statChanges.ts e não existe segundo sistema de estágios.

const SEED = 101100;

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

export const createShelter = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'shelter',
  displayName: MOVE_TRANSLATIONS['shelter'],
  description: MOVE_DESCRIPTIONS['shelter'],
  type: 'steel',
  power: 0,
  accuracy: 100,
  isStatus: true,
  damageClass: 'status',
  priority: 0,
  uses: 10,
  maxUses: 10,
  pp: 10,
  effect: MOVE_EFFECTS['shelter'],
  ...overrides,
});

// Golpe neutro de controle: mesmo peso de execução, sem efeito algum.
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

// Defesa de Ferro: magnitude 2 já implementada, usada como controle canônico.
const createIronDefense = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'iron-defense',
  displayName: MOVE_TRANSLATIONS['iron-defense'],
  type: 'steel',
  power: 0,
  accuracy: 100,
  isStatus: true,
  damageClass: 'status',
  priority: 0,
  uses: 10,
  maxUses: 10,
  effect: MOVE_EFFECTS['iron-defense'],
  ...overrides,
});

const createPhysicalAttack = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'golpe-fisico-de-controle',
  displayName: 'Golpe Físico de Controle',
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

const createShelterUser = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 705,
  name: 'Goodra de Hisui',
  ability: 'gooey',
  types: ['normal'],
  hp: 400,
  maxHP: 400,
  attackStat: 80,
  defenseStat: 100,
  spAttackStat: 100,
  spDefenseStat: 100,
  speedStat: 60,
  moves: [],
  statStages: { ...STAGES },
  ...overrides,
});

const createPhysicalAttacker = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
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

interface ShelterRun {
  finalState: ReturnType<typeof runCoordinatorTurn>['finalState'];
  logs: string[];
  randomDraws: number;
}

const runShelter = (
  seed: number = SEED,
  moveOverrides: Partial<Move> = {},
  userOverrides: Partial<Pokemon> = {},
): ShelterRun => {
  const move = createShelter(moveOverrides);
  const user = createShelterUser({ ...userOverrides, moves: [move] });
  const target = createShelterUser({ id: 706, name: 'Alvo', moves: [] });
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

// Cenário de dois turnos: turno 1 o defensor usa o golpe informado; turno 2 o
// atacante aplica o golpe físico. A PRNG é re-semeada com a mesma seed em cada
// turno (helper do coordinator), então a comparação de dano é determinística.
const runDamageAfterTurn1Move = (turn1Move: Move): number => {
  const attacker = createPhysicalAttacker({ moves: [createPhysicalAttack()] });
  const supporter = createShelterUser({ moves: [turn1Move] });
  let state = createBattleState([supporter], [attacker]);

  const first = runCoordinatorTurn({
    seed: SEED,
    initialState: state,
    p1Action: createMoveAction(state.currentPokemon1!, turn1Move, 1),
    config: CONFIG,
  });

  const attackerMove = createPhysicalAttack();
  const second = runCoordinatorTurn({
    seed: SEED,
    initialState: first.finalState,
    p2Action: createMoveAction(first.finalState.currentPokemon2!, attackerMove, 2),
    config: CONFIG,
  });

  return supporter.maxHP - second.finalState.currentPokemon1!.hp;
};

describe('Shelter', () => {
  it('publica os dados oficiais em português, no efeito defense-up e no registro', () => {
    expect(MOVE_TRANSLATIONS['shelter']).toBe('Abrigo');
    expect(MOVE_DESCRIPTIONS['shelter']).toBe(
      'O usuário torna sua pele tão dura quanto um escudo de ferro, aumentando drasticamente a Defesa.',
    );
    expect(MOVE_EFFECTS['shelter']).toEqual({ status: 'defense-up', chance: 100 });
    expect(IMPLEMENTED_MOVES.has('shelter')).toBe(true);
    expect(isSnatchable(createShelter())).toBe(true);
  });

  it('BattleCoordinator.runTurn eleva a Defesa em exatamente 2 estágios', () => {
    const run = runShelter();

    expect(run.finalState.currentPokemon1!.statStages.defense).toBe(2);
    expect(run.logs).toContain('Defesa de Goodra de Hisui aumentou muito!');
  });

  it('Defesa já em +5 não passa de +6', () => {
    const run = runShelter(SEED, {}, { statStages: { ...STAGES, defense: 5 } });

    expect(run.finalState.currentPokemon1!.statStages.defense).toBe(6);
  });

  it('dano físico subsequente no alvo é reduzido pela Defesa elevada', () => {
    const withShelter = runDamageAfterTurn1Move(createShelter());
    const withoutBoost = runDamageAfterTurn1Move(createNeutralMove());

    expect(withShelter).toBeGreaterThan(0);
    expect(withShelter).toBeLessThan(withoutBoost);

    // Paridade de magnitude: mesmo dano de Defesa de Ferro, magnitude 2 já existente.
    const withIronDefense = runDamageAfterTurn1Move(createIronDefense());
    expect(withShelter).toBe(withIronDefense);
  });

  it('Do Contra transforma o aumento em redução pelo caminho já existente', () => {
    const run = runShelter(SEED, {}, { ability: 'contrary' });

    expect(run.finalState.currentPokemon1!.statStages.defense).toBe(-2);
    expect(run.logs).toContain('Defesa de Goodra de Hisui diminuiu muito!');
  });

  it('Snatch rouba Shelter e quem roubou recebe o +2 de Defesa', () => {
    const shelter = createShelter();
    const snatch = createMove({
      name: 'snatch',
      displayName: 'Snatch',
      type: 'dark',
      power: 0,
      accuracy: 100,
      isStatus: true,
      damageClass: 'status',
      priority: 4,
      uses: 10,
      maxUses: 10,
    });
    const victim = createShelterUser({ name: 'Vítima', moves: [shelter], speedStat: 100 });
    const thief = createShelterUser({ id: 706, name: 'Ladrão', moves: [snatch], speedStat: 50 });
    const state = createBattleState([victim], [thief]);

    // Snatch tem prioridade +4: a ação precisa carregar a priority explicitamente,
    // como no caminho real (handlePlayerAction/buildReplayAction).
    const turn = runCoordinatorTurn({
      seed: SEED,
      initialState: state,
      p1Action: createMoveAction(state.currentPokemon1!, shelter, 1),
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
    expect(finalState.currentPokemon2!.statStages.defense).toBe(2);
    expect(finalState.currentPokemon1!.statStages.defense).toBe(0);

    const logs = turn.steps.flatMap(step => step.logs).map(entry => entry.message);
    expect(logs).toContain('Ladrão roubou o golpe de Vítima!');
    // O motor aplica o efeito ao ladrão pelo executeMove recursivo do Snatch; os logs do
    // golpe roubado não são propagados pelo caminho genérico existente, então a prova do
    // +2 é o próprio estágio no estado final.
  });

  it('mantém replay determinístico: mesmo seed e mesmas ações, mesmo hash e cursor', () => {
    const withOpponent = () => {
      const move = createShelter();
      const user = createShelterUser({ moves: [move] });
      const attacker = createPhysicalAttacker({ moves: [createNeutralMove()] });
      const state = createBattleState([user], [attacker]);
      const turn = runCoordinatorTurn({
        seed: SEED,
        initialState: state,
        p1Action: createMoveAction(state.currentPokemon1!, move, 1),
        p2Action: createMoveAction(state.currentPokemon2!, createNeutralMove(), 2),
        config: CONFIG,
      });
      return {
        defenseStage: turn.finalState.currentPokemon1!.statStages.defense,
        attackerHp: turn.finalState.currentPokemon2!.hp,
        hash: hashBattleReplayState(turn.finalState),
        randomDraws: turn.randomDraws,
      };
    };

    const first = withOpponent();
    const second = withOpponent();

    expect(first.defenseStage).toBe(2);
    expect(second.defenseStage).toBe(2);
    expect(second.hash).toBe(first.hash);
    expect(second.randomDraws).toBe(first.randomDraws);
    expect(second.attackerHp).toBe(first.attackerHp);
  });
});