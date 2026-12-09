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
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, runCoordinatorTurn } from './coordinator.helpers';

// 4.6.6 — Frenesi (Berserk) passou a alterar o resultado pelo pipeline público: golpe de dano
// que reduz o HP do portador a metade ou menos aumenta o Atq. Especial em um estágio.
// A revisão semântica registra a mudança de regra; replays antigos podem divergir e a
// divergência continua sendo reportada como real.
// formatVersion permanece 1: o formato do arquivo não mudou.

const SEED = 466131;

const CONFIG = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
  itemsEnabled: false,
});

const buildTeams = () => {
  const lightOfRuin = createMove({
    name: 'light-of-ruin',
    displayName: 'Luz da Ruína',
    type: 'fairy',
    power: 140,
    accuracy: 100,
    isStatus: false,
    damageClass: 'special',
    uses: 5,
    maxUses: 5,
    pp: 5,
    recoilType: 'damage',
    recoilValue: 0.5,
    effect: { status: 'recoil', chance: 100 },
  });
  const control = createMove({
    name: 'golpe-de-controle',
    displayName: 'Golpe de Controle',
    type: 'normal',
    power: 40,
    accuracy: 100,
    damageClass: 'physical',
    uses: 10,
    maxUses: 10,
  });
  const attacker = createPokemon({
    id: 669,
    name: 'Floette Eterna',
    ability: 'synchronize',
    types: ['fairy'],
    hp: 400,
    maxHP: 400,
    spAttackStat: 150,
    spDefenseStat: 80,
    defenseStat: 80,
    speedStat: 120,
    moves: [lightOfRuin],
  });
  const target = createPokemon({
    id: 670,
    name: 'Alvo',
    ability: 'synchronize',
    types: ['grass'],
    hp: 500,
    maxHP: 500,
    attackStat: 80,
    defenseStat: 80,
    spDefenseStat: 80,
    speedStat: 60,
    moves: [control],
  });

  return { lightOfRuin, control, attacker, target };
};

describe('4.6.6 revisão semântica do replay', () => {
  it('avança a revisão do motor sem mudar o formato', () => {
    expect(REPLAY_ENGINE_REVISION).toBe('4.6.6');
    expect(REPLAY_FORMAT_VERSION).toBe(1);
  });

  it('reproduz estado final, hash e cursores idênticos com Light of Ruin', () => {
    const { lightOfRuin, control, attacker, target } = buildTeams();

    const liveState = createBattleState([attacker], [target], {
      prngState: createBattlePRNGState(SEED),
    });
    const replay = createBattleReplay(liveState, CONFIG, SEED);
    expect(replay.engineRevision).toBe('4.6.6');

    const liveActions = {
      p1Action: { type: 'move', data: lightOfRuin, user: attacker, playerNum: 1 } as Action,
      p2Action: { type: 'move', data: control, user: target, playerNum: 2 } as Action,
    };
    const live = runCoordinatorTurn({
      seed: SEED,
      initialState: liveState,
      ...liveActions,
      config: CONFIG,
    });

    expect(live.finalState.currentPokemon2!.hp).toBeLessThan(500);
    expect(live.finalState.currentPokemon1!.hp).toBeLessThan(400);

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
      moveId: 'light-of-ruin',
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
  });

  it('a nova revisão não tolera divergência real', () => {
    const { lightOfRuin, control, attacker, target } = buildTeams();
    const liveState = createBattleState([attacker], [target], {
      prngState: createBattlePRNGState(SEED),
    });
    const replay = createBattleReplay(liveState, CONFIG, SEED);
    const live = runCoordinatorTurn({
      seed: SEED,
      initialState: liveState,
      p1Action: { type: 'move', data: lightOfRuin, user: attacker, playerNum: 1 } as Action,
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