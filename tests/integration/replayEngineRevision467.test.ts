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

// 4.6.7 — Shelter passou a alterar o resultado pelo caminho público de status: o golpe
// eleva a Defesa do usuário em 2 estágios (magnitude da lista de statChanges), então o
// dano recebido depois muda e os checkpoints de batalhas com Shelter são diferentes.
// A revisão semântica registra a mudança de regra; replays antigos podem divergir e a
// divergência continua sendo reportada como real.
// formatVersion permanece 1: o formato do arquivo não mudou.

const SEED = 467001;

const CONFIG = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
  itemsEnabled: false,
});

const buildTeams = () => {
  const shelter = createMove({
    name: 'shelter',
    displayName: 'Abrigo',
    type: 'steel',
    power: 0,
    accuracy: 100,
    isStatus: true,
    damageClass: 'status',
    priority: 0,
    uses: 10,
    maxUses: 10,
    pp: 10,
    effect: { status: 'defense-up', chance: 100 },
  });
  const control = createMove({
    name: 'golpe-de-controle',
    displayName: 'Golpe de Controle',
    type: 'fighting',
    power: 100,
    accuracy: 100,
    isStatus: false,
    damageClass: 'physical',
    uses: 10,
    maxUses: 10,
  });
  const attacker = createPokemon({
    id: 705,
    name: 'Goodra de Hisui',
    ability: 'synchronize',
    types: ['dragon', 'steel'],
    hp: 400,
    maxHP: 400,
    attackStat: 80,
    defenseStat: 100,
    spAttackStat: 110,
    spDefenseStat: 110,
    speedStat: 60,
    moves: [shelter],
  });
  const target = createPokemon({
    id: 212,
    name: 'Atacante',
    ability: 'synchronize',
    types: ['fighting'],
    hp: 300,
    maxHP: 300,
    attackStat: 200,
    defenseStat: 80,
    spDefenseStat: 80,
    speedStat: 100,
    moves: [control],
  });

  return { shelter, control, attacker, target };
};

describe('4.6.7 revisão semântica do replay', () => {
  it('avança a revisão do motor sem mudar o formato', () => {
    expect(REPLAY_ENGINE_REVISION).toBe('4.6.7');
    expect(REPLAY_FORMAT_VERSION).toBe(1);
  });

  it('reproduz estado final, hash e cursores idênticos com Shelter', () => {
    const { shelter, control, attacker, target } = buildTeams();

    const liveState = createBattleState([attacker], [target], {
      prngState: createBattlePRNGState(SEED),
    });
    const replay = createBattleReplay(liveState, CONFIG, SEED);
    expect(replay.engineRevision).toBe('4.6.7');

    const liveActions = {
      p1Action: { type: 'move', data: shelter, user: attacker, playerNum: 1 } as Action,
      p2Action: { type: 'move', data: control, user: target, playerNum: 2 } as Action,
    };
    const live = runCoordinatorTurn({
      seed: SEED,
      initialState: liveState,
      ...liveActions,
      config: CONFIG,
    });

    expect(live.finalState.currentPokemon1!.statStages.defense).toBe(2);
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
      moveId: 'shelter',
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
    expect(replayed.finalState.currentPokemon1!.statStages.defense).toBe(2);
  });

  it('a nova revisão não tolera divergência real', () => {
    const { shelter, control, attacker, target } = buildTeams();
    const liveState = createBattleState([attacker], [target], {
      prngState: createBattlePRNGState(SEED),
    });
    const replay = createBattleReplay(liveState, CONFIG, SEED);
    const live = runCoordinatorTurn({
      seed: SEED,
      initialState: liveState,
      p1Action: { type: 'move', data: shelter, user: attacker, playerNum: 1 } as Action,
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