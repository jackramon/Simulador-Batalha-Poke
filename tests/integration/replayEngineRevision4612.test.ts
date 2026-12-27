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
import { makeCastform, makeDummy } from '../abilities/castformForecast.helpers';

// 4.6.9 — Castform passa a ter forma canônica completa (nome, tipo e
// sprites) por clima, com reversão ao sair/suprimir. O estado mecânico
// pós-turno muda (types/backSpriteUrl/pixelSpriteUrl entram no hash) e a
// revisão semântica sobe; formatVersion permanece 1.

const SEED = 469001;

const CONFIG = createBattleConfig({
  weatherEnabled: true,
  terrainEnabled: false,
  itemsEnabled: false,
  terastallizationEnabled: true,
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
});

const buildTeams = () => {
  const rainDance = createMove({
    name: 'rain-dance',
    displayName: 'Dança da Chuva',
    type: 'water',
    power: 0,
    accuracy: 100,
    isStatus: true,
    damageClass: 'status',
    priority: 0,
    uses: 5,
    maxUses: 5,
    effect: { status: 'weather', chance: 100 },
  });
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
  const castform = makeCastform({
    moves: [rainDance, tackle],
    teraType: 'fire',
  });
  const target = makeDummy({
    id: 260,
    name: 'Blaziken',
    types: ['fire', 'fighting'],
    hp: 300,
    maxHP: 300,
    moves: [
      createMove({
        name: 'flare-blitz',
        displayName: 'Explosão Ígnea',
        type: 'fire',
        power: 100,
        accuracy: 100,
        isStatus: false,
        damageClass: 'physical',
        uses: 15,
        maxUses: 15,
      }),
    ],
  });
  return { rainDance, tackle, castform, target };
};

describe('4.6.9 revisão semântica do replay — Castform', () => {
  it('avança a revisão do motor sem mudar o formato', () => {
    expect(REPLAY_ENGINE_REVISION).toBe('4.6.12');
    expect(REPLAY_FORMAT_VERSION).toBe(1);
  });

  it('reproduz estado final, hash e cursores idênticos com Dança da Chuva', () => {
    const { rainDance, castform, target } = buildTeams();
    const liveState = createBattleState([castform], [target], {
      prngState: createBattlePRNGState(SEED),
    });
    const replay = createBattleReplay(liveState, CONFIG, SEED);
    expect(replay.engineRevision).toBe('4.6.12');

    const liveActions = {
      p1Action: {
        type: 'move',
        data: rainDance,
        user: castform,
        playerNum: 1,
      } as Action,
      p2Action: {
        type: 'move',
        data: target.moves[0],
        user: target,
        playerNum: 2,
      } as Action,
    };
    const live = runCoordinatorTurn({ seed: SEED, initialState: liveState, ...liveActions, config: CONFIG });

    expect(live.finalState.weather).toBe('rain');
    expect(live.finalState.currentPokemon1!.types).toEqual(['water']);
    expect(live.finalState.currentPokemon1!.name).toBe('Castform Forma Chuvosa');
    expect(live.finalState.currentPokemon1!.backSpriteUrl).toContain('10014');

    const withCheckpoint = appendReplayCheckpoint(replay, 1, live.finalState);
    expect(() => assertReplayCheckpoint(withCheckpoint, 1, live.finalState)).not.toThrow();

    const replayState = createBattleState([castform], [target], {
      prngState: createBattlePRNGState(SEED),
    });
    const p1Event: BattleReplayEvent = {
      turn: 1,
      actionType: 'move',
      actorId: 1,
      actorInstanceId: castform.instanceId,
      moveId: 'rain-dance',
    };
    const p2Event: BattleReplayEvent = {
      turn: 1,
      actionType: 'move',
      actorId: 2,
      actorInstanceId: target.instanceId,
      moveId: 'flare-blitz',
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

    const checkpoint = withCheckpoint.checkpoints!.find((entry) => entry.turn === 1)!;
    expect(hashBattleReplayState(replayed.finalState)).toBe(checkpoint.stateHash);
    expect(replayed.randomDraws).toBe(checkpoint.prngState.cursor);
    expect(replayed.finalState.currentPokemon1!.name).toBe('Castform Forma Chuvosa');
  });

  it('a nova revisão não tolera divergência real', () => {
    const { rainDance, castform, target } = buildTeams();
    const liveState = createBattleState([castform], [target], {
      prngState: createBattlePRNGState(SEED),
    });
    const replay = createBattleReplay(liveState, CONFIG, SEED);
    const live = runCoordinatorTurn({
      seed: SEED,
      initialState: liveState,
      p1Action: { type: 'move', data: rainDance, user: castform, playerNum: 1 } as Action,
      p2Action: { type: 'move', data: target.moves[0], user: target, playerNum: 2 } as Action,
      config: CONFIG,
    });
    const withCheckpoint = appendReplayCheckpoint(replay, 1, live.finalState);
    const tampered = structuredClone(live.finalState);
    tampered.team1[0].hp -= 1;

    expect(() => assertReplayCheckpoint(withCheckpoint, 1, tampered)).toThrow(/Divergência de replay no turno 1/);
  });

  it('hash ignora só o nome exibido; tipo/backSpriteUrl/pixelSpriteUrl entram', () => {
    const castform = makeCastform();
    const opponent = makeDummy({ id: 999, name: 'Oponente' });
    const base = createBattleState([castform], [opponent], { weather: 'rain', weatherTurns: 5 });
    const renamed = structuredClone(base);
    renamed.team1[0].name = 'Outro Nome';
    renamed.currentPokemon1!.name = 'Outro Nome';
    expect(hashBattleReplayState(renamed)).toBe(hashBattleReplayState(base));

    const retyped = structuredClone(base);
    retyped.team1[0].types = ['water'];
    expect(hashBattleReplayState(retyped)).not.toBe(hashBattleReplayState(base));
  });
});
