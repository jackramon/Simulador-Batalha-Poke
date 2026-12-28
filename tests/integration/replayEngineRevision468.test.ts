import { describe, expect, it } from 'vitest';
import {
  appendReplayCheckpoint,
  assertReplayCheckpoint,
  buildReplayTurnAction,
  createBattleReplay,
  hashBattleReplayState,
  REPLAY_ENGINE_REVISION,
  REPLAY_FORMAT_VERSION,
} from '../../services/replayLogic';
import type { Action, BattleReplayEvent } from '../../types';
import { createBattlePRNGState } from '../../utils/prng';
import { createBattleState, createMove, createPokemon, createStatStages } from '../factories';
import { createBattleConfig, runCoordinatorTurn } from './coordinator.helpers';

// 4.6.8 — Trava de Mandíbula passou a prender o usuário e o alvo por `cant-escape`
// depois de um golpe de dano que atinge o Pokémon. O estado pós-turno (e portanto o
// hash/checkpoint) muda; a revisão semântica registra a mudança de regra.
// Replays antigos afetados por jaw-lock podem divergir e a divergência continua real.
// formatVersion permanece 1: o formato do arquivo não mudou.

const SEED = 468001;

const CONFIG = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
  itemsEnabled: false,
});

const STAGES = createStatStages();

const buildTeams = () => {
  const jawLock = createMove({
    name: 'jaw-lock',
    displayName: 'Trava de Mandíbula',
    type: 'dark',
    power: 80,
    accuracy: 100,
    isStatus: false,
    damageClass: 'physical',
    priority: 0,
    uses: 10,
    maxUses: 10,
    pp: 10,
    effect: { status: 'jaw-lock-trap', chance: 100 },
  });
  const control = createMove({
    name: 'golpe-de-controle',
    displayName: 'Golpe de Controle',
    type: 'normal',
    power: 40,
    accuracy: 100,
    isStatus: false,
    damageClass: 'physical',
    uses: 10,
    maxUses: 10,
  });
  const attacker = createPokemon({
    id: 635,
    name: 'Hydreigon',
    ability: 'synchronize',
    types: ['dark', 'dragon'],
    hp: 300,
    maxHP: 300,
    attackStat: 160,
    defenseStat: 100,
    spAttackStat: 140,
    spDefenseStat: 100,
    speedStat: 110,
    moves: [jawLock],
    statStages: { ...STAGES },
  });
  const target = createPokemon({
    id: 700,
    name: 'Sylveon',
    ability: 'synchronize',
    types: ['fairy'],
    hp: 300,
    maxHP: 300,
    attackStat: 120,
    defenseStat: 100,
    spAttackStat: 100,
    spDefenseStat: 100,
    speedStat: 80,
    moves: [control],
    statStages: { ...STAGES },
  });

  return { jawLock, control, attacker, target };
};

describe('4.6.8 revisão semântica do replay', () => {
  it('avança a revisão do motor sem mudar o formato', () => {
    expect(REPLAY_ENGINE_REVISION).toBe('4.6.13');
    expect(REPLAY_FORMAT_VERSION).toBe(1);
  });

  it('reproduz estado final, hash e cursores idênticos com Trava de Mandíbula', () => {
    const { jawLock, control, attacker, target } = buildTeams();

    const liveState = createBattleState([attacker], [target], {
      prngState: createBattlePRNGState(SEED),
    });
    const replay = createBattleReplay(liveState, CONFIG, SEED);
    expect(replay.engineRevision).toBe('4.6.13');

    const liveActions = {
      p1Action: { type: 'move', data: jawLock, user: attacker, playerNum: 1 } as Action,
      p2Action: { type: 'move', data: control, user: target, playerNum: 2 } as Action,
    };
    const live = runCoordinatorTurn({
      seed: SEED,
      initialState: liveState,
      ...liveActions,
      config: CONFIG,
    });

    expect(live.finalState.currentPokemon1!.statusEffects['cant-escape']).toMatchObject({
      turns: -1,
      isVolatile: true,
      sourceMoveName: 'jaw-lock',
    });
    expect(live.finalState.currentPokemon2!.statusEffects['cant-escape']).toMatchObject({
      turns: -1,
      isVolatile: true,
      sourceMoveName: 'jaw-lock',
    });
    expect(live.finalState.currentPokemon2!.hp).toBeLessThan(300);

    const withCheckpoint = appendReplayCheckpoint(replay, 1, live.finalState);
    expect(() => assertReplayCheckpoint(withCheckpoint, 1, live.finalState)).not.toThrow();

    const replayState = createBattleState([attacker], [target], {
      prngState: createBattlePRNGState(SEED),
    });
    const p1Event: BattleReplayEvent = {
      turn: 1,
      actionType: 'move',
      actorId: 1,
      actorInstanceId: attacker.instanceId,
      moveId: 'jaw-lock',
    };
    const p2Event: BattleReplayEvent = {
      turn: 1,
      actionType: 'move',
      actorId: 2,
      actorInstanceId: target.instanceId,
      moveId: 'golpe-de-controle',
    };
    const p1Action = buildReplayTurnAction(replayState, p1Event, 1, 1);
    const p2Action = buildReplayTurnAction(replayState, p2Event, 2, 1);
    expect(p1Action).toBeDefined();
    expect(p2Action).toBeDefined();

    const replayed = runCoordinatorTurn({
      seed: SEED,
      initialState: replayState,
      p1Action,
      p2Action,
      config: CONFIG,
    });

    const checkpoint = withCheckpoint.checkpoints!.find(entry => entry.turn === 1)!;
    expect(hashBattleReplayState(replayed.finalState)).toBe(checkpoint.stateHash);
    expect(replayed.randomDraws).toBe(checkpoint.prngState.cursor);
    expect(replayed.finalState.currentPokemon1!.statusEffects['cant-escape']).toMatchObject({
      sourceMoveName: 'jaw-lock',
    });
  });

  it('a nova revisão não tolera divergência real', () => {
    const { jawLock, control, attacker, target } = buildTeams();
    const liveState = createBattleState([attacker], [target], {
      prngState: createBattlePRNGState(SEED),
    });
    const replay = createBattleReplay(liveState, CONFIG, SEED);
    const live = runCoordinatorTurn({
      seed: SEED,
      initialState: liveState,
      p1Action: { type: 'move', data: jawLock, user: attacker, playerNum: 1 } as Action,
      p2Action: { type: 'move', data: control, user: target, playerNum: 2 } as Action,
      config: CONFIG,
    });
    const withCheckpoint = appendReplayCheckpoint(replay, 1, live.finalState);
    const tampered = structuredClone(live.finalState);
    tampered.team1[0].hp -= 1;

    expect(() => assertReplayCheckpoint(withCheckpoint, 1, tampered))
      .toThrow(/Divergência de replay no turno 1/);
  });
});