import { describe, expect, it } from 'vitest';
import { DAMAGE_RECOIL_MOVES, MOVE_EFFECTS } from '../../data/moves';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../data/translations';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import * as Reckless from '../../services/engine/handlers/abilities/reckless';
import * as SheerForce from '../../services/engine/handlers/abilities/sheer_force';
import type { BattleLogEvent, Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// Light of Ruin — recuo baseado no dano causado pelo caminho público do coordinator.
// Os dados de tradução/categoria são a fonte da regra; o motor continua tratando
// genericamente recoilType 'damage', sem segundo caminho especial para este golpe.

const SEED = 464110;

const CONFIG = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
  itemsEnabled: false,
  moveLimitEnabled: false,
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

const createLightOfRuin = (overrides: Partial<Move> = {}) => createMove({
  name: 'light-of-ruin',
  displayName: MOVE_TRANSLATIONS['light-of-ruin'],
  type: 'fairy',
  power: 140,
  accuracy: 100,
  isStatus: false,
  damageClass: 'special',
  priority: 0,
  description: MOVE_DESCRIPTIONS['light-of-ruin'],
  uses: 5,
  maxUses: 5,
  pp: 5,
  recoilType: 'damage',
  recoilValue: DAMAGE_RECOIL_MOVES['light-of-ruin'],
  effect: MOVE_EFFECTS['light-of-ruin'],
  ...overrides,
});

const simpleMove = () => createMove({
  name: 'golpe-de-controle',
  displayName: 'Golpe de Controle',
  type: 'normal',
  power: 40,
  accuracy: 100,
  uses: 10,
  maxUses: 10,
});

const createAttacker = (overrides: Partial<Pokemon> = {}) => createPokemon({
  id: 669,
  name: 'Floette Eterna',
  ability: 'synchronize',
  types: ['fairy'],
  hp: 400,
  maxHP: 400,
  attackStat: 80,
  defenseStat: 80,
  spAttackStat: 150,
  spDefenseStat: 80,
  speedStat: 120,
  moves: [],
  statStages: { ...STAGES },
  ...overrides,
});

const createTarget = (overrides: Partial<Pokemon> = {}) => createPokemon({
  id: 670,
  name: 'Alvo',
  ability: 'synchronize',
  types: ['grass'],
  hp: 500,
  maxHP: 500,
  attackStat: 80,
  defenseStat: 80,
  spAttackStat: 100,
  spDefenseStat: 80,
  speedStat: 60,
  moves: [simpleMove()],
  statStages: { ...STAGES },
  ...overrides,
});

interface LightOfRuinRun {
  damageToTarget: number;
  recoilOnAttacker: number;
  finalTargetHp: number;
  finalAttackerHp: number;
  randomDraws: number;
  logs: string[];
  events: BattleLogEvent[];
}

const runLightOfRuin = (
  attackerOverrides: Partial<Pokemon> = {},
  targetOverrides: Partial<Pokemon> = {},
  moveOverrides: Partial<Move> = {},
  p2MoveOverrides?: Partial<Move>,
): LightOfRuinRun => {
  const move = createLightOfRuin(moveOverrides);
  const attacker = createAttacker({ ...attackerOverrides, moves: [move] });
  const target = createTarget(targetOverrides);
  const state = createBattleState([attacker], [target]);
  const initialTargetHp = target.hp;
  const initialAttackerHp = attacker.hp;

  const turn = runCoordinatorTurn({
    seed: SEED,
    initialState: state,
    p1Action: createMoveAction(state.currentPokemon1!, move, 1),
    p2Action: p2MoveOverrides
      ? {
          type: 'move',
          data: createMove(p2MoveOverrides),
          user: state.currentPokemon2!,
          playerNum: 2,
          priority: p2MoveOverrides.priority ?? 0,
          tieBreaker: 0.75,
        }
      : undefined,
    config: CONFIG,
  });

  const finalAttacker = turn.finalState.currentPokemon1!;
  const finalTarget = turn.finalState.currentPokemon2!;
  const damageToTarget = initialTargetHp - finalTarget.hp;
  const recoilOnAttacker = initialAttackerHp - finalAttacker.hp;
  const allLogs = turn.steps.flatMap(step => step.logs);

  return {
    damageToTarget,
    recoilOnAttacker,
    finalTargetHp: finalTarget.hp,
    finalAttackerHp: finalAttacker.hp,
    randomDraws: turn.randomDraws,
    logs: allLogs.map(entry => entry.message),
    events: allLogs
      .map(entry => entry.event)
      .filter((event): event is BattleLogEvent => Boolean(event)),
  };
};

describe('Light of Ruin', () => {
  it('publica os dados oficiais em português e na categoria de recuo', () => {
    expect(MOVE_TRANSLATIONS['light-of-ruin']).toBe('Luz da Ruína');
    expect(MOVE_DESCRIPTIONS['light-of-ruin']).toBe(
      'O usuário libera uma luz arrasadora, mas sofre dano igual à metade do dano causado no alvo.',
    );
    expect(DAMAGE_RECOIL_MOVES['light-of-ruin']).toBe(0.5);
    expect(MOVE_EFFECTS['light-of-ruin']).toEqual({ status: 'recoil', chance: 100 });
    expect(IMPLEMENTED_MOVES.has('light-of-ruin')).toBe(true);
  });

  it('aplica dano no alvo e recuo igual à metade do dano aplicado', () => {
    const run = runLightOfRuin();

    expect(run.damageToTarget).toBeGreaterThan(0);
    expect(run.finalTargetHp).toBeLessThan(500);

    const expectedRecoil = Math.floor(run.damageToTarget * 0.5);
    expect(run.finalAttackerHp).toBe(400 - expectedRecoil);
    expect(run.recoilOnAttacker).toBe(expectedRecoil);

    const recoilEvent = run.events.find(event => event.kind === 'recoil');
    expect(recoilEvent).toMatchObject({
      kind: 'recoil',
      source: 'damage',
      amount: expectedRecoil,
    });
    expect(run.logs).toContain(`Floette Eterna sofreu recuo! (-${expectedRecoil})`);
  });

  it('Magic Guard evita o recuo sem bloquear o dano do golpe', () => {
    const control = runLightOfRuin({ ability: 'synchronize' });
    const run = runLightOfRuin({ ability: 'magic-guard' });

    expect(control.recoilOnAttacker).toBeGreaterThan(0);
    expect(run.damageToTarget).toBe(control.damageToTarget);
    expect(run.finalAttackerHp).toBe(400);
    expect(run.recoilOnAttacker).toBe(0);
    expect(run.finalAttackerHp).toBeGreaterThan(control.finalAttackerHp);
    expect(run.logs.some(message => message.includes('sofreu recuo!'))).toBe(false);
  });

  it('Rock Head evita o recuo baseado no dano causado', () => {
    const control = runLightOfRuin({ ability: 'synchronize' });
    const run = runLightOfRuin({ ability: 'rock-head' });

    expect(control.recoilOnAttacker).toBeGreaterThan(0);
    expect(run.damageToTarget).toBe(control.damageToTarget);
    expect(run.finalAttackerHp).toBe(400);
    expect(run.recoilOnAttacker).toBe(0);
    expect(run.finalAttackerHp).toBeGreaterThan(control.finalAttackerHp);
    expect(run.logs.some(message => message.includes('sofreu recuo!'))).toBe(false);
  });

  it('Reckless aumenta o poder do golpe em 20%', () => {
    const attacker = createAttacker({ ability: 'reckless', moves: [createLightOfRuin()] });
    const move = createLightOfRuin();
    expect(Reckless.getPowerMultiplier(attacker, move)).toBe(1.2);

    const normal = runLightOfRuin({ ability: 'synchronize' });
    const reckless = runLightOfRuin({ ability: 'reckless' });

    expect(reckless.damageToTarget).toBeGreaterThan(normal.damageToTarget);
  });

  it('Sheer Force não se aplica porque Light of Ruin não tem efeito secundário', () => {
    const move = createLightOfRuin();
    expect(SheerForce.isMoveBoosted(move)).toBe(false);
    expect(SheerForce.getPowerMultiplier(createAttacker({ ability: 'sheer-force' }), move)).toBe(1);

    const normal = runLightOfRuin({ ability: 'synchronize' });
    const sheer = runLightOfRuin({ ability: 'sheer-force' });

    expect(normal.recoilOnAttacker).toBeGreaterThan(0);
    expect(sheer.damageToTarget).toBe(normal.damageToTarget);
    expect(sheer.recoilOnAttacker).toBe(normal.recoilOnAttacker);
  });

  it('alvo protegido não recebe dano e não gera recuo', () => {
    const run = runLightOfRuin(
      {},
      {
        moves: [createMove({
          name: 'protect',
          displayName: 'Proteção',
          type: 'normal',
          power: 0,
          accuracy: 100,
          priority: 4,
          isStatus: true,
          damageClass: 'status',
          uses: 10,
          maxUses: 10,
        })],
      },
      {},
      {
        name: 'protect',
        displayName: 'Proteção',
        type: 'normal',
        power: 0,
        accuracy: 100,
        priority: 4,
        isStatus: true,
        damageClass: 'status',
        uses: 10,
        maxUses: 10,
      },
    );

    expect(run.damageToTarget).toBe(0);
    expect(run.finalTargetHp).toBe(500);
    expect(run.finalAttackerHp).toBe(400);
    expect(run.logs).toContain('Alvo protegeu-se!');
    expect(run.logs.some(message => message.includes('sofreu recuo!'))).toBe(false);
  });

  it('mantém os desmaios coerentes quando alvo e usuário caem juntos', () => {
    const move = createLightOfRuin();
    const attacker = createAttacker({ hp: 4, maxHP: 400, moves: [move] });
    const target = createTarget({ hp: 10, maxHP: 10 });
    const state = createBattleState([attacker], [target]);

    const turn = runCoordinatorTurn({
      seed: 464101,
      initialState: state,
      p1Action: createMoveAction(state.currentPokemon1!, move, 1),
      config: CONFIG,
    });

    const finalAttacker = turn.finalState.currentPokemon1!;
    const finalTarget = turn.finalState.currentPokemon2!;
    expect(finalTarget.hp).toBe(0);
    expect(finalAttacker.hp).toBe(0);
    expect(finalTarget.isFainted).toBe(true);
    expect(finalAttacker.isFainted).toBe(true);

    const faintEvents = turn.steps
      .flatMap(step => step.logs)
      .filter(log => log.event?.kind === 'faint');
    expect(faintEvents).toHaveLength(2);
    expect(turn.finalState.winner).toBe('draw');
  });

  it('não consome draw extra além do efeito declarado do golpe', () => {
    const withRecoil = runLightOfRuin();
    const samePathWithoutRecoilFields = runLightOfRuin(
      {},
      {},
      { recoilType: undefined, recoilValue: undefined },
    );

    expect(withRecoil.randomDraws).toBe(samePathWithoutRecoilFields.randomDraws);
  });
});