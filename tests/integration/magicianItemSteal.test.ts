import { describe, expect, it } from 'vitest';
import type { Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';
import {
  createBattleConfig,
  createMoveAction,
  runCoordinatorTurn,
} from './coordinator.helpers';

// 4.6.1 — Mágico (Magician) conectado ao pipeline de dano.
// Regra oficial: após um golpe de dano bem-sucedido, o portador sem item rouba o item do alvo.
// Não rouba item inexistente/consumido, não rouba sob Viscosidade nem itens protegidos
// (Placa de Arceus, Memória de Silvally, Energia Booster de paradoxo) e não age suprimido.

const CONFIG = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
  itemsEnabled: true,
  moveLimitEnabled: false,
});

const SEED = 4613;

const STAGES = {
  accuracy: 0,
  evasion: 0,
  attack: 0,
  defense: 0,
  spAttack: 0,
  spDefense: 0,
  speed: 0,
};

const createThief = (overrides: Partial<Pokemon> = {}): Pokemon =>
  createPokemon({
    id: 631,
    name: 'Mago',
    ability: 'magician',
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

const createHolder = (overrides: Partial<Pokemon> = {}): Pokemon =>
  createPokemon({
    id: 632,
    name: 'Alvo Mago',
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
  p1?: Pokemon;
  p2?: Pokemon;
  p1Move?: Move;
}

const runTurn = ({ p1 = createThief(), p2 = createHolder({ heldItem: 'leftovers' }), p1Move = tackle }: RunOptions) => {
  const state = createBattleState([p1], [p2]);
  const turn = runCoordinatorTurn({
    seed: SEED,
    initialState: state,
    p1Action: createMoveAction(state.currentPokemon1!, p1Move, 1),
    p2Action: createMoveAction(state.currentPokemon2!, tackle, 2),
    config: CONFIG,
  });
  return {
    turn,
    messages: turn.steps.flatMap(step => step.logs.map(entry => entry.message)),
  };
};

describe('4.6.1 Mágico (Magician)', () => {
  it('rouba o item do alvo quando o portador está sem item', () => {
    const result = runTurn({});

    expect(result.turn.finalState.currentPokemon1!.heldItem).toBe('leftovers');
    expect(result.turn.finalState.currentPokemon2!.heldItem).toBeNull();
    expect(result.turn.finalState.currentPokemon2!.hadItem).toBe(true);
    expect(result.messages.some(message => message.includes('com sua habilidade Mágico'))).toBe(true);
  });

  it('não rouba quando o atacante já segura um item', () => {
    const result = runTurn({ p1: createThief({ heldItem: 'leftovers' }), p2: createHolder({ heldItem: 'black-sludge' }) });

    expect(result.turn.finalState.currentPokemon1!.heldItem).toBe('leftovers');
    expect(result.turn.finalState.currentPokemon2!.heldItem).toBe('black-sludge');
  });

  it('não rouba item inexistente nem em golpe de status', () => {
    const empty = runTurn({ p2: createHolder() });
    expect(empty.turn.finalState.currentPokemon1!.heldItem).toBeNull();
    expect(empty.turn.finalState.currentPokemon2!.heldItem).toBeNull();

    const status = runTurn({ p1Move: growl });
    expect(status.turn.finalState.currentPokemon1!.heldItem).toBeNull();
    expect(status.turn.finalState.currentPokemon2!.heldItem).toBe('leftovers');
  });

  it('Viscosidade impede o roubo', () => {
    const result = runTurn({ p2: createHolder({ ability: 'sticky-hold', heldItem: 'leftovers' }) });

    expect(result.turn.finalState.currentPokemon1!.heldItem).toBeNull();
    expect(result.turn.finalState.currentPokemon2!.heldItem).toBe('leftovers');
    expect(result.messages.some(message => message.includes('Viscosidade'))).toBe(true);
  });

  it('Gás Neutralizante suprime o roubo', () => {
    const result = runTurn({ p2: createHolder({ ability: 'neutralizing-gas', heldItem: 'leftovers' }) });

    expect(result.turn.finalState.currentPokemon1!.heldItem).toBeNull();
    expect(result.turn.finalState.currentPokemon2!.heldItem).toBe('leftovers');
  });

  it('não rouba itens protegidos por regra existente (Placa de Arceus)', () => {
    const result = runTurn({ p2: createHolder({ name: 'Arceus', heldItem: 'flame-plate' }) });

    expect(result.turn.finalState.currentPokemon1!.heldItem).toBeNull();
    expect(result.turn.finalState.currentPokemon2!.heldItem).toBe('flame-plate');
  });

  it('libera o travamento do item Choice roubado no draft do alvo', () => {
    const holder = createHolder({ heldItem: 'choice-band', lockedMove: 'tackle' });
    const result = runTurn({ p2: holder });

    expect(result.turn.finalState.currentPokemon1!.heldItem).toBe('choice-band');
    expect(result.turn.finalState.currentPokemon2!.heldItem).toBeNull();
    expect(result.turn.finalState.currentPokemon2!.lockedMove).toBeNull();

    // Controle: sem Mágico o item e o travamento continuam com o alvo.
    const control = runTurn({ p1: createThief({ ability: 'synchronize' }), p2: createHolder({ heldItem: 'choice-band', lockedMove: 'tackle' }) });
    expect(control.turn.finalState.currentPokemon2!.heldItem).toBe('choice-band');
    expect(control.turn.finalState.currentPokemon2!.lockedMove).toBe('tackle');
  });

  it('preserva a instância correta em batalha espelho', () => {
    const p1 = createThief({ id: 700, name: 'Espelho' });
    const p2 = createHolder({ id: 700, name: 'Espelho', heldItem: 'leftovers' });
    const result = runTurn({ p1, p2 });

    const state = result.turn.finalState;
    expect(state.team1[0].instanceId).not.toBe(state.team2[0].instanceId);
    expect(state.team1[0].heldItem).toBe('leftovers');
    expect(state.team2[0].heldItem).toBeNull();
    expect(state.team2[0].hadItem).toBe(true);
  });
});
