import { describe, expect, it } from 'vitest';
import { MOVE_EFFECTS } from '../../data/moves';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../data/translations';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import { hashBattleReplayState, REPLAY_ENGINE_REVISION, REPLAY_FORMAT_VERSION } from '../../services/replayLogic';
import type { Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon, createStatStages } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// Cabeçada Zen (zen-headbutt): físico Psíquico, 80 de poder, 90% de precisão,
// PP 15, prioridade 0, 20% de fazer o alvo recuar (flinch). O efeito já vinha
// do caminho genérico (MOVE_EFFECTS flinch -> handleFlinch); só a descrição
// estava degenerada (nome repetido). Estes testes provam a mecânica pelo
// coordenador público e que trocar o texto não muda regra/hash.

const SEED = 20261228;
const CONFIG = createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 92.5, itemsEnabled: false });
const STAGES = createStatStages();

export const createZenHeadbutt = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'zen-headbutt',
  displayName: MOVE_TRANSLATIONS['zen-headbutt'],
  description: MOVE_DESCRIPTIONS['zen-headbutt'],
  type: 'psychic',
  power: 80,
  accuracy: 90,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 15,
  maxUses: 15,
  pp: 15,
  effect: MOVE_EFFECTS['zen-headbutt'] ? { ...MOVE_EFFECTS['zen-headbutt'] } : undefined,
  ...overrides,
});

const createTackle = (): Move => createMove({
  name: 'tackle',
  displayName: MOVE_TRANSLATIONS['tackle'] ?? 'Investida',
  description: MOVE_DESCRIPTIONS['tackle'],
  type: 'normal',
  power: 40,
  accuracy: 100,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 35,
  maxUses: 35,
  pp: 35,
});

const createUser = (move: Move, overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  // Habilidade neutra: Força Bruta (sheer-force) suprimiria o flinch secundário.
  id: 555, name: 'Darmanitan', ability: 'synchronize', types: ['psychic'],
  hp: 400, maxHP: 400, attackStat: 200, defenseStat: 100, spAttackStat: 100, spDefenseStat: 100, speedStat: 120,
  moves: [move], statStages: { ...STAGES }, ...overrides,
});

const createTarget = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 143, name: 'Snorlax', ability: 'thick-fat', types: ['normal'],
  hp: 2000, maxHP: 2000, attackStat: 100, defenseStat: 100, spAttackStat: 100, spDefenseStat: 100, speedStat: 60,
  moves: [createTackle()], statStages: { ...STAGES }, ...overrides,
});

interface Run {
  finalState: ReturnType<typeof runCoordinatorTurn>['finalState'];
  logs: string[];
  randomDraws: number;
  damageToTarget: number;
  damageToUser: number;
  flinched: boolean;
}

const runTurn = (move: Move, seed: number = SEED, userOverrides: Partial<Pokemon> = {}, targetOverrides: Partial<Pokemon> = {}): Run => {
  const user = createUser(move, userOverrides);
  const target = createTarget(targetOverrides);
  const state = createBattleState([user], [target]);
  const turn = runCoordinatorTurn({
    seed,
    initialState: state,
    p1Action: createMoveAction(state.currentPokemon1!, move, 1),
    p2Action: createMoveAction(state.currentPokemon2!, target.moves![0]!, 2),
    config: CONFIG,
  });
  const logs = turn.steps.flatMap(s => s.logs).map(e => e.message);
  return {
    finalState: turn.finalState,
    logs,
    randomDraws: turn.randomDraws,
    damageToTarget: target.maxHP - turn.finalState.currentPokemon2!.hp,
    damageToUser: user.maxHP - turn.finalState.currentPokemon1!.hp,
    flinched: logs.some(m => m.includes('recuou e não atacou')),
  };
};

describe('Cabeçada Zen — dados oficiais', () => {
  it('publica tradução, descrição completa (não o nome), efeito flinch 20% e registro implementado', () => {
    expect(MOVE_TRANSLATIONS['zen-headbutt']).toBe('Cabeçada Zen');
    expect(MOVE_DESCRIPTIONS['zen-headbutt']).toBe(
      'O usuário ataca o alvo com a cabeça envolta em poder psíquico. Pode fazer o alvo recuar.',
    );
    expect(MOVE_EFFECTS['zen-headbutt']).toEqual({ status: 'flinch', chance: 20 });
    expect(IMPLEMENTED_MOVES.has('zen-headbutt')).toBe(true);
  });
});

describe('Cabeçada Zen — mecânica pelo caminho público', () => {
  it('causa dano físico Psíquico via BattleCoordinator.runTurn', () => {
    const run = runTurn(createZenHeadbutt());
    expect(run.damageToTarget).toBeGreaterThan(0);
    expect(run.logs.some(m => m.includes('Cabeçada Zen'))).toBe(true);
  });

  it('faz o alvo recuar em parte das seeds (20%) e não em outras; recuado, o alvo não ataca', () => {
    const seeds = Array.from({ length: 40 }, (_, i) => SEED + i);
    const runs = seeds.map(seed => runTurn(createZenHeadbutt(), seed));
    expect(runs.some(r => r.flinched)).toBe(true);
    expect(runs.some(r => !r.flinched)).toBe(true);
    for (const run of runs) {
      if (run.flinched) expect(run.damageToUser).toBe(0);
      else expect(run.damageToUser).toBeGreaterThan(0);
    }
  });

  it('Inner Focus do alvo impede o recuo', () => {
    const seeds = Array.from({ length: 40 }, (_, i) => SEED + i);
    const runs = seeds.map(seed => runTurn(createZenHeadbutt(), seed, {}, createTarget({ ability: 'inner-focus' })));
    expect(runs.every(r => !r.flinched)).toBe(true);
    expect(runs.every(r => r.damageToTarget > 0)).toBe(true);
  });

  it('tradução/descrição em inglês não alteram draws, dano nem hash; revisão de replay intacta', () => {
    const pt = runTurn(createZenHeadbutt());
    const en = runTurn(createZenHeadbutt({ displayName: 'Zen Headbutt', description: 'Zen Headbutt' }));
    expect(en.randomDraws).toBe(pt.randomDraws);
    expect(en.damageToTarget).toBe(pt.damageToTarget);
    expect(hashBattleReplayState(en.finalState)).toBe(hashBattleReplayState(pt.finalState));
    expect(REPLAY_ENGINE_REVISION).toBe('4.6.13');
    expect(REPLAY_FORMAT_VERSION).toBe(1);
  });

  it('replay determinístico: mesmo seed e ações, mesmo hash e cursor', () => {
    const first = runTurn(createZenHeadbutt());
    const second = runTurn(createZenHeadbutt());
    expect(second.damageToTarget).toBe(first.damageToTarget);
    expect(second.randomDraws).toBe(first.randomDraws);
    expect(hashBattleReplayState(second.finalState)).toBe(hashBattleReplayState(first.finalState));
  });
});
