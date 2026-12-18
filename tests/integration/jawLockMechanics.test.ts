import { describe, expect, it } from 'vitest';
import { BITING_MOVES, PARTIAL_TRAPPING_MOVES } from '../../data/moves/categories';
import { MOVE_EFFECTS } from '../../data/moves';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS, STATUS_TRANSLATIONS } from '../../data/translations';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import { isTrapped } from '../../services/battleUtils';
import { performSwitch } from '../../services/engine/switching';
import type { Move, Pokemon, BattleState } from '../../types';
import { createBattleState, createMove, createPokemon, createStatStages } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// Trava de Mandíbula (Jaw Lock): golpe de dano que, ao acertar, prende o usuário e o alvo
// por `cant-escape` até que um dos dois deixe o campo. O efeito é roteado por função
// específica e não passa pelo sorteio genérico de efeitos secundários.

const SEED = 468100;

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

const JAW_LOCK_DESCRIPTION =
  'O usuário morde o oponente com força e o prende, impedindo que os dois fogam ou troquem de Pokémon até que um deles saia de campo.';

export const createJawLockMove = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'jaw-lock',
  displayName: MOVE_TRANSLATIONS['jaw-lock'],
  description: MOVE_DESCRIPTIONS['jaw-lock'],
  type: 'dark',
  power: 80,
  accuracy: 100,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 10,
  maxUses: 10,
  pp: 10,
  effect: MOVE_EFFECTS['jaw-lock'],
  ...overrides,
});

const createJawLockUser = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 635,
  name: 'Hydreigon',
  ability: 'synchronize',
  types: ['dark', 'dragon'],
  hp: 300,
  maxHP: 300,
  attackStat: 160,
  defenseStat: 100,
  spAttackStat: 140,
  spDefenseStat: 100,
  speedStat: 110,
  moves: [],
  statStages: { ...STAGES },
  ...overrides,
});

const createDefender = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 700,
  name: 'Sylveon',
  ability: 'synchronize',
  types: ['fairy'],
  hp: 300,
  maxHP: 300,
  attackStat: 120,
  defenseStat: 100,
  spAttackStat: 100,
  spDefenseStat: 100,
  speedStat: 80,
  moves: [],
  statStages: { ...STAGES },
  ...overrides,
});

const createReserve = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 7001,
  name: 'Reserva',
  ability: 'synchronize',
  types: ['fairy'],
  hp: 300,
  maxHP: 300,
  moves: [],
  statStages: { ...STAGES },
  ...overrides,
});

interface JawLockRun {
  finalState: BattleState;
  attacker: Pokemon;
  defender: Pokemon;
  logs: string[];
  randomDraws: number;
  damageDealt: number;
}

const runJawLock = (options: {
  seed?: number;
  moveOverrides?: Partial<Move>;
  attackerOverrides?: Partial<Pokemon>;
  defenderOverrides?: Partial<Pokemon>;
  config?: Partial<ReturnType<typeof createBattleConfig>>;
} = {}): JawLockRun => {
  const move = createJawLockMove(options.moveOverrides);
  const attacker = createJawLockUser({ ...options.attackerOverrides, moves: [move] });
  const defenderMove = createMove({
    name: 'golpe-neutro',
    displayName: 'Golpe Neutro',
    type: 'normal',
    power: 40,
    accuracy: 100,
    isStatus: false,
    damageClass: 'physical',
    uses: 10,
    maxUses: 10,
  });
  const defender = createDefender({ ...options.defenderOverrides, moves: [defenderMove] });
  const initialState = createBattleState([attacker], [defender]);

  const turn = runCoordinatorTurn({
    seed: options.seed ?? SEED,
    initialState,
    p1Action: createMoveAction(initialState.currentPokemon1!, move, 1),
    config: createBattleConfig({ ...CONFIG, ...options.config }),
  });

  return {
    finalState: turn.finalState,
    attacker: turn.finalState.currentPokemon1!,
    defender: turn.finalState.currentPokemon2!,
    logs: turn.steps.flatMap(step => step.logs).map(entry => entry.message),
    randomDraws: turn.randomDraws,
    damageDealt: defender.maxHP - turn.finalState.currentPokemon2!.hp,
  };
};

describe('Trava de Mandíbula — dados oficiais', () => {
  it('publica efeito explícito, tradução e descrição em pt-BR', () => {
    expect(MOVE_EFFECTS['jaw-lock']).toEqual({ status: 'jaw-lock-trap', chance: 100 });
    expect(MOVE_TRANSLATIONS['jaw-lock']).toBe('Trava de Mandíbula');
    expect(MOVE_DESCRIPTIONS['jaw-lock']).toBe(JAW_LOCK_DESCRIPTION);
    expect(IMPLEMENTED_MOVES.has('jaw-lock')).toBe(true);
  });

  it('mantém o golpe fora do aprisionamento parcial e dentro de mordidas', () => {
    expect(PARTIAL_TRAPPING_MOVES.includes('jaw-lock')).toBe(false);
    expect(BITING_MOVES.includes('jaw-lock')).toBe(true);
  });

  it('traduz o rótulo visual e o status de aprisionamento', () => {
    expect(STATUS_TRANSLATIONS['jaw-lock-trap']).toBeDefined();
    expect(STATUS_TRANSLATIONS['cant-escape']).toBeDefined();
    expect(STATUS_TRANSLATIONS['cant-escape'].name.length).toBeGreaterThan(0);
  });
});

describe('Trava de Mandíbula — comportamento pelo coordenador público', () => {
  it('aplica dano e prende atacante e alvo', () => {
    const run = runJawLock();

    expect(run.damageDealt).toBeGreaterThan(0);
    expect(run.attacker.statusEffects['cant-escape']).toMatchObject({
      turns: -1,
      isVolatile: true,
      sourceMoveName: 'jaw-lock',
      sourceId: run.defender.instanceId,
    });
    expect(run.defender.statusEffects['cant-escape']).toMatchObject({
      turns: -1,
      isVolatile: true,
      sourceMoveName: 'jaw-lock',
      sourceId: run.attacker.instanceId,
    });
    expect(run.logs).toContain('Hydreigon e Sylveon ficaram presos pela mordida!');
    expect(isTrapped(run.attacker, run.defender, run.finalState)).toBe(true);
    expect(isTrapped(run.defender, run.attacker, run.finalState)).toBe(true);
  });

  it('após a troca, nenhum dos dois fica com cant-escape de jaw-lock', () => {
    const move = createJawLockMove();
    const attacker = createJawLockUser({ moves: [move] });
    const defender = createDefender({ moves: [createMove({ name: 'golpe-neutro', power: 40, uses: 10, maxUses: 10 })] });
    const reserve = createReserve();
    const state = createBattleState([attacker], [defender, reserve]);

    const afterJaw = runCoordinatorTurn({
      seed: SEED,
      initialState: state,
      p1Action: createMoveAction(state.currentPokemon1!, move, 1),
      config: CONFIG,
    });

    const { newState } = performSwitch(
      afterJaw.finalState,
      afterJaw.finalState.team2[1],
      2,
      false,
      false,
    );

    expect(newState.currentPokemon2).toBe(newState.team2[1]);
    expect(newState.team2[0].statusEffects['cant-escape']).toBeUndefined();
    expect(newState.currentPokemon1?.statusEffects['cant-escape']).toBeUndefined();
  });
});

describe('Trava de Mandíbula — exceções oficiais', () => {
  it('não aplica quando o golpe erra', () => {
    const run = runJawLock({ config: { forceAccuracyOutcome: 'miss' } });

    expect(run.damageDealt).toBe(0);
    expect(run.attacker.statusEffects['cant-escape']).toBeUndefined();
    expect(run.defender.statusEffects['cant-escape']).toBeUndefined();
  });

  it('não aplica quando o alvo está protegido', () => {
    const run = runJawLock({
      defenderOverrides: { statusEffects: { protect: { turns: 1 } } },
    });

    expect(run.damageDealt).toBe(0);
    expect(run.attacker.statusEffects['cant-escape']).toBeUndefined();
    expect(run.defender.statusEffects['cant-escape']).toBeUndefined();
  });

  it('não aplica quando o Substituto absorve o golpe', () => {
    const run = runJawLock({
      defenderOverrides: { statusEffects: { substitute: { turns: 5, hp: 10 } } },
    });

    expect(run.attacker.statusEffects['cant-escape']).toBeUndefined();
    expect(run.defender.statusEffects['cant-escape']).toBeUndefined();
  });

  it.each([
    { label: 'atacante Fantasma', attackerOverrides: { types: ['ghost', 'dark'] } },
    { label: 'alvo Fantasma', defenderOverrides: { types: ['ghost'] } },
  ])('não aplica quando $label', ({ attackerOverrides, defenderOverrides }) => {
    const run = runJawLock({ attackerOverrides, defenderOverrides });

    expect(run.attacker.statusEffects['cant-escape']).toBeUndefined();
    expect(run.defender.statusEffects['cant-escape']).toBeUndefined();
  });

  it.each([
    { label: 'atacante já preso', trappedSide: 'attacker' as const, attackerOverrides: { statusEffects: { 'cant-escape': { turns: -1, sourceMoveName: 'mean-look' } } } },
    { label: 'alvo já preso', trappedSide: 'defender' as const, defenderOverrides: { statusEffects: { 'cant-escape': { turns: -1, sourceMoveName: 'mean-look' } } } },
  ])('não sobrescreve um cant-escape existente quando $label', ({ trappedSide, attackerOverrides, defenderOverrides }) => {
    const run = runJawLock({ attackerOverrides, defenderOverrides });
    const existing = { turns: -1, sourceMoveName: 'mean-look' };

    if (trappedSide === 'attacker') {
      expect(run.attacker.statusEffects['cant-escape']).toEqual(existing);
      expect(run.defender.statusEffects['cant-escape']).toBeUndefined();
    } else {
      expect(run.defender.statusEffects['cant-escape']).toEqual(existing);
      expect(run.attacker.statusEffects['cant-escape']).toBeUndefined();
    }
  });
});

describe('Trava de Mandíbula — interações', () => {
  it('Sheer Force mantém o efeito e não aumenta o poder', () => {
    const withoutSheerForce = runJawLock({ attackerOverrides: { ability: 'synchronize' } });
    const withSheerForce = runJawLock({ attackerOverrides: { ability: 'sheer-force' } });

    expect(withSheerForce.damageDealt).toBe(withoutSheerForce.damageDealt);
    expect(withSheerForce.attacker.statusEffects['cant-escape']).toBeDefined();
    expect(withSheerForce.defender.statusEffects['cant-escape']).toBeDefined();
  });

  it('Shield Dust não remove o aprisionamento específico', () => {
    const run = runJawLock({ defenderOverrides: { ability: 'shield-dust' } });

    expect(run.attacker.statusEffects['cant-escape']).toBeDefined();
    expect(run.defender.statusEffects['cant-escape']).toBeDefined();
  });

  it('Overcoat não remove o aprisionamento específico', () => {
    const run = runJawLock({ defenderOverrides: { ability: 'overcoat' } });

    expect(run.attacker.statusEffects['cant-escape']).toBeDefined();
    expect(run.defender.statusEffects['cant-escape']).toBeDefined();
  });

  it('Run Away deixa de bloquear a troca para os dois lados', () => {
    const attackerRunAway = runJawLock({ attackerOverrides: { ability: 'run-away' } });
    expect(isTrapped(attackerRunAway.attacker, attackerRunAway.defender, attackerRunAway.finalState)).toBe(false);
    expect(isTrapped(attackerRunAway.defender, attackerRunAway.attacker, attackerRunAway.finalState)).toBe(true);

    const defenderRunAway = runJawLock({ defenderOverrides: { ability: 'run-away' } });
    expect(isTrapped(defenderRunAway.defender, defenderRunAway.attacker, defenderRunAway.finalState)).toBe(false);
    expect(isTrapped(defenderRunAway.attacker, defenderRunAway.defender, defenderRunAway.finalState)).toBe(true);
  });

  it('consome zero draws de PRNG comparado a um efeito visual sem sorteio', () => {
    const jawLock = runJawLock();
    const control = runJawLock({
      moveOverrides: {
        name: 'night-slash',
        displayName: 'Talhada Noturna',
        effect: { status: 'high-crit', chance: 100 },
      },
    });

    expect(control.attacker.statusEffects['cant-escape']).toBeUndefined();
    expect(jawLock.randomDraws).toBe(control.randomDraws);
  });
});