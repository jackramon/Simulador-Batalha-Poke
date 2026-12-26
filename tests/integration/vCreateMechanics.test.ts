import { describe, expect, it } from 'vitest';
import { MOVE_EFFECTS } from '../../data/moves';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../data/translations';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import { hashBattleReplayState } from '../../services/replayLogic';
import { isContactMove } from '../../services/battleUtils';
import { isMoveBoosted } from '../../services/engine/handlers/abilities/sheer_force';
import type { Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon, createStatStages } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// V-create — golpe físico de Fogo (poder 180, precisão 95, PP 5) que, ao
// acertar o alvo, reduz Defesa, Defesa Especial e Velocidade do USUÁRIO
// em 1 estágio cada. A queda no usuário é regra principal do golpe, não
// efeito secundário: atravessa Sheer Force, Shield Dust e Overcoat do
// defensor e acontece mesmo quando o golpe acerta só o Substituto
// (ainda que o Substituto absorva o dano, o usuário se lança e cai).

const SEED = 461001;

const CONFIG = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
  itemsEnabled: false,
});

const STAGES = createStatStages();

export const createVCreate = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'v-create',
  displayName: MOVE_TRANSLATIONS['v-create'],
  description: MOVE_DESCRIPTIONS['v-create'],
  type: 'fire',
  power: 180,
  accuracy: 95,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 5,
  maxUses: 5,
  pp: 5,
  effect: MOVE_EFFECTS['v-create'] ? { ...MOVE_EFFECTS['v-create'] } : undefined,
  ...overrides,
});

// Golpe neutro de controle: MESMO perfil do V-create (Fogo físico 180/95),
// sem efeito algum. Sem `effect`, o sorteio genérico de chance consome 1
// draw (chance 0); o V-create tem chance 100 e também consome 1 draw —
// cursor e dano comparáveis (mesmo tipo, poder, precisão e alvo).
const createControlMove = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'golpe-controle-vcreate',
  displayName: 'Golpe de Controle',
  type: 'fire',
  power: 180,
  accuracy: 95,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 5,
  maxUses: 5,
  pp: 5,
  ...overrides,
});

const createUser = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 494,
  name: 'Victini',
  ability: 'victory-star',
  types: ['psychic', 'fire'],
  hp: 400,
  maxHP: 400,
  attackStat: 200,
  defenseStat: 150,
  spAttackStat: 200,
  spDefenseStat: 150,
  speedStat: 220,
  moves: [],
  statStages: { ...STAGES },
  ...overrides,
});

const createTarget = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 706,
  name: 'Goodra de Hisui',
  ability: 'synchronize',
  types: ['dragon', 'steel'],
  hp: 400,
  maxHP: 400,
  attackStat: 100,
  defenseStat: 150,
  spAttackStat: 100,
  spDefenseStat: 150,
  speedStat: 60,
  moves: [],
  statStages: { ...STAGES },
  ...overrides,
});

interface VCreateRun {
  finalState: ReturnType<typeof runCoordinatorTurn>['finalState'];
  logs: string[];
  randomDraws: number;
  damage: number;
}

const runTurn = (
  move: Move,
  userOverrides: Partial<Pokemon> = {},
  targetOverrides: Partial<Pokemon> = {},
  seed: number = SEED,
): VCreateRun => {
  const user = createUser({ ...userOverrides, moves: [move] });
  const target = createTarget(targetOverrides);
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
    damage: target.maxHP - turn.finalState.currentPokemon2!.hp,
  };
};

const userStages = (run: VCreateRun) => run.finalState.currentPokemon1!.statStages;

describe('V-create — dados oficiais', () => {
  it('publica tradução, descrição, efeito e registro implementado', () => {
    expect(MOVE_TRANSLATIONS['v-create']).toBe('Criação V');
    expect(MOVE_DESCRIPTIONS['v-create']).toBe(
      'Com uma chama ardente na testa, o usuário se lança contra o alvo. Isso reduz as estatísticas de Defesa, Defesa Especial e Velocidade do usuário.',
    );
    expect(MOVE_EFFECTS['v-create']).toEqual({ status: 'v-create-drop', chance: 100 });
    expect(IMPLEMENTED_MOVES.has('v-create')).toBe(true);
  });

  it('é golpe de contato e não é amplificado pela Força Bruta', () => {
    const move = createVCreate();
    expect(isContactMove(move)).toBe(true);
    expect(isMoveBoosted(move)).toBe(false);
  });
});

describe('V-create — efeito pelo caminho público', () => {
  it('causa dano e reduz Defesa, Defesa Especial e Velocidade do usuário em 1 estágio cada', () => {
    const run = runTurn(createVCreate());

    expect(run.damage).toBeGreaterThan(0);
    expect(userStages(run).defense).toBe(-1);
    expect(userStages(run).spDefense).toBe(-1);
    expect(userStages(run).speed).toBe(-1);
    expect(userStages(run).attack).toBe(0);
    expect(userStages(run).spAttack).toBe(0);
    expect(run.logs).toContain('Defesa de Victini diminuiu!');
    expect(run.logs).toContain('Def. Especial de Victini diminuiu!');
    expect(run.logs).toContain('Velocidade de Victini diminuiu!');
    expect(run.logs.some(message => message.includes('Ataque de Victini'))).toBe(false);
  });

  it('cursor de PRNG igual ao controle sem efeito (exatamente 1 sorteio de chance)', () => {
    const withDrop = runTurn(createVCreate());
    const control = runTurn(createControlMove());

    // Mesmo tipo/poder/alvo: o dano é idêntico e o cursor também (1 sorteio).
    expect(withDrop.randomDraws).toBe(control.randomDraws);
    expect(withDrop.damage).toBe(control.damage);
    expect(userStages(control).defense).toBe(0);
    expect(userStages(control).spDefense).toBe(0);
    expect(userStages(control).speed).toBe(0);
  });

  it('queda não passa de -6 quando já está em -5', () => {
    const run = runTurn(createVCreate(), {
      statStages: createStatStages({ defense: -5, spDefense: -5, speed: -5 }),
    });

    expect(userStages(run).defense).toBe(-6);
    expect(userStages(run).spDefense).toBe(-6);
    expect(userStages(run).speed).toBe(-6);
  });

  it('Do Contra inverte as três quedas em aumentos', () => {
    const run = runTurn(createVCreate(), { ability: 'contrary' });

    expect(userStages(run).defense).toBe(1);
    expect(userStages(run).spDefense).toBe(1);
    expect(userStages(run).speed).toBe(1);
    expect(run.logs).toContain('Defesa de Victini aumentou!');
  });

  it('Simples (Simple) dobra as três quedas para -2', () => {
    const run = runTurn(createVCreate(), { ability: 'simple' });

    expect(userStages(run).defense).toBe(-2);
    expect(userStages(run).spDefense).toBe(-2);
    expect(userStages(run).speed).toBe(-2);
    expect(run.logs).toContain('Defesa de Victini diminuiu muito!');
  });

  it('Força Bruta não amplifica o poder nem suprime a queda', () => {
    const sheer = runTurn(createVCreate(), { ability: 'sheer-force' });
    const normal = runTurn(createVCreate());

    expect(sheer.damage).toBe(normal.damage);
    expect(userStages(sheer).defense).toBe(-1);
    expect(userStages(sheer).spDefense).toBe(-1);
    expect(userStages(sheer).speed).toBe(-1);
  });

  it('Pó de Escudo do defensor não bloqueia a queda do usuário', () => {
    const run = runTurn(createVCreate(), {}, { ability: 'shield-dust' });

    expect(userStages(run).defense).toBe(-1);
    expect(userStages(run).spDefense).toBe(-1);
    expect(userStages(run).speed).toBe(-1);
  });

  it('Overcoat do defensor não bloqueia a queda do usuário', () => {
    const run = runTurn(createVCreate(), {}, { ability: 'overcoat' });

    expect(userStages(run).defense).toBe(-1);
    expect(userStages(run).spDefense).toBe(-1);
    expect(userStages(run).speed).toBe(-1);
  });

  it('Substituto absorve o dano, mas a queda do usuário ainda acontece', () => {
    const run = runTurn(createVCreate(), {}, {
      statusEffects: { substitute: { turns: 5, hp: 80 } },
    });

    // O Substituto absorveu: HP do defensor intacto.
    expect(run.finalState.currentPokemon2!.hp).toBe(400);
    expect(userStages(run).defense).toBe(-1);
    expect(userStages(run).spDefense).toBe(-1);
    expect(userStages(run).speed).toBe(-1);
  });

  it('não é golpe de status: Snatch não o rouba', () => {
    const move = createVCreate();
    expect(move.isStatus).toBe(false);
    expect(move.damageClass).toBe('physical');
  });
});

describe('V-create — replay', () => {
  it('mesmo seed e mesmas ações produzem mesmo hash e mesmo cursor', () => {
    const first = runTurn(createVCreate());
    const second = runTurn(createVCreate());

    expect(userStages(first)).toEqual(userStages(second));
    expect(hashBattleReplayState(first.finalState)).toBe(hashBattleReplayState(second.finalState));
    expect(first.randomDraws).toBe(second.randomDraws);
  });

  it('nome e descrição exibidos não entram no hash; o efeito entra', () => {
    const withLabels = runTurn(createVCreate());
    const withoutLabels = runTurn(createVCreate({ displayName: 'V-create', description: 'Sem rótulo.' }));

    expect(hashBattleReplayState(withLabels.finalState)).toBe(hashBattleReplayState(withoutLabels.finalState));

    const noEffect = runTurn(createVCreate({ effect: undefined }));
    expect(hashBattleReplayState(noEffect.finalState)).not.toBe(hashBattleReplayState(withLabels.finalState));
  });
});
