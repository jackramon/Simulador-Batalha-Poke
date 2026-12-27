import { describe, expect, it } from 'vitest';
import { HIGH_CRIT_MOVES, MOVE_EFFECTS } from '../../data/moves';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../data/translations';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import { getCritStage } from '../../services/engine/handlers/abilities/critical';
import { hashBattleReplayState, REPLAY_ENGINE_REVISION, REPLAY_FORMAT_VERSION } from '../../services/replayLogic';
import type { BattleLogEvent, Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// Spacial Rend — golpe Dragão especial de alta chance de acerto crítico.
// A regra de crítico continua vinda exclusivamente de HIGH_CRIT_MOVES (categories.ts):
// o efeito em MOVE_EFFECTS é apenas rótulo visual e o secundário é ignorado pelo router,
// então nenhum draw novo pode aparecer por causa da tradução ou do rótulo.

const SEED = 484001;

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

const createSpacialRend = (overrides: Partial<Move> = {}) => createMove({
  name: 'spacial-rend',
  displayName: MOVE_TRANSLATIONS['spacial-rend'],
  description: MOVE_DESCRIPTIONS['spacial-rend'],
  type: 'dragon',
  power: 100,
  accuracy: 95,
  isStatus: false,
  damageClass: 'special',
  priority: 0,
  uses: 10,
  maxUses: 10,
  pp: 5,
  effect: MOVE_EFFECTS['spacial-rend'],
  ...overrides,
});

// Controle do mesmo cenário: mesmo tipo/poder/precisão, nome distinto, sem efeito.
const createControlMove = (overrides: Partial<Move> = {}) => createMove({
  name: 'golpe-de-controle-draconico',
  displayName: 'Golpe de Controle',
  type: 'dragon',
  power: 100,
  accuracy: 95,
  isStatus: false,
  damageClass: 'special',
  priority: 0,
  uses: 10,
  maxUses: 10,
  pp: 5,
  ...overrides,
});

const createAttacker = (overrides: Partial<Pokemon> = {}) => createPokemon({
  id: 484,
  name: 'Palkia',
  ability: 'pressure',
  types: ['dragon', 'water'],
  hp: 300,
  maxHP: 300,
  attackStat: 100,
  defenseStat: 100,
  spAttackStat: 150,
  spDefenseStat: 120,
  speedStat: 100,
  moves: [],
  statStages: { ...STAGES },
  ...overrides,
});

const createTarget = (overrides: Partial<Pokemon> = {}) => createPokemon({
  id: 94,
  name: 'Gengar',
  ability: 'cursed-body',
  types: ['ghost', 'poison'],
  hp: 250,
  maxHP: 250,
  attackStat: 65,
  defenseStat: 60,
  spAttackStat: 100,
  spDefenseStat: 65,
  speedStat: 110,
  moves: [],
  statStages: { ...STAGES },
  ...overrides,
});

interface SpacialRendRun {
  damageToTarget: number;
  finalTargetHp: number;
  finalAttackerHp: number;
  randomDraws: number;
  hasCritical: boolean;
  logs: string[];
  events: BattleLogEvent[];
}

const runMove = (move: Move, seed: number = SEED): SpacialRendRun => {
  const attacker = createAttacker({ moves: [move] });
  const target = createTarget();
  const state = createBattleState([attacker], [target]);
  const initialTargetHp = target.hp;

  const turn = runCoordinatorTurn({
    seed,
    initialState: state,
    p1Action: createMoveAction(state.currentPokemon1!, move, 1),
    config: CONFIG,
  });

  const finalAttacker = turn.finalState.currentPokemon1!;
  const finalTarget = turn.finalState.currentPokemon2!;
  const allLogs = turn.steps.flatMap(step => step.logs);

  return {
    damageToTarget: initialTargetHp - finalTarget.hp,
    finalTargetHp: finalTarget.hp,
    finalAttackerHp: finalAttacker.hp,
    randomDraws: turn.randomDraws,
    hasCritical: allLogs.some(entry => entry.event?.kind === 'critical-hit'),
    logs: allLogs.map(entry => entry.message),
    events: allLogs
      .map(entry => entry.event)
      .filter((event): event is BattleLogEvent => Boolean(event)),
  };
};

// Golpe high-crit já existente no dicionário, montado com o mesmo perfil de dano
// (tipo/poder/precisão): é o controle canônico do caminho de alta chance de crítico.
const createCanonicalHighCrit = () => createMove({
  name: 'aqua-cutter',
  displayName: 'Corte Aquático',
  description: 'Corte de alta chance de crítico já implementado.',
  type: 'dragon',
  power: 100,
  accuracy: 95,
  isStatus: false,
  damageClass: 'special',
  priority: 0,
  uses: 10,
  maxUses: 10,
  pp: 5,
  effect: MOVE_EFFECTS['aqua-cutter'],
});

const runSpacialRend = (
  seed: number = SEED,
  moveOverrides: Partial<Move> = {},
): SpacialRendRun => runMove(createSpacialRend(moveOverrides), seed);

describe('Spacial Rend', () => {
  it('publica os dados oficiais em português e na categoria de alta chance de crítico', () => {
    expect(HIGH_CRIT_MOVES).toContain('spacial-rend');
    expect(MOVE_TRANSLATIONS['spacial-rend']).toBe('Laceração Espacial');
    expect(MOVE_DESCRIPTIONS['spacial-rend']).toBe(
      'O usuário rasga o oponente junto do espaço ao redor dele. Tem alta chance de acerto crítico.',
    );
    expect(MOVE_EFFECTS['spacial-rend']).toEqual({ status: 'high-crit', chance: 100 });
    expect(IMPLEMENTED_MOVES.has('spacial-rend')).toBe(true);
  });

  it('eleva o estágio de crítico do golpe sem garantia de acerto crítico', () => {
    const attacker = createAttacker();
    const spacialRend = createSpacialRend();

    expect(getCritStage(attacker, spacialRend, false)).toBe(1);
    expect(getCritStage(attacker, createControlMove(), false)).toBe(0);

    const seeds = Array.from({ length: 48 }, (_, index) => 484000 + index);
    const outcomes = seeds.map(seed => runSpacialRend(seed).hasCritical);

    expect(outcomes.some(outcome => outcome)).toBe(true);
    expect(outcomes.some(outcome => !outcome)).toBe(true);
  });

  it('BattleCoordinator.runTurn executa o golpe e aplica dano normalmente', () => {
    const run = runSpacialRend();

    expect(run.damageToTarget).toBeGreaterThan(0);
    expect(run.finalTargetHp).toBeLessThan(250);
    expect(run.finalAttackerHp).toBe(300);
    expect(run.logs.some(message => message.includes('Laceração Espacial'))).toBe(true);
  });

  it('segue o caminho canônico dos high-crit, sem draw novo por tradução ou rótulo', () => {
    const withMove = runSpacialRend(SEED);

    // O estágio de crítico vem de HIGH_CRIT_MOVES, não do rótulo visual.
    expect(getCritStage(createAttacker(), createSpacialRend({ effect: undefined }), false)).toBe(1);

    // Tradução e descrição não alteram draws nem dano.
    const untranslated = runSpacialRend(SEED, {
      displayName: 'Spacial Rend',
      description: 'The user tears the target along with the space around it.',
    });
    expect(untranslated.randomDraws).toBe(withMove.randomDraws);
    expect(untranslated.damageToTarget).toBe(withMove.damageToTarget);

    // Mesmo caminho de PRNG dos high-crit já implementados: mesmo cursor e mesmo dano.
    const canonical = runMove(createCanonicalHighCrit(), SEED);
    expect(canonical.randomDraws).toBe(withMove.randomDraws);
    expect(canonical.damageToTarget).toBe(withMove.damageToTarget);
  });

  it('mantém replay determinístico e hash imune à tradução e à descrição', () => {
    const first = runSpacialRend(SEED);
    const second = runSpacialRend(SEED);
    expect(second.finalTargetHp).toBe(first.finalTargetHp);
    expect(second.randomDraws).toBe(first.randomDraws);

    const hashWithPortugueseLabels = (() => {
      const move = createSpacialRend();
      const attacker = createAttacker({ moves: [move] });
      const state = createBattleState([attacker], [createTarget()]);
      const turn = runCoordinatorTurn({
        seed: SEED,
        initialState: state,
        p1Action: createMoveAction(state.currentPokemon1!, move, 1),
        config: CONFIG,
      });
      return hashBattleReplayState(turn.finalState);
    })();

    const hashWithEnglishLabels = (() => {
      const move = createSpacialRend({
        displayName: 'Spacial Rend',
        description: 'The user tears the target along with the space around it.',
      });
      const attacker = createAttacker({ moves: [move] });
      const state = createBattleState([attacker], [createTarget()]);
      const turn = runCoordinatorTurn({
        seed: SEED,
        initialState: state,
        p1Action: createMoveAction(state.currentPokemon1!, move, 1),
        config: CONFIG,
      });
      return hashBattleReplayState(turn.finalState);
    })();

    expect(hashWithEnglishLabels).toBe(hashWithPortugueseLabels);
    expect(REPLAY_FORMAT_VERSION).toBe(1);
    expect(REPLAY_ENGINE_REVISION).toBe('4.6.12');
  });
});