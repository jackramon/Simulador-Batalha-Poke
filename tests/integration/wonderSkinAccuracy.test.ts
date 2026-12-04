import { describe, expect, it } from 'vitest';
import type { Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// 4.6.1 — Pele Milagrosa (Wonder Skin) conectada ao caminho público de precisão.
// Regra oficial: golpes de STATUS direcionados ao portador têm precisão efetiva de 50%.
// Golpes de dano, golpes que o portador usa em si mesmo/campo e precisão infinita não mudam.
// A seed 1 foi escolhida por produzir, no primeiro draw de precisão do turno, um valor acima de
// 50%: o mesmo golpe acerta o portador sem a habilidade e falha contra a habilidade.

const CONFIG = createBattleConfig({
  fixedRoll: 92.5,
  itemsEnabled: false,
  moveLimitEnabled: false,
});

const SEED = 1;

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
    id: 611,
    name: 'Atacante Pele',
    ability: 'synchronize',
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
    id: 612,
    name: 'Alvo Pele',
    ability: 'wonder-skin',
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

const swordsDance: Move = createMove({
  name: 'swords-dance',
  displayName: 'Dança das Espadas',
  type: 'normal',
  power: 0,
  accuracy: 100,
  isStatus: true,
  damageClass: 'status',
  effect: { status: 'attack-up', chance: 100 },
  uses: 20,
  maxUses: 20,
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

const runTurn = (p1: Pokemon, p2: Pokemon, p1Move: Move, p2Move: Move) => {
  const state = createBattleState([p1], [p2]);
  const turn = runCoordinatorTurn({
    seed: SEED,
    initialState: state,
    p1Action: createMoveAction(state.currentPokemon1!, p1Move, 1),
    p2Action: createMoveAction(state.currentPokemon2!, p2Move, 2),
    config: CONFIG,
  });
  return {
    turn,
    messages: turn.steps.flatMap(step => step.logs.map(entry => entry.message)),
  };
};

describe('4.6.1 Pele Milagrosa (Wonder Skin)', () => {
  it('reduz a precisão dos golpes de status direcionados ao portador para 50%', () => {
    const control = runTurn(createAttacker(), createTarget({ ability: 'synchronize' }), growl, tackle);
    expect(control.turn.finalState.currentPokemon2!.statStages.attack).toBe(-1);

    const guarded = runTurn(createAttacker(), createTarget(), growl, tackle);
    expect(guarded.turn.finalState.currentPokemon2!.statStages.attack).toBe(0);
    expect(guarded.messages).toContain('O ataque falhou!');
  });

  it('não altera golpes de dano', () => {
    const result = runTurn(createAttacker(), createTarget(), tackle, tackle);

    expect(result.turn.finalState.currentPokemon2!.hp).toBeLessThan(300);
    expect(result.messages).not.toContain('O ataque falhou!');
  });

  it('não altera golpes que o próprio portador usa em si mesmo', () => {
    const result = runTurn(createAttacker(), createTarget(), growl, swordsDance);

    // O Rosnado do oponente falha (50%), mas a Dança das Espadas do portador acerta e sobe 2.
    expect(result.turn.finalState.currentPokemon2!.statStages.attack).toBe(2);
  });

  it('não altera precisão infinita', () => {
    const alwaysHit: Move = { ...growl, accuracy: null, name: 'growl-infalivel' };
    const result = runTurn(createAttacker(), createTarget(), alwaysHit, tackle);

    expect(result.turn.finalState.currentPokemon2!.statStages.attack).toBe(-1);
    expect(result.messages).not.toContain('O ataque falhou!');
  });

  it('Mold Breaker ignora a habilidade', () => {
    const result = runTurn(createAttacker({ ability: 'mold-breaker' }), createTarget(), growl, tackle);

    expect(result.turn.finalState.currentPokemon2!.statStages.attack).toBe(-1);
  });

  it('Gás Neutralizante suprime a habilidade', () => {
    const result = runTurn(createAttacker({ ability: 'neutralizing-gas' }), createTarget(), growl, tackle);

    expect(result.turn.finalState.currentPokemon2!.statStages.attack).toBe(-1);
  });
});
