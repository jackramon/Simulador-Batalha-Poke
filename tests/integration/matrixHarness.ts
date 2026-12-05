import { BattleCoordinator, type TurnStepResult } from '../../services/engine/coordinator';
import * as BattleEngine from '../../services/engine';
import * as Effects from '../../services/effectHandlers';
import {
  appendReplayCheckpoint,
  assertReplayCheckpoint,
  buildReplayForcedSwitchAction,
  buildReplayTurnAction,
  createBattleReplay,
  createBattleReplayEvent,
  hashBattleReplayState,
  normalizeReplayTeams,
  parseBattleReplay,
} from '../../services/replayLogic';
import { createBattlePRNGState } from '../../utils/prng';
import type {
  Action,
  BattleConfig,
  BattleReplay,
  BattleReplayEvent,
  BattleState,
  Pokemon,
} from '../../types';
import { createBattleState } from '../factories';

// ── Matriz de integração 4.6.3.3 ─────────────────────────────────────────
// Utilitários puros, sem rede e sem IA: gravam um replay a partir das decisões
// já tomadas em cada fluxo e o reproduzem do arquivo serializado, comparando
// checkpoints, hash de estado e cursor do PRNG. A reprodução nunca chama IA.

export interface MatrixTurnChoices {
  p1?: (state: BattleState) => Action | undefined;
  p2?: (state: BattleState) => Action | undefined;
  // Escolha externa quando o coordenador suspende em `switch-forced`
  // (U-turn, Baton Pass, Botão de Ejeção, Cartão Vermelho).
  chooseSwitch?: (step: TurnStepResult, state: BattleState) => Action | undefined;
  // Escolha externa após um desmaio (`faint-switch`), como a UI faz.
  chooseFaintSwitch?: (state: BattleState, player: 1 | 2) => Action | undefined;
}

export interface MatrixTurnResult {
  state: BattleState;
  // Estado canônico do checkpoint: passo `faint-switch` antes das trocas externas.
  checkpointState: BattleState;
  events: BattleReplayEvent[];
  /** Todos os logs produzidos no turno, na ordem (passos + trocas externas). */
  logs: BattleState['logs'];
}

const TURN_GUARD = 200;

const record = (
  events: BattleReplayEvent[],
  turn: number,
  action: Action,
  flags: { isForcedSwitch?: boolean; isBatonPass?: boolean } = {},
): void => {
  events.push(createBattleReplayEvent({
    turn,
    player: action.playerNum,
    type: action.type,
    data: action.data,
    user: action.user,
    shouldTerastallize: action.shouldTerastallize,
    shouldMegaEvolve: action.shouldMegaEvolve,
    isForcedSwitch: flags.isForcedSwitch,
    isBatonPass: flags.isBatonPass,
  }));
};

/** Executa um turno completo pelo coordenador público e devolve os eventos graváveis. */
export const playMatrixTurn = (
  initialState: BattleState,
  config: BattleConfig,
  choices: MatrixTurnChoices,
): MatrixTurnResult => {
  const turnNumber = initialState.turn;
  const events: BattleReplayEvent[] = [];
  let current = initialState;
  let checkpointState: BattleState | undefined;

  const p1Action = choices.p1?.(current);
  const p2Action = choices.p2?.(current);
  // As decisões principais são gravadas na ordem dos jogadores, como o app faz
  // durante a batalha ao vivo: sem isso o replay não teria eventos para
  // reconstruir o turno e a reprodução ficaria vazia.
  if (p1Action) record(events, turnNumber, p1Action);
  if (p2Action) record(events, turnNumber, p2Action);

  const generator = BattleCoordinator.runTurn(current, p1Action, p2Action, config);

  let next = generator.next();
  let guard = 0;
  // O passo `faint-switch` chega com logs vazios: os logs do passo anterior
  // (com o desmaio) são preservados para o checkpoint canônico.
  let accumulatedLogs: BattleState['logs'] = [];
  while (next.done !== true) {
    guard += 1;
    if (guard > TURN_GUARD) throw new Error('Turno da matriz não concluiu no limite de passos');

    const step: TurnStepResult = next.value;
    current = step.state;
    if (step.logs.length > 0) accumulatedLogs = [...accumulatedLogs, ...step.logs];

    if (step.phase === 'switch-forced') {
      const prompt = step.switchPrompt!;
      const action = choices.chooseSwitch?.(step, current);
      if (action) {
        record(events, turnNumber, action, {
          isForcedSwitch: !prompt.isBatonPass,
          isBatonPass: prompt.isBatonPass,
        });
      }
      next = generator.next(action);
      continue;
    }

    if (step.phase === 'faint-switch') {
      // O checkpoint é o passo anterior a qualquer troca externa pós-desmaio.
      // Os logs do passo em si são vazios; acumulamos os do passo anterior
      // (que carrega o log de desmaio) para o estado espelhar o estado vivo.
      checkpointState = structuredClone({ ...current, logs: accumulatedLogs });
      ([1, 2] as const).forEach((player) => {
        const active = player === 1 ? current.currentPokemon1 : current.currentPokemon2;
        if (!active?.isFainted) return;
        const team = player === 1 ? current.team1 : current.team2;
        if (team.every(pokemon => pokemon.isFainted)) return;
        const action = choices.chooseFaintSwitch?.(current, player);
        if (!action) return;
        record(events, turnNumber, action, { isForcedSwitch: true });
        const result = BattleEngine.performSwitch(current, action.data, player, config.weatherEnabled);
        // Logs da troca externa (hazard de entrada, mensagens de troca) também
        // entram no histórico do turno, como na UI.
        accumulatedLogs = [...accumulatedLogs, ...result.logs];
        current = result.newState;
      });
    }

    next = generator.next();
  }

  return { state: current, checkpointState: checkpointState ?? current, events, logs: accumulatedLogs };
};

export interface MatrixTurnRecord {
  turn: number;
  hash: string;
  cursor: number;
}

export interface MatrixBattleResult {
  /** Replay exportado (eventos + checkpoints), como o app grava. */
  replay: BattleReplay;
  /** Estado ao fim de cada turno executado ao vivo. */
  liveStates: BattleState[];
  live: MatrixTurnRecord[];
  /** Estado ao fim de cada turno reproduzido do arquivo serializado. */
  replayed: MatrixTurnRecord[];
  reproducedStates: BattleState[];
}

export interface MatrixBattleOptions {
  seed: number;
  /** Recria o estado inicial determinístico (times, inventários e campo). */
  buildState: () => BattleState;
  config: BattleConfig;
  turns: MatrixTurnChoices[];
}

const hydrateReplayState = (replay: BattleReplay): BattleState => {
  const teams = normalizeReplayTeams(replay.initialState);
  return createBattleState(teams.team1, teams.team2, {
    p1Inventory: replay.initialState.p1Inventory,
    p2Inventory: replay.initialState.p2Inventory,
    prngState: createBattlePRNGState(replay.seed),
  });
};

/** Executa a sequência de turnos, grava o replay e o reproduz do JSON exportado. */
export const runMatrixBattle = (options: MatrixBattleOptions): MatrixBattleResult => {
  const { seed, buildState, config, turns } = options;
  let state = buildState();
  // Ordem idêntica a de useBattleState.startBattle: o replay inicial (checkpoint
  // do turno 0) é criado com o estado pré-hidratação e só depois as habilidades
  // de entrada consomem o PRNG. Sem isso, o ao vivo e a reprodução divergem.
  const baseReplay = createBattleReplay(state, config, seed);
  // O app hidrata as habilidades de entrada antes do turno 1; aqui o fixture usa
  // habilidades sem sorteio na entrada, então o cursor permanece igual e a
  // reprodução pode partir do mesmo checkpoint 0 sem draw extra.
  const liveStates: BattleState[] = [];
  const live: MatrixTurnRecord[] = [];
  const recordedEvents: BattleReplayEvent[] = [];
  let replay = baseReplay;

  for (const choices of turns) {
    const turnNumber = state.turn;
    const result = playMatrixTurn(state, config, choices);
    state = result.state;
    liveStates.push(state);
    recordedEvents.push(...result.events);
    replay = appendReplayCheckpoint(replay, turnNumber, result.checkpointState);
    live.push({
      turn: turnNumber,
      hash: hashBattleReplayState(result.checkpointState),
      cursor: result.checkpointState.prngState!.cursor,
    });
  }

  const replayWithEvents: BattleReplay = { ...replay, events: recordedEvents };

  // ── Reprodução: somente seed, checkpoints e eventos gravados ────────────
  const serialized = parseBattleReplay(JSON.parse(JSON.stringify(replayWithEvents))).replay;
  let reproduced = hydrateReplayState(serialized);
  const initialCheckpoint = assertReplayCheckpoint(serialized, 0, reproduced);
  if (initialCheckpoint) throw new Error(initialCheckpoint);
  // Espelha o caminho ao vivo deste harness: sem habilidade de entrada com
  // sorteio no fixture, o cursor inicial já é o do checkpoint 0.

  const turnNumbers = Array.from(new Set(serialized.events.map(event => event.turn)))
    .sort((left, right) => left - right);
  const replayed: MatrixTurnRecord[] = [];
  const reproducedStates: BattleState[] = [];

  for (const turn of turnNumbers) {
    const turnEvents = serialized.events.filter(event => event.turn === turn);
    const p1Event = turnEvents.find(event => event.actorId === 1 && !event.isForcedSwitch && !event.isBatonPass);
    const p2Event = turnEvents.find(event => event.actorId === 2 && !event.isForcedSwitch && !event.isBatonPass);
    if (!p1Event && !p2Event) continue;

    const stateBeforeTurn = structuredClone(reproduced);
    const generator = BattleCoordinator.runTurn(
      reproduced,
      buildReplayTurnAction(reproduced, p1Event, 1, turn),
      buildReplayTurnAction(reproduced, p2Event, 2, turn),
      config,
    );
    let result = generator.next();
    let guard = 0;
    let verificationState: BattleState | undefined;

    while (result.done !== true) {
      guard += 1;
      if (guard > TURN_GUARD) throw new Error('Reprodução da matriz não concluiu no limite de passos');

      const step: TurnStepResult = result.value;
      reproduced = step.state;

      if (step.phase === 'switch-forced') {
        const player = step.switchPrompt!.player;
        const forcedEvent = turnEvents.find(event => event.actorId === player && (event.isForcedSwitch || event.isBatonPass));
        result = generator.next(buildReplayForcedSwitchAction(reproduced, forcedEvent, player, turn));
        continue;
      }

      if (step.phase === 'faint-switch') {
        verificationState = structuredClone(reproduced);
        ([1, 2] as const).forEach((player) => {
          const active = player === 1 ? reproduced.currentPokemon1 : reproduced.currentPokemon2;
          if (!active?.isFainted) return;
          const forcedEvent = turnEvents.find(event => event.actorId === player && event.isForcedSwitch);
          if (!forcedEvent) return;
          const action = buildReplayForcedSwitchAction(reproduced, forcedEvent, player, turn);
          const switchResult = BattleEngine.performSwitch(reproduced, action.data, player, config.weatherEnabled);
          reproduced = switchResult.newState;
        });
      }

      result = generator.next();
    }

    const verified = verificationState ?? reproduced;
    const warning = assertReplayCheckpoint(serialized, turn, verified, stateBeforeTurn);
    if (warning) throw new Error(warning);
    reproducedStates.push(verified);
    replayed.push({
      turn,
      hash: hashBattleReplayState(verified),
      cursor: verified.prngState!.cursor,
    });
  }

  return { replay: replayWithEvents, liveStates, live, replayed, reproducedStates };
};

/** Reserva determinística para trocas pós-desmaio, sem sorteio. */
export const firstLivingReserve = (state: BattleState, player: 1 | 2): Pokemon | undefined => {
  const team = player === 1 ? state.team1 : state.team2;
  return team.find(pokemon => !pokemon.isFainted && pokemon !== (player === 1 ? state.currentPokemon1 : state.currentPokemon2));
};

// ── Ações da matriz ────────────────────────────────────────────────────────
// Seguem o caminho real de `handlePlayerAction` (useTurnManager:133): NENHUMA
// ação define `tieBreaker`. O preenchimento fica com o coordenador, que sorteia
// um valor por ação — e é exatamente esse sorteio que o replay precisa reproduzir
// com o mesmo cursor. Definir o desempate aqui faria o ao vivo consumir menos
// draws que a reprodução e criaria divergência artificial de PRNG.
export const matrixMoveAction = (user: Pokemon, move: Pokemon['moves'][number], playerNum: 1 | 2): Action => ({
  type: 'move',
  data: move,
  user,
  playerNum,
  priority: move.priority ?? 0,
});

export const matrixSwitchAction = (user: Pokemon, target: Pokemon, playerNum: 1 | 2): Action => ({
  type: 'switch',
  data: target,
  user,
  playerNum,
  priority: 6,
});

export const matrixItemAction = (
  user: Pokemon,
  itemId: string,
  targetInstanceId: string,
  playerNum: 1 | 2,
): Action => ({
  type: 'item',
  data: { itemId, targetId: user.id, targetInstanceId, isGive: false },
  user,
  playerNum,
  priority: 6,
});