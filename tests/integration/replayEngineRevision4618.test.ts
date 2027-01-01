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
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// 4.6.15 — Última Homenagem: o contador de desmaios por lado entra no estado (renomeado na 4.6.16 para o Truque de Poder
// e na 4.6.18 para o Remédio Curioso)
// da batalha (hash/checkpoint), sem mudar o formato do arquivo (versão 1).
// Replays antigos reproduzem igual quando nenhum desmaio foi contado
// (contador 0 não altera a canonicalização); replays com o golpe podem
// divergir de forma real, sem tolerância que a esconda.

const SEED = 461501;
const CONFIG = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
  itemsEnabled: false,
});

const buildTeams = () => {
  const lastRespects = createMove({
    name: 'last-respects',
    displayName: 'Última Homenagem',
    type: 'ghost',
    power: 50,
    accuracy: 100,
    isStatus: false,
    damageClass: 'physical',
    priority: 0,
    uses: 10,
    maxUses: 10,
    pp: 10,
  });
  const splash = createMove({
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
  const user = createPokemon({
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
    moves: [lastRespects],
  });
  const target = createPokemon({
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
    moves: [splash],
  });
  return { lastRespects, splash, user, target };
};

describe('4.6.15/4.6.16/4.6.18 revisão semântica do replay — Última Homenagem, Truque de Poder e Remédio Curioso', () => {
  it('avança a revisão do motor sem mudar o formato', () => {
    expect(REPLAY_ENGINE_REVISION).toBe('4.6.18');
    expect(REPLAY_FORMAT_VERSION).toBe(1);
  });

  it('contador fora da canonicalização: hash igual com 0 ou 2 desmaios (reconstruído dos eventos na reprodução)', () => {
    const { user, target } = buildTeams();
    const zero = createBattleState([user], [target], { prngState: createBattlePRNGState(SEED) });
    const two = createBattleState(
      structuredClone([user]),
      structuredClone([target]),
      { prngState: createBattlePRNGState(SEED), p1FaintCount: 2 },
    );
    expect(hashBattleReplayState(two)).toBe(hashBattleReplayState(zero));
  });

  it('reproduz hash/cursor idênticos ao vivo com Última Homenagem após desmaios', () => {
    const { lastRespects, splash, user, target } = buildTeams();
    const liveState = createBattleState([user], [target], {
      prngState: createBattlePRNGState(SEED),
      p1FaintCount: 2,
    });
    const replay = createBattleReplay(liveState, CONFIG, SEED);
    expect(replay.engineRevision).toBe('4.6.18');

    const live = runCoordinatorTurn({
      seed: SEED,
      initialState: liveState,
      p1Action: { type: 'move', data: lastRespects, user, playerNum: 1 } as Action,
      p2Action: { type: 'move', data: splash, user: target, playerNum: 2 } as Action,
      config: CONFIG,
    });

    const withCheckpoint = appendReplayCheckpoint(replay, 1, live.finalState);
    expect(() => assertReplayCheckpoint(withCheckpoint, 1, live.finalState)).not.toThrow();

    // Reprodução pelos eventos gravados chega ao mesmo estado/hash.
    const events: BattleReplayEvent[] = [
      { turn: 1, actionType: 'move', actorId: 1, actorInstanceId: user.instanceId, moveId: 'last-respects' },
      { turn: 1, actionType: 'move', actorId: 2, actorInstanceId: target.instanceId, moveId: 'splash' },
    ];
    const replayState = createBattleState(
      structuredClone([user]),
      structuredClone([target]),
      { prngState: createBattlePRNGState(SEED), p1FaintCount: 2 },
    );
    // As instâncias precisam coincidir com as do estado inicial gravado.
    replayState.team1[0].instanceId = user.instanceId;
    replayState.team2[0].instanceId = target.instanceId;
    replayState.currentPokemon1 = replayState.team1[0];
    replayState.currentPokemon2 = replayState.team2[0];
    const p1 = buildReplayTurnAction(replayState, events[0], 1, 1);
    const p2 = buildReplayTurnAction(replayState, events[1], 2, 1);
    const reproduced = runCoordinatorTurn({
      seed: SEED,
      initialState: replayState,
      p1Action: p1 ?? undefined,
      p2Action: p2 ?? undefined,
      config: CONFIG,
    });
    expect(reproduced.finalState.currentPokemon2?.hp).toBe(live.finalState.currentPokemon2?.hp);
    expect(hashBattleReplayState(reproduced.finalState)).toBe(hashBattleReplayState(live.finalState));
    expect(reproduced.finalState.prngState).toEqual(live.finalState.prngState);
    expect(() => assertReplayCheckpoint(withCheckpoint, 1, reproduced.finalState)).not.toThrow();
  });
});
