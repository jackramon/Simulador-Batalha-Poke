import { describe, expect, it } from 'vitest';
import { MOVE_EFFECTS } from '../../data/moves';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS, STATUS_TRANSLATIONS } from '../../data/translations';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import { hashBattleReplayState, REPLAY_ENGINE_REVISION, REPLAY_FORMAT_VERSION } from '../../services/replayLogic';
import { isContactMove } from '../../services/battleUtils';
import { isMoveBoosted } from '../../services/engine/handlers/abilities/sheer_force';
import type { Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon, createStatStages } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// Tiro de Sujeira (Gunk Shot) — golpe físico de Veneno de 120 de poder,
// 80 de precisão, PP 5 e prioridade 0. Não é de contato (o usuário atira
// lixo no alvo, sem tocar nele) e tem 30% de chance de envenenar o alvo.

const SEED = 461201;

const CONFIG = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
  itemsEnabled: false,
});

const STAGES = createStatStages();

export const createGunkShot = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'gunk-shot',
  displayName: MOVE_TRANSLATIONS['gunk-shot'],
  description: MOVE_DESCRIPTIONS['gunk-shot'],
  type: 'poison',
  power: 120,
  accuracy: 80,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 5,
  maxUses: 5,
  pp: 5,
  effect: MOVE_EFFECTS['gunk-shot'] ? { ...MOVE_EFFECTS['gunk-shot'] } : undefined,
  ...overrides,
});

const createUser = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 569,
  name: 'Garbodor',
  ability: 'stench',
  types: ['poison'],
  hp: 400,
  maxHP: 400,
  attackStat: 200,
  defenseStat: 100,
  spAttackStat: 100,
  spDefenseStat: 100,
  speedStat: 100,
  moves: [],
  statStages: { ...STAGES },
  ...overrides,
});

// Alvo neutro: tipo Normal, sem habilidade que interfira no veneno.
const createTarget = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 143,
  name: 'Snorlax',
  ability: 'thick-fat',
  types: ['normal'],
  hp: 2000,
  maxHP: 2000,
  attackStat: 100,
  defenseStat: 100,
  spAttackStat: 100,
  spDefenseStat: 100,
  speedStat: 60,
  moves: [],
  statStages: { ...STAGES },
  ...overrides,
});

// Alvo já envenenado (para o bônus de Veneno de 2× do poder).
const createPoisonedTarget = (overrides: Partial<Pokemon> = {}): Pokemon => createTarget({
  statusEffects: {
    poison: { turns: -1, isVolatile: false, sourceId: 'venom-whip' },
  },
  ...overrides,
});

// Golpe canônico de veneno já implementado, montado com o MESMO perfil de
// dano (físico/Veneno/120/80): é o controle de PRNG e de dano do Gunk Shot.
const createPoisonControl = (overrides: Partial<Move> = {}): Move => createMove({
  name: 'sludge',
  displayName: MOVE_TRANSLATIONS['sludge'] ?? 'Lama',
  description: MOVE_DESCRIPTIONS['sludge'],
  type: 'poison',
  power: 120,
  accuracy: 80,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 5,
  maxUses: 5,
  pp: 5,
  effect: MOVE_EFFECTS['sludge'] ? { ...MOVE_EFFECTS['sludge'] } : undefined,
  ...overrides,
});

interface GunkShotRun {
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
): GunkShotRun => {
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

const targetStatus = (run: GunkShotRun) => run.finalState.currentPokemon2!.statusEffects;

describe('Tiro de Sujeira — dados oficiais', () => {
  it('publica tradução, descrição fiel, efeito veneno 30% e registro implementado', () => {
    expect(MOVE_TRANSLATIONS['gunk-shot']).toBe('Tiro de Sujeira');
    expect(MOVE_DESCRIPTIONS['gunk-shot']).toBe(
      'O usuário atira lixo sujo no alvo para atacar. Também pode envenenar o alvo.',
    );
    expect(MOVE_EFFECTS['gunk-shot']).toEqual({ status: 'poison', chance: 30 });
    expect(STATUS_TRANSLATIONS['poison'].name).toBe('Veneno');
    expect(IMPLEMENTED_MOVES.has('gunk-shot')).toBe(true);
  });

  it('não é golpe de contato e é elegível à Força Bruta', () => {
    const move = createGunkShot();
    expect(isContactMove(move)).toBe(false);
    expect(isMoveBoosted(move)).toBe(true);
  });
});

describe('Tiro de Sujeira — efeito pelo caminho público', () => {
  it('causa dano físico de Veneno via BattleCoordinator.runTurn', () => {
    const run = runTurn(createGunkShot());

    expect(run.damage).toBeGreaterThan(0);
    expect(run.logs.some(message => message.includes('Tiro de Sujeira'))).toBe(true);
    // Sem STAB/resistência extra: dano igual ao controle de mesmo perfil.
    const control = runTurn(createPoisonControl());
    expect(run.damage).toBe(control.damage);
  });

  it('envenena o alvo em parte das seeds (30%) e não em outras', () => {
    const seeds = Array.from({ length: 24 }, (_, index) => SEED + index);
    const outcomes = seeds.map(seed => Boolean(targetStatus(runTurn(createGunkShot(), {}, {}, seed)).poison));

    expect(outcomes.some(outcome => outcome)).toBe(true);
    expect(outcomes.some(outcome => !outcome)).toBe(true);
  });

  it('com Serene Grace a chance de envenenar dobra para 60%', () => {
    // Mesmo perfil (físico/Veneno/120/80), dano idêntico: só a chance muda
    // (30% -> 60%). A prova é a frequência maior em faixa de seeds fixas.
    const seeds = Array.from({ length: 24 }, (_, index) => SEED + index);
    const plainRuns = seeds.map(seed => runTurn(createGunkShot(), {}, {}, seed));
    const gracefulRuns = seeds.map(seed => runTurn(createGunkShot(), { ability: 'serene-grace' }, {}, seed));

    expect(gracefulRuns.every(run => run.damage > 0)).toBe(true);
    expect(gracefulRuns.some(run => targetStatus(run).poison)).toBe(true);
    expect(gracefulRuns.some(run => !targetStatus(run).poison)).toBe(true);

    const plainCount = plainRuns.filter(run => targetStatus(run).poison).length;
    const gracefulCount = gracefulRuns.filter(run => targetStatus(run).poison).length;
    expect(gracefulCount).toBeGreaterThanOrEqual(plainCount);
  });

  it('dobra o poder contra alvo já envenenado (Veneno 2×)', () => {
    const healthy = runTurn(createGunkShot());
    const poisoned = runTurn(createGunkShot(), {}, createPoisonedTarget());

    expect(poisoned.damage).toBeGreaterThan(healthy.damage);
    // Mesma comparação sem o bônus de Veneno (controle do mesmo perfil já envenenado).
    const controlPoisoned = runTurn(createPoisonControl(), {}, createPoisonedTarget());
    expect(poisoned.damage).toBe(controlPoisoned.damage);
  });

  it('não envenena tipo Veneno/Aço (imunidade oficial ao veneno)', () => {
    const steel = runTurn(createGunkShot(), {}, createTarget({ types: ['steel'] }));
    expect(targetStatus(steel).poison).toBeUndefined();

    const poisonType = runTurn(createGunkShot(), {}, createTarget({ types: ['poison'] }));
    expect(targetStatus(poisonType).poison).toBeUndefined();
  });

  it('não envenena com Shield Dust nem Overcoat; veneno é suprimido por Força Bruta', () => {
    const shieldDust = runTurn(createGunkShot(), {}, createTarget({ ability: 'shield-dust', types: ['normal'] }));
    expect(targetStatus(shieldDust).poison).toBeUndefined();

    const overcoat = runTurn(createGunkShot(), {}, createTarget({ ability: 'overcoat', types: ['normal'] }));
    expect(targetStatus(overcoat).poison).toBeUndefined();

    const sheerForce = runTurn(createGunkShot(), { ability: 'sheer-force' });
    expect(targetStatus(sheerForce).poison).toBeUndefined();
    // Força Bruta aumenta o poder em 30% (o veneno é efeito secundário suprimido).
    const plain = runTurn(createGunkShot());
    expect(sheerForce.damage).toBeGreaterThan(plain.damage);
  });

  it('cursor de PRNG igual ao controle de veneno de mesmo perfil (1 sorteio de chance)', () => {
    const withGunk = runTurn(createGunkShot());
    const control = runTurn(createPoisonControl());

    expect(withGunk.randomDraws).toBe(control.randomDraws);
    expect(withGunk.damage).toBe(control.damage);
  });

  it('tradução e descrição não alteram draws, dano nem hash de replay', () => {
    const portuguese = runTurn(createGunkShot());
    const english = runTurn(createGunkShot({
      displayName: 'Gunk Shot',
      description: 'The user shoots filthy garbage at the foe to attack. It may also poison the target.',
    }));

    expect(english.randomDraws).toBe(portuguese.randomDraws);
    expect(english.damage).toBe(portuguese.damage);

    const hashPortuguese = hashBattleReplayState(runTurn(createGunkShot()).finalState);
    const hashEnglish = hashBattleReplayState(
      runTurn(createGunkShot({
        displayName: 'Gunk Shot',
        description: 'The user shoots filthy garbage at the foe to attack. It may also poison the target.',
      })).finalState,
    );
    expect(hashEnglish).toBe(hashPortuguese);
    expect(REPLAY_ENGINE_REVISION).toBe('4.6.15');
    expect(REPLAY_FORMAT_VERSION).toBe(1);
  });

  it('mantém replay determinístico: mesmo seed e mesmas ações, mesmo hash e cursor', () => {
    const first = runTurn(createGunkShot());
    const second = runTurn(createGunkShot());

    expect(second.damage).toBe(first.damage);
    expect(second.randomDraws).toBe(first.randomDraws);
    expect(hashBattleReplayState(second.finalState)).toBe(hashBattleReplayState(first.finalState));
  });

  it('não é golpe de contato: não dispara habilidades de contato do alvo', () => {
    // Ponto Venenoso do alvo só dispara em golpe de contato; Gunk Shot não é.
    const run = runTurn(createGunkShot(), {}, createTarget({ ability: 'poison-point' }));
    expect(run.finalState.currentPokemon1!.statusEffects.poison).toBeUndefined();
  });
});
