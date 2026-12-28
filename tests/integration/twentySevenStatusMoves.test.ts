import { describe, expect, it } from 'vitest';
import { MOVE_EFFECTS } from '../../data/moves';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import { performSwitch } from '../../services/engine/switching';
import type { BattleState, Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon, createSideHazards, createStatStages } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// Auditoria dos 27 golpes que ganharam tradução pt-BR no commit b5df4bd —
// parte de STATUS: o nome em IMPLEMENTED_MOVES não é prova; cada regra é
// provada pelo BattleCoordinator.runTurn com roll fixo e seed explícita.
const CONFIG = createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 92.5, itemsEnabled: false });
const STAGES = createStatStages();
const SEED = 20261228;

const mk = (name: string, o: Partial<Move> = {}): Move => createMove({
  name, displayName: name, type: 'normal', power: 0, accuracy: null, isStatus: true,
  damageClass: 'status', priority: 0, uses: 10, maxUses: 10, pp: 10,
  effect: MOVE_EFFECTS[name] ? { ...MOVE_EFFECTS[name] } : undefined, ...o,
} as Partial<Move>);

const tackle = () => createMove({ name: 'tackle', type: 'normal', power: 40, accuracy: 100, isStatus: false, damageClass: 'physical', priority: 0, uses: 35, maxUses: 35, pp: 35 });

const mkUser = (move: Move, o: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 555, name: 'User', ability: 'synchronize', types: ['bug'], hp: 400, maxHP: 400,
  attackStat: 200, defenseStat: 100, spAttackStat: 200, spDefenseStat: 100, speedStat: 120,
  moves: [move], statStages: { ...STAGES }, ...o,
});
const mkTarget = (o: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 143, name: 'Target', ability: 'synchronize', types: ['normal'], hp: 2000, maxHP: 2000,
  attackStat: 100, defenseStat: 100, spAttackStat: 100, spDefenseStat: 100, speedStat: 60,
  moves: [tackle()], statStages: { ...STAGES }, ...o,
});

interface Run { finalState: BattleState; logs: string[]; user: Pokemon; target: Pokemon; }
const run = (move: Move, uo: Partial<Pokemon> = {}, to: Partial<Pokemon> = {}, stateOverrides: Partial<BattleState> = {}, seed = SEED, initial?: BattleState): Run => {
  const user = initial?.currentPokemon1 ?? mkUser(move, uo);
  const target = initial?.currentPokemon2 ?? mkTarget(to);
  const state = initial ?? createBattleState([user], [target], stateOverrides);
  const turn = runCoordinatorTurn({
    seed, initialState: state, preservePrngState: !!initial,
    p1Action: createMoveAction(state.currentPokemon1!, state.currentPokemon1!.moves!.find(m => m.name === move.name) ?? move, 1),
    p2Action: createMoveAction(state.currentPokemon2!, target.moves![0]!, 2),
    config: CONFIG,
  });
  return { finalState: turn.finalState, logs: turn.steps.flatMap(s => s.logs).map(e => e.message), user: turn.finalState.currentPokemon1!, target: turn.finalState.currentPokemon2! };
};

const STATUS_27 = ['heal-order', 'spider-web', 'tail-glow', 'mat-block', 'victory-dance', 'lovely-kiss', 'tidy-up', 'lunar-dance', 'miracle-eye', 'take-heart'];

describe('27 golpes traduzidos — dados de status', () => {
  it('todos estão em IMPLEMENTED_MOVES e lovely-kiss tem efeito sleep', () => {
    for (const name of STATUS_27) expect(IMPLEMENTED_MOVES.has(name), name).toBe(true);
    expect(MOVE_EFFECTS['lovely-kiss']).toEqual({ status: 'sleep', chance: 100 });
    expect(MOVE_EFFECTS['spider-web']).toEqual({ status: 'cant-escape', chance: 100 });
  });
});

describe('27 golpes — status pelo coordenador', () => {
  it('heal-order cura 50% do HP máximo do usuário', () => {
    const r = run(mk('heal-order', { type: 'bug' }), { hp: 100 });
    expect(r.user.hp).toBeGreaterThan(250); // 100 + 200 de cura - Tackle
    expect(r.user.hp).toBeLessThan(300);
  });

  it('spider-web prende o alvo (cant-escape) e falha em alvo Fantasma', () => {
    const hit = run(mk('spider-web', { type: 'bug' }));
    expect(hit.target.statusEffects['cant-escape']).toBeTruthy();
    const ghost = run(mk('spider-web', { type: 'bug' }), {}, { types: ['ghost'] });
    expect(ghost.target.statusEffects['cant-escape']).toBeUndefined();
  });

  it('tail-glow aumenta o Atq. Especial em 3 estágios', () => {
    const r = run(mk('tail-glow', { type: 'bug' }));
    expect(r.user.statStages.spAttack).toBe(3);
  });

  it('mat-block só funciona na 1ª vez em campo e bloqueia o golpe de dano do turno', () => {
    const t1 = run(mk('mat-block', { type: 'fighting', priority: 4 }), {}, {}, { }, SEED);
    expect(t1.user.hp).toBe(400); // Tackle bloqueado
    const t2 = run(mk('mat-block', { type: 'fighting', priority: 4 }), {}, {}, {}, SEED, t1.finalState);
    expect(t2.user.hp).toBeLessThan(400); // fora do primeiro turno: não protege
  });

  it('victory-dance aumenta Ataque, Defesa e Velocidade em 1 estágio cada', () => {
    const r = run(mk('victory-dance', { type: 'fighting' }));
    expect(r.user.statStages.attack).toBe(1);
    expect(r.user.statStages.defense).toBe(1);
    expect(r.user.statStages.speed).toBe(1);
  });

  it('lovely-kiss adormece o alvo', () => {
    const r = run(mk('lovely-kiss', { accuracy: 75 }));
    expect(r.target.statusEffects['sleep']).toBeTruthy();
  });

  it('tidy-up limpa hazards dos dois lados, remove Substitute e sobe Ataque/Velocidade', () => {
    const hazards = { ...createSideHazards(), spikes: 2, stealthRock: true, stickyWeb: true, toxicSpikes: 1 };
    const r = run(mk('tidy-up'), { statusEffects: { substitute: { turns: 1, hp: 50 } } },
      { statusEffects: { substitute: { turns: 1, hp: 50 } } },
      { p1Hazards: { ...hazards }, p2Hazards: { ...hazards } });
    expect(r.finalState.p1Hazards.spikes).toBe(0);
    expect(r.finalState.p1Hazards.stealthRock).toBe(false);
    expect(r.finalState.p2Hazards.stickyWeb).toBe(false);
    expect(r.finalState.p2Hazards.toxicSpikes).toBe(0);
    expect(r.user.statusEffects['substitute']).toBeUndefined();
    expect(r.target.statusEffects['substitute']).toBeUndefined();
    expect(r.user.statStages.attack).toBe(1);
    expect(r.user.statStages.speed).toBe(1);
  });

  it('lunar-dance desmaia o usuário e o substituto entra com HP/PP cheios e sem status', () => {
    const benchMove = createMove({ name: 'scratch', type: 'normal', power: 40, accuracy: 100, isStatus: false, damageClass: 'physical', priority: 0, uses: 3, maxUses: 10, pp: 3 });
    const bench = createPokemon({
      id: 19, name: 'Bench', ability: 'synchronize', types: ['normal'], hp: 50, maxHP: 300,
      attackStat: 100, defenseStat: 100, spAttackStat: 100, spDefenseStat: 100, speedStat: 50,
      moves: [benchMove], statStages: { ...STAGES }, statusEffects: { poison: { turns: 1 } },
    });
    const user = mkUser(mk('lunar-dance', { type: 'psychic' }));
    const target = mkTarget();
    const state = createBattleState([user, bench], [target]);
    const turn = runCoordinatorTurn({
      seed: SEED, initialState: state,
      p1Action: createMoveAction(state.currentPokemon1!, user.moves![0]!, 1),
      p2Action: createMoveAction(state.currentPokemon2!, target.moves![0]!, 2),
      config: CONFIG,
    });
    const faintedUser = turn.finalState.currentPokemon1!;
    expect(faintedUser.isFainted).toBe(true);
    expect(faintedUser.hp).toBe(0);
    const switched = performSwitch(turn.finalState, faintedUser === turn.finalState.team1[1] ? bench : turn.finalState.team1[1]!, 1, false);
    const incoming = switched.newState.currentPokemon1!;
    expect(incoming.name).toBe('Bench');
    expect(incoming.hp).toBe(incoming.maxHP);
    expect(incoming.moves![0]!.uses).toBe(incoming.moves![0]!.maxUses);
    expect(incoming.statusEffects['poison']).toBeUndefined();
  });

  it('miracle-eye marca o alvo: Psíquico acerta Sombrio e Evasiva positiva é ignorada', () => {
    const r = run(mk('miracle-eye', { type: 'psychic', pp: 40, uses: 40, maxUses: 40 }), {}, { types: ['dark'], statStages: { ...STAGES, evasion: 2 } });
    expect(r.target.statusEffects['miracle-eye']).toBeTruthy();
    // Turno seguinte: golpe Psíquico (100 de precisão) contra o Sombrio com +2 de Evasiva.
    const psychic = createMove({ name: 'psychic', type: 'psychic', power: 90, accuracy: 100, isStatus: false, damageClass: 'special', priority: 0, uses: 10, maxUses: 10, pp: 10, effect: MOVE_EFFECTS['psychic'] ? { ...MOVE_EFFECTS['psychic'] } : undefined });
    const user2 = createPokemon({ ...r.user, moves: [psychic] });
    const state2 = { ...r.finalState, currentPokemon1: user2, team1: r.finalState.team1.map(p => p.instanceId === user2.instanceId ? user2 : p) };
    const alwaysHit = Array.from({ length: 12 }, (_, i) => {
      const turn = runCoordinatorTurn({
        seed: SEED + i, initialState: state2, preservePrngState: true,
        p1Action: createMoveAction(state2.currentPokemon1!, psychic, 1),
        p2Action: createMoveAction(state2.currentPokemon2!, state2.currentPokemon2!.moves![0]!, 2),
        // sem forçar acerto: com +2 de Evasiva seriam 60%; marcado, 100%
        config: createBattleConfig({ fixedRoll: 92.5, itemsEnabled: false }),
      });
      const logs = turn.steps.flatMap(s => s.logs).map(e => e.message);
      return logs.some(m => m.includes('Causou'));
    });
    expect(alwaysHit.every(Boolean)).toBe(true);
  });

  it('take-heart cura o status do usuário e sobe Atq. Esp./Def. Esp. em 1', () => {
    const r = run(mk('take-heart', { type: 'psychic', pp: 15, uses: 15, maxUses: 15 }), { statusEffects: { burn: { turns: 1 } } });
    expect(r.user.statusEffects['burn']).toBeUndefined();
    expect(r.user.statStages.spAttack).toBe(1);
    expect(r.user.statStages.spDefense).toBe(1);
  });
});
