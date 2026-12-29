import { describe, expect, it } from 'vitest';
import { MOVE_EFFECTS } from '../../data/moves';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../data/translations';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import { decideAIAction } from '../../services/aiLogic';
import { performSwitch } from '../../services/engine/switching';
import { executeItemAction } from '../../services/engine/handlers/itemAction';
import {
  getLastRespectsPower,
  getLastRespectsPowerForAttacker,
} from '../../services/engine/handlers/moves/lastRespects';
import type { BattleState, Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// Última Homenagem (Last Respects): Fantasma físico, poder 50 + 50 por desmaio
// do próprio time NESTA batalha (contador acumulado, teto de 100 desmaios).

const CONFIG = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
  itemsEnabled: false,
});

const lastRespects = (): Move => createMove({
  name: 'last-respects',
  displayName: MOVE_TRANSLATIONS['last-respects'],
  description: MOVE_DESCRIPTIONS['last-respects'],
  type: 'ghost',
  power: 50,
  accuracy: 100,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 10,
  maxUses: 10,
  pp: 10,
  effect: MOVE_EFFECTS['last-respects'],
});

const clonePower = (power: number): Move => createMove({
  name: `clone-${power}`,
  displayName: `Clone ${power}`,
  type: 'ghost',
  power,
  accuracy: 100,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 10,
  maxUses: 10,
});

const splash = (): Move => createMove({
  name: 'splash',
  displayName: 'Chafariz',
  type: 'normal',
  power: 0,
  accuracy: 100,
  isStatus: true,
  damageClass: 'status',
  priority: 0,
  uses: 40,
  maxUses: 40,
});

const makeUser = (moves: Move[], overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 592,
  name: 'Frillish',
  ability: 'synchronize',
  types: ['water', 'ghost'],
  hp: 300,
  maxHP: 300,
  attackStat: 120,
  defenseStat: 100,
  spAttackStat: 100,
  spDefenseStat: 100,
  speedStat: 100,
  level: 50,
  moves,
  ...overrides,
});

const makeTarget = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 25,
  name: 'Pikachu',
  ability: 'synchronize',
  types: ['electric'],
  hp: 500,
  maxHP: 500,
  attackStat: 80,
  defenseStat: 100,
  spAttackStat: 80,
  spDefenseStat: 100,
  speedStat: 50,
  level: 50,
  moves: [splash()],
  ...overrides,
});

const damageDealt = (state: BattleState, beforeHp: number): number =>
  beforeHp - (state.currentPokemon2?.hp ?? 0);

const runUserVsSplash = (options: {
  seed?: number;
  userMove: Move;
  p1FaintCount?: number;
  p2FaintCount?: number;
  extraTeam1?: Pokemon[];
}) => {
  const user = makeUser([options.userMove]);
  const target = makeTarget();
  const state = createBattleState([user, ...(options.extraTeam1 ?? [])], [target], {
    p1FaintCount: options.p1FaintCount ?? 0,
    p2FaintCount: options.p2FaintCount ?? 0,
  });
  const beforeHp = target.hp;
  const run = runCoordinatorTurn({
    seed: options.seed ?? 461501,
    initialState: state,
    p1Action: createMoveAction(user, options.userMove, 1),
    p2Action: createMoveAction(target, target.moves[0], 2),
    config: CONFIG,
  });
  return { run, user, target, dealt: damageDealt(run.finalState, beforeHp) };
};

describe('Última Homenagem — dados pt-BR', () => {
  it('traduz nome e descrição e está implementado', () => {
    expect(MOVE_TRANSLATIONS['last-respects']).toBe('Última Homenagem');
    expect(MOVE_DESCRIPTIONS['last-respects']).toBe(
      'O usuário ataca para vingar seus aliados. Quanto mais aliados derrotados houver na equipe do usuário, maior o poder do movimento.',
    );
    expect(IMPLEMENTED_MOVES.has('last-respects')).toBe(true);
  });

  it('poder: 0→50, 1→100, 2→150, teto de 100 desmaios→5050', () => {
    expect(getLastRespectsPower(0)).toBe(50);
    expect(getLastRespectsPower(1)).toBe(100);
    expect(getLastRespectsPower(2)).toBe(150);
    expect(getLastRespectsPower(100)).toBe(5050);
    expect(getLastRespectsPower(150)).toBe(5050);
    expect(getLastRespectsPower(-3)).toBe(50);
  });
});

describe('Última Homenagem — cálculo de dano pelo coordenador', () => {
  it.each([
    [0, 50],
    [1, 100],
    [2, 150],
  ])('%i desmaios próprios = poder %i (dano igual ao golpe fixo de mesmo poder)', (faints, power) => {
    const lr = runUserVsSplash({ userMove: lastRespects(), p1FaintCount: faints });
    const clone = runUserVsSplash({ userMove: clonePower(power), p1FaintCount: faints });
    expect(lr.dealt).toBeGreaterThan(0);
    expect(lr.dealt).toBe(clone.dealt);
  });

  it('desmaio do oponente não aumenta o poder', () => {
    const lr = runUserVsSplash({ userMove: lastRespects(), p2FaintCount: 5 });
    const clone = runUserVsSplash({ userMove: clonePower(50), p2FaintCount: 5 });
    expect(lr.dealt).toBe(clone.dealt);
    expect(getLastRespectsPowerForAttacker(lr.run.finalState, lr.run.finalState.currentPokemon1!)).toBe(50);
  });

  it('Pokémon que já entrou desmaiado não conta', () => {
    const preFainted = createPokemon({
      id: 999001,
      name: 'Desmaiado',
      hp: 0,
      maxHP: 200,
      isFainted: true,
      moves: [splash()],
    });
    const lr = runUserVsSplash({ userMove: lastRespects(), extraTeam1: [preFainted] });
    const clone = runUserVsSplash({ userMove: clonePower(50), extraTeam1: [preFainted] });
    expect(lr.dealt).toBe(clone.dealt);
    expect(lr.run.finalState.p1FaintCount ?? 0).toBe(0);
  });
});

describe('Última Homenagem — contador acumulado na batalha', () => {
  const makeKiller = () => {
    const tackle = createMove({
      name: 'tackle',
      displayName: 'Investida',
      type: 'normal',
      power: 40,
      accuracy: 100,
      isStatus: false,
      damageClass: 'physical',
      priority: 0,
      uses: 35,
      maxUses: 35,
    });
    // Golpe Sombrio para derrubar também o usuário Fantasma (Normal/Lutador são imunes).
    const karate = createMove({
      name: 'bite',
      displayName: 'Mordida',
      type: 'dark',
      power: 60,
      accuracy: 100,
      isStatus: false,
      damageClass: 'physical',
      priority: 0,
      uses: 25,
      maxUses: 25,
    });
    return { tackle, karate, killer: makePokemonKiller([tackle, karate]) };
  };

  const makePokemonKiller = (moves: Move[]): Pokemon => createPokemon({
    id: 143,
    name: 'Snorlax',
    ability: 'synchronize',
    types: ['normal'],
    hp: 600,
    maxHP: 600,
    attackStat: 300,
    defenseStat: 100,
    spAttackStat: 60,
    spDefenseStat: 100,
    speedStat: 200,
    level: 50,
    moves,
  });

  const makeWeakAlly = (id: number, name: string): Pokemon => createPokemon({
    id,
    name,
    ability: 'synchronize',
    types: ['normal'],
    hp: 30,
    maxHP: 30,
    attackStat: 50,
    defenseStat: 40,
    spAttackStat: 50,
    spDefenseStat: 40,
    speedStat: 10,
    level: 50,
    moves: [splash()],
  });

  const runTurn = (state: BattleState, p1User: Pokemon, p1Move: Move, p2User: Pokemon, p2Move: Move, seed: number) =>
    runCoordinatorTurn({
      seed,
      initialState: state,
      p1Action: createMoveAction(p1User, p1Move, 1),
      p2Action: createMoveAction(p2User, p2Move, 2),
      config: CONFIG,
      preservePrngState: state.prngState !== undefined,
    });

  it('desmaio de aliado em turno real soma 1 e poder vira 100; desmaio do oponente soma só no lado dele', () => {
    const lrMove = lastRespects();
    const user = makeUser([lrMove]);
    const weak = makeWeakAlly(999002, 'Fraquinho');
    const { tackle, killer } = makeKiller();
    const state = createBattleState([weak, user], [killer]);

    // Turno 1: o oponente derruba o ativo do P1.
    const t1 = runTurn(state, weak, weak.moves[0], killer, tackle, 461502);
    expect(t1.finalState.currentPokemon1?.isFainted).toBe(true);
    expect(t1.finalState.p1FaintCount).toBe(1);
    expect(t1.finalState.p2FaintCount ?? 0).toBe(0);

    // Troca forçada para o usuário de Última Homenagem.
    const switched = performSwitch(t1.finalState, user, 1, false);
    const killerNow = switched.newState.currentPokemon2!;
    const targetHpBefore = killerNow.hp;
    const t2 = runTurn(switched.newState, switched.newState.currentPokemon1!, lrMove, killerNow, splash(), 461502);
    // Dano igual ao de um golpe fixo de 100 de poder no mesmo perfil.
    const cloneStateUser = makeUser([clonePower(100)], { hp: 300, maxHP: 300 });
    const cloneTarget = makeTarget({ id: 143, name: 'Snorlax', types: ['normal'], hp: 600, maxHP: 600, defenseStat: 100 });
    const cloneRun = runCoordinatorTurn({
      seed: 461502,
      initialState: createBattleState([cloneStateUser], [cloneTarget]),
      p1Action: createMoveAction(cloneStateUser, cloneStateUser.moves[0], 1),
      p2Action: createMoveAction(cloneTarget, splash(), 2),
      config: CONFIG,
    });
    const cloneDealt = 600 - (cloneRun.finalState.currentPokemon2?.hp ?? 0);
    expect(targetHpBefore - (t2.finalState.currentPokemon2?.hp ?? 0)).toBe(cloneDealt);
  });

  it('reviver não diminui o contador; desmaiar de novo soma outra vez; o próprio usuário desmaiado e revivido conta', () => {
    const lrMove = lastRespects();
    const user = makeUser([lrMove, splash()], { hp: 30, maxHP: 30 });
    const weak = makeWeakAlly(999003, 'Fraquinho');
    const { tackle, karate, killer } = makeKiller();
    const state = createBattleState([weak, user], [killer], {
      p1Inventory: { items: [{ id: 'revive', quantity: 2 }] },
    });

    const t1 = runTurn(state, weak, weak.moves[0], killer, tackle, 461503);
    expect(t1.finalState.p1FaintCount).toBe(1);

    // Revive o aliado (continua contando 1).
    const revivedAlly = t1.finalState.team1.find(p => p.id === 999003)!;
    const logs1: { message: string; color: string }[] = [];
    const afterRevive = executeItemAction(
      t1.finalState, t1.finalState.currentPokemon1!, revivedAlly, 'revive', 'use', logs1, 1,
    ).newState;
    expect(revivedAlly.isFainted).toBe(false);
    expect(afterRevive.p1FaintCount).toBe(1);

    // O usuário entra, é derrubado (conta: 2), revivido pelo item (segue 2).
    const switched = performSwitch(afterRevive, user, 1, false);
    const userSplash = switched.newState.currentPokemon1!.moves.find(m => m.name === 'splash')!;
    const karateNow = switched.newState.currentPokemon2!.moves.find(m => m.name === karate.name)!;
    const t2 = runTurn(switched.newState, switched.newState.currentPokemon1!, userSplash, switched.newState.currentPokemon2!, karateNow, 461503);
    expect(t2.finalState.p1FaintCount).toBe(2);
    const logs2: { message: string; color: string }[] = [];
    const afterSelfRevive = executeItemAction(
      t2.finalState, t2.finalState.currentPokemon1!, t2.finalState.team1.find(p => p.id === 592)!, 'revive', 'use', logs2, 1,
    ).newState;
    expect(afterSelfRevive.p1FaintCount).toBe(2);
    expect(getLastRespectsPowerForAttacker(afterSelfRevive, afterSelfRevive.team1.find(p => p.id === 592)!)).toBe(150);

    // O aliado reviveu, volta e desmaia de novo: soma outra vez (3 → poder 200).
    const switched2 = performSwitch(afterSelfRevive, revivedAlly, 1, false);
    const t3 = runTurn(switched2.newState, switched2.newState.currentPokemon1!, splash(), switched2.newState.currentPokemon2!, karateNow, 461503);
    expect(t3.finalState.p1FaintCount).toBe(3);
    expect(getLastRespectsPowerForAttacker(t3.finalState, t3.finalState.team1.find(p => p.id === 592)!)).toBe(200);
  });
});

describe('Última Homenagem — IA', () => {
  it('com 2 desmaios do lado do bot, a IA escolhe Última Homenagem sobre golpe fixo mais fraco sem o bônus', () => {
    const hit80 = createMove({
      name: 'hit-80',
      displayName: 'Golpe 80',
      type: 'normal',
      power: 80,
      accuracy: 100,
      isStatus: false,
      damageClass: 'physical',
      priority: 0,
      uses: 10,
      maxUses: 10,
    });
    const aiUser = makeUser([hit80, lastRespects()]);
    const opponent = makeTarget({ moves: [splash()] });
    const state = createBattleState([opponent], [aiUser], { p2FaintCount: 2 });
    const action = decideAIAction(
      aiUser, opponent, [aiUser], [opponent], 'none', true, { items: [] }, false, false, state, false, false, 2, CONFIG,
    );
    expect(action.type).toBe('move');
    expect((action.data as Move).name).toBe('last-respects');
  });
});
