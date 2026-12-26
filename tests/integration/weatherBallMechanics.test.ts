import { describe, expect, it } from 'vitest';
import {
  controlMove,
  fire100Move,
  runWeatherBallTurn,
  water100Move,
  weatherBallMove,
  WEATHER_BALL_SEED,
  makeWeatherBallTarget,
  makeWeatherBallUser,
} from './weatherBall.helpers';
import { createBattleState } from '../factories';
import { createBattleConfig, runCoordinatorTurn } from './coordinator.helpers';
import { createBattlePRNGState } from '../../utils/prng';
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

// Bola Climática (Weather Ball) — matriz oficial completa.
// sem clima: Normal/50 · sol: Fogo/100 · chuva: Água/100 · areia: Pedra/100
// neve/granizo: Gelo/100 · Air Lock/Cloud Nine: Normal/50 (clima suspenso).
// Boost de clima por tipo e STAB continuam valendo por cima do poder dobrado.
// As comparações são relativas: o golpe de controle tem o MESMO usuário,
// alvo, clima e seed do cenário — nunca dano residual/HP final.

describe('Bola Climática — tipo e poder por clima', () => {
  it('sem clima: Normal 50 (dano igual ao controle Normal 50)', () => {
    const ball = runWeatherBallTurn('none');
    const control = runWeatherBallTurn('none', { move: controlMove() as never });
    expect(ball.damage).toBeGreaterThan(0);
    expect(ball.damage).toBe(control.damage);
    expect(ball.logs.some((message) => message.includes('dobrou de força'))).toBe(false);
  });

  it('sol: igual a um golpe Fogo 100 de controle no mesmo sol (poder 100 + boost de Fogo)', () => {
    const ball = runWeatherBallTurn('sun');
    const fire = runWeatherBallTurn('sun', { move: fire100Move() as never });
    expect(ball.damage).toBe(fire.damage);
    expect(ball.damage).toBeGreaterThan(0);
    expect(ball.logs.some((message) => message.includes('dobrou de força'))).toBe(true);
  });

  it('chuva: igual a um golpe Água 100 de controle na mesma chuva (poder 100 + boost de Água)', () => {
    const ball = runWeatherBallTurn('rain');
    const water = runWeatherBallTurn('rain', { move: water100Move() as never });
    expect(ball.damage).toBe(water.damage);
    expect(ball.logs.some((message) => message.includes('dobrou de força'))).toBe(true);
  });

  it('areia: Pedra 100 — aproximadamente o dobro do controle Normal 50 (dano direto, sem residual)', () => {
    const ball = runWeatherBallTurn('sand');
    const control = runWeatherBallTurn('sand', { move: controlMove() as never });
    expect(ball.damage).toBeGreaterThan(control.damage);
    expect(ball.damage).toBeGreaterThanOrEqual(Math.round(control.damage * 1.8));
    expect(ball.damage).toBeLessThanOrEqual(control.damage * 2 + 2);
  });

  it('neve: Gelo 100 resistido por Fogo — dano direto próximo ao controle Normal 50', () => {
    const ball = runWeatherBallTurn('snow');
    const control = runWeatherBallTurn('snow', { move: controlMove() as never });
    expect(ball.damage).toBeGreaterThan(0);
    expect(Math.abs(ball.damage - control.damage)).toBeLessThanOrEqual(2);
  });

  it('granizo legado: mesmo dano direto da neve', () => {
    const ballHail = runWeatherBallTurn('hail');
    const ballSnow = runWeatherBallTurn('snow');
    expect(ballHail.damage).toBe(ballSnow.damage);
  });

  it('Air Lock do oponente suspende tipo e poder: sol vira Normal 50', () => {
    const ball = runWeatherBallTurn('sun', {
      targetOverrides: { ability: 'air-lock', types: ['normal'] },
    });
    const control = runWeatherBallTurn('sun', {
      move: controlMove() as never,
      targetOverrides: { ability: 'air-lock', types: ['normal'] },
    });
    expect(ball.damage).toBe(control.damage);
    expect(ball.logs.some((message) => message.includes('dobrou de força'))).toBe(false);
  });

  it('Cloud Nine do próprio usuário também suspende (Normal 50 sob sol, mesmo STAB do controle)', () => {
    const overrides = {
      userOverrides: { ability: 'cloud-nine', types: ['normal'] as string[] },
      targetOverrides: { types: ['normal'] as string[] },
    };
    const ball = runWeatherBallTurn('sun', overrides);
    const control = runWeatherBallTurn('sun', { ...overrides, move: controlMove() as never });
    expect(ball.damage).toBe(control.damage);
    expect(ball.logs.some((message) => message.includes('dobrou de força'))).toBe(false);
  });

  it('sem ser Castform: qualquer usuário recebe tipo/poder do clima (igual ao golpe fixo do tipo)', () => {
    const userOverrides = {
      id: 9999,
      name: 'Climatizador',
      speciesId: 'custommon',
      ability: 'synchronize',
      types: ['normal'] as string[],
    };
    const targetOverrides = { types: ['normal'] as string[] };
    const ball = runWeatherBallTurn('rain', { userOverrides, targetOverrides });
    const water = runWeatherBallTurn('rain', { userOverrides, targetOverrides, move: water100Move() as never });
    expect(ball.damage).toBe(water.damage);
    expect(ball.damage).toBeGreaterThan(0);
  });

  it('captura do usuário: Castform Ensolarada sob Sol Forte usa Bola Climática Fogo 100', () => {
    const ball = runWeatherBallTurn('sun');
    const fire = runWeatherBallTurn('sun', { move: fire100Move() as never });
    expect(ball.logs.some((message) => message.includes('Bola Climática'))).toBe(true);
    expect(ball.damage).toBe(fire.damage);
  });
});

describe('4.6.10 revisão semântica do replay — Bola Climática', () => {
  const CONFIG = createBattleConfig({
    weatherEnabled: true,
    terrainEnabled: false,
    itemsEnabled: false,
    terastallizationEnabled: false,
    forceAccuracyOutcome: 'hit',
    fixedRoll: 92.5,
  });

  it('avança a revisão do motor sem mudar o formato', () => {
    expect(REPLAY_ENGINE_REVISION).toBe('4.6.10');
    expect(REPLAY_FORMAT_VERSION).toBe(1);
  });

  it('reproduz estado final, hash e cursores idênticos sob sol', () => {
    const user = makeWeatherBallUser();
    const target = makeWeatherBallTarget();
    const liveState = createBattleState([user], [target], {
      weather: 'sun',
      weatherTurns: 4,
      prngState: createBattlePRNGState(WEATHER_BALL_SEED),
    });
    const replay = createBattleReplay(liveState, CONFIG, WEATHER_BALL_SEED);
    expect(replay.engineRevision).toBe('4.6.10');

    const ball = weatherBallMove();
    const live = runCoordinatorTurn({
      seed: WEATHER_BALL_SEED,
      initialState: liveState,
      p1Action: { type: 'move', data: ball, user, playerNum: 1 } as Action,
      p2Action: { type: 'move', data: target.moves[0], user: target, playerNum: 2 } as Action,
      config: CONFIG,
    });

    const withCheckpoint = appendReplayCheckpoint(replay, 1, live.finalState);
    expect(() => assertReplayCheckpoint(withCheckpoint, 1, live.finalState)).not.toThrow();

    const replayState = createBattleState([user], [target], {
      weather: 'sun',
      weatherTurns: 4,
      prngState: createBattlePRNGState(WEATHER_BALL_SEED),
    });
    const p1Event: BattleReplayEvent = {
      turn: 1,
      actionType: 'move',
      actorId: 1,
      actorInstanceId: user.instanceId,
      moveId: 'weather-ball',
    };
    const p2Event: BattleReplayEvent = {
      turn: 1,
      actionType: 'move',
      actorId: 2,
      actorInstanceId: target.instanceId,
      moveId: 'tackle',
    };
    const p1Action = buildReplayTurnAction(replayState, p1Event, 1, 1);
    const p2Action = buildReplayTurnAction(replayState, p2Event, 2, 1);
    expect(p1Action).toBeDefined();
    expect(p2Action).toBeDefined();

    const replayed = runCoordinatorTurn({
      seed: WEATHER_BALL_SEED,
      initialState: replayState,
      p1Action,
      p2Action,
      config: CONFIG,
    });

    const checkpoint = withCheckpoint.checkpoints!.find((entry) => entry.turn === 1)!;
    expect(hashBattleReplayState(replayed.finalState)).toBe(checkpoint.stateHash);
    expect(replayed.randomDraws).toBe(checkpoint.prngState.cursor);
  });

  it('a nova revisão não tolera divergência real', () => {
    const user = makeWeatherBallUser();
    const target = makeWeatherBallTarget();
    const liveState = createBattleState([user], [target], {
      weather: 'sun',
      weatherTurns: 4,
      prngState: createBattlePRNGState(WEATHER_BALL_SEED),
    });
    const replay = createBattleReplay(liveState, CONFIG, WEATHER_BALL_SEED);
    const ball = weatherBallMove();
    const live = runCoordinatorTurn({
      seed: WEATHER_BALL_SEED,
      initialState: liveState,
      p1Action: { type: 'move', data: ball, user, playerNum: 1 } as Action,
      p2Action: { type: 'move', data: target.moves[0], user: target, playerNum: 2 } as Action,
      config: CONFIG,
    });
    const withCheckpoint = appendReplayCheckpoint(replay, 1, live.finalState);
    const tampered = structuredClone(live.finalState);
    tampered.team2[0].hp -= 1;

    expect(() => assertReplayCheckpoint(withCheckpoint, 1, tampered)).toThrow(/Divergência de replay no turno 1/);
  });

  it('hash independe só do nome exibido; HP pós-turno entra', () => {
    const user = makeWeatherBallUser();
    const target = makeWeatherBallTarget();
    const state = createBattleState([user], [target], { weather: 'sun', weatherTurns: 4 });
    const renamed = structuredClone(state);
    renamed.team1[0].name = 'Outro Nome';
    renamed.currentPokemon1!.name = 'Outro Nome';
    expect(hashBattleReplayState(renamed)).toBe(hashBattleReplayState(state));
  });
});
