import { describe, expect, it } from 'vitest';
import type { Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// 4.6.1 — Corrente Tóxica (Toxic Chain) conectada ao pipeline de dano.
// Regra oficial: 30% de chance de aplicar Veneno Tóxico após um golpe de dano que atinge o alvo.
// Um único draw por golpe que atinge (nunca por multi-golpe, Substituto, golpe de status ou
// alvo já desmaiado); nenhum draw quando a habilidade não está envolvida ou está suprimida.
// Imunidades de tipo, Safeguard, terreno e habilidades são respeitadas por `applyStatus`.

const CONFIG = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
  itemsEnabled: false,
  moveLimitEnabled: false,
});

// Seed 1 faz o draw da Corrente Tóxica cair abaixo de 30%; a seed 2 falha o mesmo teste.
const HIT_SEED = 1;
const MISS_SEED = 2;

const STAGES = {
  accuracy: 0,
  evasion: 0,
  attack: 0,
  defense: 0,
  spAttack: 0,
  spDefense: 0,
  speed: 0,
};

const createAttacker = (overrides: Partial<Pokemon> = {}): Pokemon =>
  createPokemon({
    id: 641,
    name: 'Atacante Tóxico',
    ability: 'toxic-chain',
    types: ['normal'],
    hp: 300,
    maxHP: 300,
    attackStat: 110,
    spAttackStat: 110,
    defenseStat: 100,
    spDefenseStat: 100,
    speedStat: 130,
    moves: [],
    statStages: { ...STAGES },
    ...overrides,
  });

const createTarget = (overrides: Partial<Pokemon> = {}): Pokemon =>
  createPokemon({
    id: 642,
    name: 'Alvo Tóxico',
    ability: 'synchronize',
    types: ['normal'],
    hp: 300,
    maxHP: 300,
    attackStat: 100,
    spAttackStat: 100,
    defenseStat: 100,
    spDefenseStat: 100,
    speedStat: 60,
    moves: [],
    statStages: { ...STAGES },
    ...overrides,
  });

const tackle: Move = createMove({
  name: 'tackle',
  displayName: 'Investida',
  type: 'normal',
  power: 60,
  accuracy: 100,
  damageClass: 'physical',
  uses: 20,
  maxUses: 20,
});

const growl: Move = createMove({
  name: 'growl',
  displayName: 'Rosnado',
  type: 'normal',
  power: 0,
  accuracy: 100,
  isStatus: true,
  damageClass: 'status',
  effect: { status: 'attack-down', chance: 100 },
  uses: 20,
  maxUses: 20,
});

interface RunOptions {
  seed?: number;
  p1?: Pokemon;
  p2?: Pokemon;
  p1Move?: Move;
  overrides?: Parameters<typeof createBattleState>[2];
  forceMiss?: boolean;
}

const runTurn = ({
  seed = HIT_SEED,
  p1 = createAttacker(),
  p2 = createTarget(),
  p1Move = tackle,
  overrides,
  forceMiss,
}: RunOptions = {}) => {
  const state = createBattleState([p1], [p2], overrides);
  const turn = runCoordinatorTurn({
    seed,
    initialState: state,
    p1Action: createMoveAction(state.currentPokemon1!, p1Move, 1),
    p2Action: createMoveAction(state.currentPokemon2!, tackle, 2),
    config: forceMiss ? { ...CONFIG, forceAccuracyOutcome: 'miss' } : CONFIG,
  });
  return {
    turn,
    messages: turn.steps.flatMap(step => step.logs.map(entry => entry.message)),
  };
};

describe('4.6.1 Corrente Tóxica (Toxic Chain)', () => {
  it('aplica Veneno Tóxico em 30% dos golpes que atingem o alvo', () => {
    const applied = runTurn();
    expect(applied.turn.finalState.currentPokemon2!.statusEffects.toxic).toBeDefined();

    const failedRoll = runTurn({ seed: MISS_SEED });
    expect(failedRoll.turn.finalState.currentPokemon2!.statusEffects.toxic).toBeUndefined();
  });

  it('consome exatamente um draw quando a habilidade está ativa e o golpe atinge', () => {
    const control = runTurn({ p1: createAttacker({ ability: 'synchronize' }) });
    const hit = runTurn();
    const failedRoll = runTurn({ seed: MISS_SEED });

    expect(control.turn.finalState.currentPokemon2!.statusEffects.toxic).toBeUndefined();
    expect(hit.turn.randomDraws).toBe(control.turn.randomDraws + 1);
    expect(failedRoll.turn.randomDraws).toBe(control.turn.randomDraws + 1);
  });

  it('não consome draw quando a habilidade não está envolvida', () => {
    const statusControl = runTurn({ p1: createAttacker({ ability: 'synchronize' }), p1Move: growl });
    const statusMove = runTurn({ p1Move: growl });
    const missControl = runTurn({ p1: createAttacker({ ability: 'synchronize' }), forceMiss: true });
    const missed = runTurn({ forceMiss: true });

    expect(statusMove.turn.randomDraws).toBe(statusControl.turn.randomDraws);
    expect(missed.turn.randomDraws).toBe(missControl.turn.randomDraws);
    expect(statusMove.turn.finalState.currentPokemon2!.statusEffects.toxic).toBeUndefined();
    expect(missed.turn.finalState.currentPokemon2!.statusEffects.toxic).toBeUndefined();
  });

  it('não consome draw quando a habilidade está suprimida', () => {
    const control = runTurn({ p1: createAttacker({ ability: 'synchronize' }) });
    const suppressed = runTurn({ p2: createTarget({ ability: 'neutralizing-gas' }) });

    expect(suppressed.turn.finalState.currentPokemon2!.statusEffects.toxic).toBeUndefined();
    expect(suppressed.turn.randomDraws).toBe(control.turn.randomDraws);
  });

  it('respeita imunidade de tipo mantendo o draw', () => {
    const control = runTurn({ p1: createAttacker({ ability: 'synchronize' }) });
    const immune = runTurn({ p2: createTarget({ types: ['poison'] }) });

    expect(immune.turn.finalState.currentPokemon2!.statusEffects.toxic).toBeUndefined();
    expect(immune.turn.randomDraws).toBe(control.turn.randomDraws + 1);
  });

  it('respeita Safeguard e terreno de Névoa Mística', () => {
    const safeguard = runTurn({ overrides: { p2Hazards: { ...createBattleState().p2Hazards, safeguard: 3 } } });
    expect(safeguard.turn.finalState.currentPokemon2!.statusEffects.toxic).toBeUndefined();
    expect(safeguard.messages.some(message => message.includes('Salvaguarda'))).toBe(true);

    const misty = runTurn({ overrides: { terrain: 'misty', terrainTurns: 5 } });
    expect(misty.turn.finalState.currentPokemon2!.statusEffects.toxic).toBeUndefined();
  });

  it('não aplica através de Substituto e não gasta draw extra', () => {
    const buildState = (ability: string) => createBattleState(
      [createAttacker({ ability })],
      [createTarget({ statusEffects: { substitute: { turns: 1, hp: 60 } } })],
    );

    const toxicState = buildState('toxic-chain');
    const toxic = runCoordinatorTurn({
      seed: HIT_SEED,
      initialState: toxicState,
      p1Action: createMoveAction(toxicState.currentPokemon1!, tackle, 1),
      p2Action: createMoveAction(toxicState.currentPokemon2!, tackle, 2),
      config: CONFIG,
    });

    const controlState = buildState('synchronize');
    const control = runCoordinatorTurn({
      seed: HIT_SEED,
      initialState: controlState,
      p1Action: createMoveAction(controlState.currentPokemon1!, tackle, 1),
      p2Action: createMoveAction(controlState.currentPokemon2!, tackle, 2),
      config: CONFIG,
    });

    expect(toxic.finalState.currentPokemon2!.statusEffects.toxic).toBeUndefined();
    expect(toxic.finalState.currentPokemon2!.statusEffects.substitute).toBeDefined();
    expect(toxic.randomDraws).toBe(control.randomDraws);
  });
});
