import { describe, expect, it } from 'vitest';
import type { Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// 4.6.1 — Majestade Real (Queenly Majesty) conectada ao gate real de prioridade.
// A regra continua única em `dazzling.ts`: o handler próprio delega a ela e o caminho do turno
// consulta os dois. Bloqueia apenas golpes de prioridade positiva que têm o portador como alvo;
// golpes sem prioridade, próprios/de campo e os de um atacante com Mold Breaker passam.

const CONFIG = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
  itemsEnabled: false,
  moveLimitEnabled: false,
});

const SEED = 4612;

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
    id: 621,
    name: 'Atacante Majestade',
    ability: 'synchronize',
    types: ['normal'],
    hp: 300,
    maxHP: 300,
    attackStat: 110,
    spAttackStat: 110,
    defenseStat: 100,
    spDefenseStat: 100,
    speedStat: 90,
    moves: [],
    statStages: { ...STAGES },
    ...overrides,
  });

const createTarget = (overrides: Partial<Pokemon> = {}): Pokemon =>
  createPokemon({
    id: 622,
    name: 'Alvo Majestade',
    ability: 'queenly-majesty',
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

const quickAttack: Move = createMove({
  name: 'quick-attack',
  displayName: 'Ataque Rápido',
  type: 'normal',
  power: 40,
  accuracy: 100,
  priority: 1,
  damageClass: 'physical',
  uses: 20,
  maxUses: 20,
});

const tackle: Move = createMove({
  name: 'tackle',
  displayName: 'Investida',
  type: 'normal',
  power: 40,
  accuracy: 100,
  priority: 0,
  damageClass: 'physical',
  uses: 20,
  maxUses: 20,
});

const tailwind: Move = createMove({
  name: 'tailwind',
  displayName: 'Vento de Cauda',
  type: 'flying',
  power: 0,
  accuracy: 100,
  priority: 0,
  isStatus: true,
  damageClass: 'status',
  uses: 20,
  maxUses: 20,
});

const protect: Move = createMove({
  name: 'protect',
  displayName: 'Proteção',
  type: 'normal',
  power: 0,
  accuracy: 100,
  priority: 4,
  isStatus: true,
  damageClass: 'status',
  uses: 20,
  maxUses: 20,
});

const runTurn = (p1: Pokemon, p2: Pokemon, p1Move: Move, p2Move: Move = tackle) => {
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

const queenlyBlock = 'Alvo Majestade protegeu-se de ataques prioritários com Majestade Real!';

describe('4.6.1 Majestade Real (Queenly Majesty)', () => {
  it('bloqueia golpes de prioridade positiva direcionados ao portador', () => {
    const result = runTurn(createAttacker(), createTarget(), quickAttack);

    expect(result.turn.finalState.currentPokemon2!.hp).toBe(300);
    expect(result.messages).toContain(queenlyBlock);
  });

  it('preserva golpes sem prioridade', () => {
    const result = runTurn(createAttacker(), createTarget(), tackle);

    expect(result.turn.finalState.currentPokemon2!.hp).toBeLessThan(300);
    expect(result.messages).not.toContain(queenlyBlock);
  });

  it('preserva o movimento prioritário do próprio portador e os de campo', () => {
    const own = runTurn(createAttacker(), createTarget(), tackle, protect);
    // Proteção (+4) do próprio portador executa; a habilidade não bloqueia o usuário.
    expect(own.messages).toContain('Alvo Majestade protegeu-se!');
    expect(own.messages).not.toContain(queenlyBlock);

    const field = runTurn(createAttacker(), createTarget(), tackle, tailwind);
    expect(field.turn.finalState.p2Hazards.tailwind).toBeGreaterThan(0);
    expect(field.messages).not.toContain(queenlyBlock);
  });

  it('Mold Breaker não é bloqueado', () => {
    const result = runTurn(createAttacker({ ability: 'mold-breaker' }), createTarget(), quickAttack);

    expect(result.turn.finalState.currentPokemon2!.hp).toBeLessThan(300);
    expect(result.messages).not.toContain(queenlyBlock);
  });

  it('Gás Neutralizante suprime a habilidade', () => {
    const result = runTurn(createAttacker({ ability: 'neutralizing-gas' }), createTarget(), quickAttack);

    expect(result.turn.finalState.currentPokemon2!.hp).toBeLessThan(300);
    expect(result.messages).not.toContain(queenlyBlock);
  });

  it('mantém a regra de Ofuscante sem duplicação', () => {
    const result = runTurn(createAttacker(), createTarget({ ability: 'dazzling' }), quickAttack);

    expect(result.turn.finalState.currentPokemon2!.hp).toBe(300);
    expect(result.messages).toContain('Alvo Majestade protegeu-se de ataques prioritários com Ofuscante!');
  });
});
