import React, { useState, useEffect, useRef, useCallback, useId } from 'react';
import { BattleReplay, BattleState, BattleReplayEvent, LogEntry } from '../types';
import { createBattlePRNGState } from '../utils/prng';
import { BattleCoordinator } from '../services/engine/coordinator';
import { TurnAnimator } from '../services/animation/turnAnimator';
import { PokemonCard } from './PokemonCard';
import { BattleHeader } from './BattleLayout';
import { restoreActivePokemonIdentity } from '../utils/pokemonIdentity';
import * as BattleEngine from '../services/engine';
import * as Effects from '../services/effectHandlers';
import { useDialogAccessibility } from '../hooks/useDialogAccessibility';
import { getMotionAwareDelay } from '../utils/motionPreference';
import {
    applyReplayCheckpointMegaProfiles,
    assertReplayCheckpoint,
    buildReplayForcedSwitchAction,
    buildReplayTurnAction,
    normalizeReplayTeams,
    parseBattleReplay,
    resolveReplaySwitchTarget,
} from '../services/replayLogic';

// ── Tipo das velocidades de reprodução ──────────────────────────────
//    Valores < 1 = mais lento; 1 = velocidade original dos delays
//    Inter-turn pause também é dividida pelo speed.
const SPEED_OPTIONS = [
    { label: '¼×', value: 0.25 },
    { label: '½×', value: 0.5  },
    { label: '1×', value: 1    },
    { label: '2×', value: 2    },
];
const DEFAULT_SPEED = 0.25; // ← Velocidade padrão mais lenta (CORREÇÃO #3)

// ── Delay entre turnos (além dos delays internos de cada step) ───────
const INTER_TURN_DELAY_MS = 1800; // pausa após cada turno antes do próximo

// ── Trava de transição do replay ─────────────────────────────────────
//    isAnimatingRef cobria somente o generator e era liberada antes da pausa
//    inter-turno e do incremento do índice. Nesse intervalo, Próximo/Reproduzir
//    podia reexecutar o mesmo currentTurnIndex, gravando logs e draws repetidos
//    e produzindo alerta falso de divergência. A transição passou a ser atômica:
//    a trava é verificada/adquirida de forma síncrona (antes de qualquer await) e
//    só é liberada quando o índice avança de fato ou quando a transição é
//    cancelada por Reiniciar, Voltar, novo upload ou desmontagem.
interface ReplayTransition {
    cancelled: boolean;
    /** Encerra a pausa inter-turno pendente, limpando o timer e liberando o await. */
    closePendingWait: (() => void) | null;
}

interface ReplayPlayerProps {
    onClose: () => void;
}

export default function ReplayPlayer({ onClose }: ReplayPlayerProps) {
    const titleId = useId();
    const dialogRef = useDialogAccessibility({ onCancel: onClose });
    const fileInputRef = useRef<HTMLInputElement>(null);
    const mountedRef = useRef(true);
    const uploadIdRef = useRef(0);
    const [replayData, setReplayData]           = useState<BattleReplay | null>(null);
    const [error, setError]                     = useState<string>('');
    const [compatibilityWarning, setCompatibilityWarning] = useState('');
    const [isPlaying, setIsPlaying]             = useState(false);
    const [currentTurnIndex, setCurrentTurnIndex] = useState(0);
    const [playbackSpeed, setPlaybackSpeed]     = useState(DEFAULT_SPEED);
    const [stateHistory, setStateHistory]       = useState<BattleState[]>([]);
    const [replayState, setReplayState]         = useState<BattleState | null>(null);

    // FIX #5 — acumulador persistente de logs (nunca reseta entre turnos)
    const accumulatedLogsRef = useRef<{ message: string; color: string }[]>([]);

    // FIX #4 — eventos do turno ATUAL para exibir ações dos jogadores
    const [currentTurnEvents, setCurrentTurnEvents] = useState<BattleReplayEvent[]>([]);

    // Avisos acumulados de compatibilidade (legado + checkpoints antigos sem integridade)
    const warningsRef = useRef<string[]>([]);
    const legacyWarningRef = useRef('');
    const addWarning = useCallback((warning: string | null) => {
        if (!warning || warningsRef.current.includes(warning)) return;
        warningsRef.current = [...warningsRef.current, warning];
        setCompatibilityWarning(warningsRef.current.join(' '));
    }, []);

    const stateRef        = useRef<BattleState | null>(null);
    const logContainerRef = useRef<HTMLDivElement>(null);

    // ── Transição em andamento (trava síncrona + token de cancelamento) ─
    const [isTransitioning, setIsTransitioning] = useState(false);
    const transitionRef = useRef<ReplayTransition | null>(null);

    /** Adquire a trava na mesma execução do clique: nenhum clique posterior passa. */
    const beginTransition = useCallback((): ReplayTransition => {
        const transition: ReplayTransition = { cancelled: false, closePendingWait: null };
        transitionRef.current = transition;
        setIsTransitioning(true);
        return transition;
    }, []);

    /** Invalida a transição ativa sem tocar em estado React (caminho de desmontagem). */
    const invalidateTransition = useCallback(() => {
        const transition = transitionRef.current;
        transitionRef.current = null;
        if (!transition) return;
        transition.cancelled = true;
        transition.closePendingWait?.();
    }, []);

    /** Cancela a transição ativa: nenhuma continuação tardia escreve estado. */
    const cancelTransition = useCallback(() => {
        if (!transitionRef.current) return;
        invalidateTransition();
        setIsTransitioning(false);
    }, [invalidateTransition]);

    /** Libera a trava apenas se a transição liberada ainda for a ativa. */
    const endTransition = useCallback((transition: ReplayTransition) => {
        if (transitionRef.current !== transition) return; // já cancelada
        transitionRef.current = null;
        transition.closePendingWait?.();
        setIsTransitioning(false);
    }, []);

    // Desmontagem: nenhuma continuação pendente pode escrever estado depois.
    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            uploadIdRef.current += 1;
            invalidateTransition();
        };
    }, [invalidateTransition]);

    // Auto-scroll do log para o final sempre que logs mudam (CORREÇÃO #5)
    useEffect(() => {
        if (logContainerRef.current) {
            logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
        }
    }, [replayState?.logs.length]);

    // ── Agrupamento de turnos ──────────────────────────────────────────
    const turns = replayData
        ? Array.from(new Set(replayData.events.map(e => e.turn))).sort((a, b) => Number(a) - Number(b))
        : [];

    // ── Carregamento do arquivo ────────────────────────────────────────
    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        // Um novo arquivo invalida qualquer transição pendente do replay anterior.
        cancelTransition();
        const uploadId = uploadIdRef.current + 1;
        uploadIdRef.current = uploadId;
        const isCurrentUpload = () => mountedRef.current && uploadIdRef.current === uploadId;
        try {
            const text = await file.text();
            if (!isCurrentUpload()) return;
            const parsed = parseBattleReplay(JSON.parse(text));
            if (!isCurrentUpload()) return;
            legacyWarningRef.current = parsed.warning;
            setReplayData(parsed.replay);
            resetReplay(parsed.replay);
            setError('');
        } catch (err: any) {
            if (!isCurrentUpload()) return;
            setReplayData(null);
            setCompatibilityWarning('');
            warningsRef.current = [];
            legacyWarningRef.current = '';
            setError(err.message || 'Erro ao carregar replay.');
        }
    };

    // ── Reset / reiniciar replay ───────────────────────────────────────
    const resetReplay = useCallback((data: BattleReplay) => {
        // Reiniciar/novo upload cancela a continuação pendente: o índice volta a 0
        // e nenhum incremento tardio da transição anterior pode sobrescrevê-lo.
        cancelTransition();
        setIsPlaying(false);
        setCurrentTurnIndex(0);
        setCurrentTurnEvents([]);
        setError('');

        // FIX #5: reiniciar acumulador de logs junto com o replay
        const initialLog = { message: 'Replay Carregado. Pronto para iniciar.', color: 'text-blue-600 font-bold' };
        accumulatedLogsRef.current = [initialLog];

        const normalizedTeams = normalizeReplayTeams(data.initialState);
        // Cada equipe é clonada uma única vez e o Pokémon ativo é a própria entrada da equipe
        // (mesma instância), como na batalha ao vivo. Clones independentes separariam ativo e
        // equipe já no primeiro turno e fariam o hash do checkpoint divergir.
        const team1 = structuredClone(normalizedTeams.team1);
        const team2 = structuredClone(normalizedTeams.team2);
        const initialState: BattleState = restoreActivePokemonIdentity({
            prngState: createBattlePRNGState(data.seed),
            team1,
            team2,
            currentPokemon1: team1[0],
            currentPokemon2: team2[0],
            p1Inventory: structuredClone(data.initialState.p1Inventory),
            p2Inventory: structuredClone(data.initialState.p2Inventory),
            p1TeraUsed: false, p2TeraUsed: false,
            p1MegaUsed: false, p2MegaUsed: false,
            p1FaintCount: 0, p2FaintCount: 0,
            turn: 1, weather: 'none', weatherTurns: 0, terrain: 'none', terrainTurns: 0,
            gravity: false, gravityTurns: 0,
            mudSportTurns: 0, waterSportTurns: 0, ionDelugeActive: false,
            wonderRoomActive: false, wonderRoomTurns: 0,
            magicRoomActive: false, magicRoomTurns: 0,
            trickRoomActive: false, trickRoomTurns: 0,
            p1Hazards: { toxicSpikes: 0, reflect: 0, lightScreen: 0, safeguard: 0, mist: 0, luckyChant: 0, auroraVeil: 0, stealthRock: false, stickyWeb: false, spikes: 0, tailwind: 0 },
            p2Hazards: { toxicSpikes: 0, reflect: 0, lightScreen: 0, safeguard: 0, mist: 0, luckyChant: 0, auroraVeil: 0, stealthRock: false, stickyWeb: false, spikes: 0, tailwind: 0 },
            logs: [initialLog],
            isBattleInProgress: true, winner: null, waitingForAction: false,
        });

        // O checkpoint inicial antecede os efeitos de entrada, como na batalha ao vivo.
        applyReplayCheckpointMegaProfiles(data, 0, initialState);
        warningsRef.current = legacyWarningRef.current ? [legacyWarningRef.current] : [];
        setCompatibilityWarning(warningsRef.current.join(' '));
        addWarning(assertReplayCheckpoint(data, 0, initialState));

        const entryLogs: LogEntry[] = [];
        const res1 = Effects.handleEntryAbilities(initialState.currentPokemon1, initialState.currentPokemon2, data.initialState.config?.weatherEnabled ?? true, entryLogs, initialState);
        Effects.applyEntryWeather(initialState, res1.weather, data.initialState.config?.weatherEnabled ?? true, initialState.currentPokemon1.heldItem);
        const res2 = Effects.handleEntryAbilities(initialState.currentPokemon2, initialState.currentPokemon1, data.initialState.config?.weatherEnabled ?? true, entryLogs, initialState);
        Effects.applyEntryWeather(initialState, res2.weather, data.initialState.config?.weatherEnabled ?? true, initialState.currentPokemon2.heldItem);
        initialState.logs = [...initialState.logs, ...entryLogs];

        setReplayState(initialState);
        stateRef.current = initialState;
        setStateHistory([initialState]);
    }, [cancelTransition]);

    // ── updateStateWithLogs local (FIX #5: acumula via ref) ───────────
    const updateStateWithLogs = useCallback((newState: BattleState, logs: { message: string; color: string }[]) => {
        if (logs.length > 0) {
            accumulatedLogsRef.current = [...accumulatedLogsRef.current, ...logs];
        }
        const updated = { ...newState, logs: accumulatedLogsRef.current };
        setReplayState(updated);
        stateRef.current = updated;
    }, []);

    // ── Reproduzir próximo turno ───────────────────────────────────────
    const playNextTurn = useCallback(async () => {
        // Trava síncrona: verificada e adquirida na mesma execução, antes de
        // qualquer await. Cobre generator, animação, pausa inter-turno e o
        // incremento do índice — a transição inteira é atômica.
        if (transitionRef.current || !replayData || !stateRef.current) return;

        const currentTurnNum = turns[currentTurnIndex];
        if (currentTurnNum === undefined) {
            setIsPlaying(false);
            return;
        }

        const turnEvents = replayData.events.filter(e => e.turn === currentTurnNum);
        if (turnEvents.length === 0) {
            setCurrentTurnIndex(prev => prev + 1);
            return;
        }

        const transition = beginTransition();

        // FIX #4: expor eventos do turno atual para exibir ações na UI
        setCurrentTurnEvents(turnEvents);
        setError('');

        try {
            // Trocas pós-desmaio são externas ao coordinator e podem ser a única
            // decisão gravada no turno seguinte; nesse caso não há novo turno a executar.
            ([1, 2] as const).forEach(playerNum => {
                const active = playerNum === 1 ? stateRef.current!.currentPokemon1 : stateRef.current!.currentPokemon2;
                if (active?.isFainted) {
                    const forcedEvent = turnEvents.find(e => e.actorId === playerNum && e.isForcedSwitch);
                    const forcedAction = buildReplayForcedSwitchAction(stateRef.current!, forcedEvent, playerNum, currentTurnNum);
                    const res = BattleEngine.performSwitch(stateRef.current!, forcedAction.data, playerNum, replayData.initialState.config.weatherEnabled);
                    updateStateWithLogs(res.newState, res.logs);
                }
            });

            const p1Event = turnEvents.find(e => e.actorId === 1 && !e.isForcedSwitch && !e.isBatonPass);
            const p2Event = turnEvents.find(e => e.actorId === 2 && !e.isForcedSwitch && !e.isBatonPass);

            if (p1Event || p2Event) {
                applyReplayCheckpointMegaProfiles(replayData, currentTurnNum, stateRef.current!);
                const stateBeforeTurn = structuredClone(stateRef.current!);
                const p1Action = buildReplayTurnAction(stateRef.current!, p1Event, 1, currentTurnNum);
                const p2Action = buildReplayTurnAction(stateRef.current!, p2Event, 2, currentTurnNum);
                const uiActions = { setAnimationState: () => {} };
                const generator = BattleCoordinator.runTurn(
                    stateRef.current,
                    p1Action,
                    p2Action,
                    replayData.initialState.config
                );

                let verificationState: BattleState | null = null;
                let result = generator.next();
                while (!result.done) {
                    const step = result.value;
                    if (!step) { result = generator.next(); continue; }

                    await TurnAnimator.processStep(step, uiActions, playbackSpeed);
                    // Cancelamento durante a animação: nenhuma escrita tardia deste turno.
                    if (transition.cancelled) return;
                    updateStateWithLogs(step.state, step.logs);

                    if (step.switchPrompt) {
                        const playerNum = step.switchPrompt.player;
                        const forcedEvent = turnEvents.find(e => e.actorId === playerNum && (e.isForcedSwitch || e.isBatonPass));
                        const forcedAction = buildReplayForcedSwitchAction(stateRef.current!, forcedEvent, playerNum, currentTurnNum);
                        result = generator.next(forcedAction);
                        continue;
                    }

                    if (step.phase === 'faint-switch') {
                        // O checkpoint é gravado antes das trocas externas pós-desmaio.
                        // O estado vivo segue recebendo os substitutos para os próximos turnos.
                        verificationState = structuredClone(step.state);
                        ([1, 2] as const).forEach(playerNum => {
                            const active = playerNum === 1 ? stateRef.current!.currentPokemon1 : stateRef.current!.currentPokemon2;
                            if (active?.isFainted) {
                                const forcedEvent = turnEvents.find(e => e.actorId === playerNum && e.isForcedSwitch);
                                if (forcedEvent && (forcedEvent.switchInstanceId || forcedEvent.switchId !== undefined)) {
                                    const switchTarget = resolveReplaySwitchTarget(stateRef.current!, forcedEvent);
                                    if (switchTarget) {
                                        const res = BattleEngine.performSwitch(stateRef.current!, switchTarget, playerNum, replayData.initialState.config.weatherEnabled);
                                        updateStateWithLogs(res.newState, res.logs);
                                    }
                                }
                            }
                        });
                    }

                    result = generator.next();
                }

                // Só um turno efetivamente concluído pelo coordinator possui checkpoint.
                addWarning(assertReplayCheckpoint(replayData, currentTurnNum, verificationState ?? stateRef.current!, stateBeforeTurn));
            }

            setStateHistory(prev => [...prev, stateRef.current!]);

            // FIX #3: pausa entre turnos antes de avançar automaticamente.
            // A trava segue ativa durante a pausa; o cancelamento a encerra aqui.
            if (transition.cancelled) return;
            const interTurnDelay = getMotionAwareDelay(INTER_TURN_DELAY_MS / playbackSpeed);
            if (interTurnDelay > 0) {
                await new Promise<void>(resolve => {
                    const timeoutId = setTimeout(() => {
                        transition.closePendingWait = null;
                        resolve();
                    }, interTurnDelay);
                    transition.closePendingWait = () => {
                        clearTimeout(timeoutId);
                        transition.closePendingWait = null;
                        resolve();
                    };
                });
            }
            if (transition.cancelled) return;

            setCurrentTurnIndex(prev => prev + 1);
        } catch (err: any) {
            setError(err.message || 'Erro ao reproduzir replay.');
            setIsPlaying(false);
            return;
        } finally {
            // Único ponto de liberação: depois do incremento do índice ou quando a
            // transição já foi cancelada (endTransition não reescreve estado nesse caso).
            endTransition(transition);
        }
    }, [replayData, currentTurnIndex, turns, playbackSpeed, updateStateWithLogs, beginTransition, endTransition]);

    // ── Efeito de auto-play ────────────────────────────────────────────
    useEffect(() => {
        if (isPlaying) {
            playNextTurn();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isPlaying, currentTurnIndex]);

    // ── Renderização ───────────────────────────────────────────────────
    return (
        // FIX #1: FULL SCREEN — remover max-w, max-h, rounded, p-4 do overlay
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            className="fixed inset-0 bg-gray-950 dark:bg-gray-950 z-50 flex flex-col overflow-hidden"
        >

            {/* ── Header ─────────────────────────────────────────────── */}
            <div className="flex-shrink-0 bg-gray-800 text-white flex items-center justify-between px-6 py-3 shadow-lg">
                <div className="flex items-center gap-3">
                    <span className="text-2xl" aria-hidden="true">🎥</span>
                    <h2 id={titleId} className="text-xl font-black tracking-tight">Player de Replay</h2>
                </div>
                {/* FIX #2: Botão fechar proeminente no canto superior direito */}
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Fechar Player de Replay"
                    className="flex items-center gap-2 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-black px-5 py-2 rounded-lg shadow-md transition-all text-sm uppercase tracking-wider"
                    title="Fechar Player de Replay e voltar à tela inicial"
                >
                    ✕ Fechar Replay
                </button>
            </div>

            {/* ── Conteúdo ───────────────────────────────────────────── */}
            {!replayData ? (

                /* ── Tela de upload ──────────────────────────────────── */
                <div className="flex-grow flex flex-col items-center justify-center gap-6 p-8">
                    <div className="text-6xl" aria-hidden="true">🎬</div>
                    <p className="text-gray-300 text-lg font-medium">Selecione um arquivo de replay (.json) para assistir.</p>
                    <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="cursor-pointer bg-blue-600 hover:bg-blue-700 text-white font-black px-8 py-3 rounded-xl shadow-lg transition-all active:scale-95"
                    >
                        📂 Escolher Arquivo
                    </button>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".json"
                        aria-label="Selecionar arquivo de replay JSON"
                        onChange={handleFileUpload}
                        className="hidden"
                    />
                    {error && (
                        <p role="alert" aria-live="assertive" aria-atomic="true" className="text-red-400 font-bold bg-red-900/30 px-4 py-2 rounded-lg border border-red-700">{error}</p>
                    )}
                </div>

            ) : (

                /* ── Player ──────────────────────────────────────────── */
                <div className="flex-grow flex flex-col overflow-hidden">

                    {/* ── Barra de controles ───────────────────────────── */}
                    <div className="flex-shrink-0 bg-gray-700 px-4 py-3 flex flex-wrap items-center justify-center gap-3 border-b border-gray-600">
                        {/* Reiniciar */}
                        <button
                            type="button"
                            className="flex items-center gap-1 px-4 py-2 bg-gray-500 hover:bg-gray-400 text-white font-bold rounded-lg shadow transition-all active:scale-95 text-sm"
                            onClick={() => resetReplay(replayData)}
                        >
                            ⏪ Reiniciar
                        </button>

                        {/* Voltar turno */}
                        <button
                            type="button"
                            onClick={() => {
                                if (currentTurnIndex > 0 && !isPlaying) {
                                    // Voltar invalida a continuação pendente do turno em transição.
                                    cancelTransition();
                                    const newIndex = currentTurnIndex - 1;
                                    setCurrentTurnIndex(newIndex);
                                    const prevState = stateHistory[newIndex];
                                    if (prevState) {
                                        setReplayState(prevState);
                                        stateRef.current = prevState;
                                        accumulatedLogsRef.current = prevState.logs;
                                    }
                                    setStateHistory(prev => prev.slice(0, newIndex + 1));
                                    setCurrentTurnEvents([]);
                                }
                            }}
                            disabled={isPlaying || currentTurnIndex === 0}
                        >
                            ⬅ Voltar
                        </button>

                        {/* Play / Pause */}
                        <button
                            type="button"
                            aria-label={isPlaying ? 'Pausar reprodução do replay' : 'Reproduzir replay automaticamente'}
                            className={`flex items-center gap-2 px-7 py-2 rounded-lg font-black text-white shadow-lg transition-all active:scale-95 text-sm ${
                                isPlaying
                                    ? 'bg-yellow-500 hover:bg-yellow-600'
                                    : 'bg-green-500 hover:bg-green-600'
                            } disabled:opacity-40 disabled:cursor-not-allowed`}
                            onClick={() => setIsPlaying(p => !p)}
                            disabled={isTransitioning ? !isPlaying : currentTurnIndex >= turns.length}
                            title={isTransitioning && !isPlaying
                                ? 'Aguarde o turno em transição terminar para iniciar a reprodução'
                                : undefined}
                        >
                            {isPlaying ? '⏸ Pausar' : '▶ Reproduzir'}
                        </button>

                        {/* Próximo turno */}
                        <button
                            type="button"
                            className="flex items-center gap-1 px-4 py-2 bg-gray-500 hover:bg-gray-400 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold rounded-lg shadow transition-all active:scale-95 text-sm"
                            onClick={() => { if (!isPlaying) playNextTurn(); }}
                            disabled={isTransitioning || isPlaying || currentTurnIndex >= turns.length}
                            title={isTransitioning
                                ? 'Aguarde o turno em transição terminar'
                                : undefined}
                        >
                            Próximo ⏭
                        </button>

                        {/* Velocidade (FIX #3: opções mais lentas + default 0.25x) */}
                        <div className="flex items-center gap-2 ml-4 bg-gray-600 rounded-lg px-3 py-1" role="group" aria-label="Velocidade de reprodução">
                            <span className="text-xs font-bold text-gray-300" aria-hidden="true">Velocidade:</span>
                            <div className="flex gap-1">
                                {SPEED_OPTIONS.map(opt => (
                                    <button
                                        type="button"
                                        key={opt.value}
                                        aria-label={`Velocidade ${opt.value}×`}
                                        aria-pressed={playbackSpeed === opt.value}
                                        onClick={() => setPlaybackSpeed(opt.value)}
                                        className={`px-2 py-1 rounded text-xs font-black transition-all ${
                                            playbackSpeed === opt.value
                                                ? 'bg-indigo-500 text-white'
                                                : 'bg-gray-500 text-gray-200 hover:bg-gray-400'
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Contador de turno */}
                        <div className="ml-auto bg-gray-600 rounded-lg px-4 py-2 text-sm font-black text-white">
                            Turno: {currentTurnIndex} / {turns.length}
                        </div>
                    </div>

                    {error && (
                        <p role="alert" aria-live="assertive" aria-atomic="true" className="flex-shrink-0 text-red-300 font-bold bg-red-950/80 px-6 py-3 border-b border-red-700">
                            {error}
                        </p>
                    )}
                    {compatibilityWarning && (
                        <p role="status" aria-live="polite" aria-atomic="true" className="flex-shrink-0 text-amber-200 font-bold bg-amber-950/70 px-6 py-3 border-b border-amber-700">
                            {compatibilityWarning}
                        </p>
                    )}

                    {/* ── Área principal (scrollável) ─────────────────── */}
                    <div className="flex-grow overflow-y-auto p-4 bg-gray-900 space-y-4">
                        {replayState && (
                            <>
                                {/* Header de condições de batalha */}
                                <BattleHeader
                                    turn={replayState.turn}
                                    weather={replayState.weather}
                                    weatherTurns={replayState.weatherTurns}
                                    terrain={replayState.terrain}
                                    terrainTurns={replayState.terrainTurns}
                                    trickRoom={replayState.trickRoomActive}
                                    trickRoomTurns={replayState.trickRoomTurns}
                                    gravity={replayState.gravity}
                                    gravityTurns={replayState.gravityTurns}
                                    wonderRoom={replayState.wonderRoomActive}
                                    wonderRoomTurns={replayState.wonderRoomTurns}
                                    magicRoom={replayState.magicRoomActive}
                                    magicRoomTurns={replayState.magicRoomTurns}
                                    p1Hazards={replayState.p1Hazards}
                                    p2Hazards={replayState.p2Hazards}
                                />

                                {/* Cards dos Pokémon */}
                                <div className="flex flex-col md:flex-row justify-center items-center gap-4 min-h-[260px] w-full">
                                    <PokemonCard
                                        pokemon={replayState.currentPokemon1!}
                                        isPlayer={true}
                                        team={replayState.team1}
                                        weather={replayState.weather}
                                        terrain={replayState.terrain}
                                        sideHazards={replayState.p1Hazards}
                                        showTeraType={true}
                                    />
                                    <div className="hidden md:flex flex-col items-center justify-center px-4">
                                        <div className="text-4xl font-black text-gray-600 italic">VS</div>
                                    </div>
                                    <PokemonCard
                                        pokemon={replayState.currentPokemon2!}
                                        isPlayer={false}
                                        team={replayState.team2}
                                        weather={replayState.weather}
                                        terrain={replayState.terrain}
                                        sideHazards={replayState.p2Hazards}
                                        showTeraType={true}
                                    />
                                </div>

                                {/* ── FIX #4: Painel de ações do turno ─────────────────────
                                    Mostra os movimentos de AMBOS os jogadores.
                                    Botões são não-clicáveis (disabled).
                                    O movimento/ação escolhida é destacado com anel dourado. */}
                                {currentTurnEvents.length > 0 && (
                                    <div className="bg-gray-800 border border-gray-700 rounded-xl p-4">
                                        <h3 className="text-xs font-black uppercase tracking-widest text-gray-400 mb-3 text-center">
                                            ⚔️ Ações do Turno {currentTurnEvents[0]?.turn ?? replayState.turn}
                                        </h3>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            {/* P1 */}
                                            {([1, 2] as const).map(playerNum => {
                                                const pokemon = playerNum === 1 ? replayState.currentPokemon1 : replayState.currentPokemon2;
                                                if (!pokemon) return null;
                                                const event = currentTurnEvents.find(e => e.actorId === playerNum && !e.isForcedSwitch && !e.isBatonPass);
                                                const isSwitch = event?.actionType === 'switch';
                                                const isItem   = event?.actionType === 'item';
                                                const selectedMoveId = event?.actionType === 'move' ? event.moveId : null;
                                                const playerColor = playerNum === 1 ? 'text-green-400' : 'text-red-400';
                                                const borderColor  = playerNum === 1 ? 'border-green-700' : 'border-red-700';

                                                return (
                                                    <div key={playerNum} className={`bg-gray-900 rounded-lg p-3 border ${borderColor}`}>
                                                        <p className={`text-xs font-black uppercase mb-2 ${playerColor}`}>
                                                            {playerNum === 1 ? '👤 Jogador 1' : '🤖 Jogador 2'} — {pokemon?.name ?? 'Pokémon'}
                                                        </p>

                                                        {/* Se foi troca */}
                                                        {isSwitch && (
                                                            <div className="bg-yellow-500/20 border-2 border-yellow-400 rounded-lg px-3 py-2 text-center text-yellow-300 font-bold text-sm">
                                                                🔄 Trocou Pokémon
                                                            </div>
                                                        )}

                                                        {/* Se foi item */}
                                                        {isItem && (
                                                            <div className="bg-amber-500/20 border-2 border-amber-400 rounded-lg px-3 py-2 text-center text-amber-300 font-bold text-sm">
                                                                🎒 Usou Item: {event?.itemId ?? '—'}
                                                            </div>
                                                        )}

                                                        {/* Movimentos (sempre mostrar todos os 4) */}
                                                        {!isSwitch && !isItem && (
                                                            <div className="grid grid-cols-2 gap-2">
                                                                {pokemon?.moves?.map((move, idx) => {
                                                                    if (!move) return null;
                                                                    const isSelected = move?.name === selectedMoveId;
                                                                    return (
                                                                        <button
                                                                            key={move?.name || idx}
                                                                            disabled
                                                                            className={`
                                                                                relative px-2 py-2 rounded-lg text-sm font-bold text-white
                                                                                type-${move.type}
                                                                                cursor-not-allowed select-none
                                                                                transition-all
                                                                                ${isSelected
                                                                                    ? 'ring-4 ring-yellow-400 ring-offset-2 ring-offset-gray-900 scale-105 brightness-125'
                                                                                    : 'opacity-50 brightness-75'
                                                                                }
                                                                            `}
                                                                            title={`${move.displayName}${isSelected ? ' ← escolhido' : ''}`}
                                                                        >
                                                                            {move.displayName}
                                                                            {isSelected && (
                                                                                <span className="absolute -top-2 -right-2 bg-yellow-400 text-gray-900 text-[9px] font-black rounded-full px-1 leading-4">
                                                                                    ✓
                                                                                </span>
                                                                            )}
                                                                        </button>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}

                                                        {/* Sem ação registrada */}
                                                        {!event && (
                                                            <div className="text-gray-500 text-xs text-center py-2 italic">
                                                                Sem ação registrada para este turno
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {/* ── FIX #5: Log de batalha acumulado (todos os turnos) ─── */}
                                <div
                                    ref={logContainerRef}
                                    role="log"
                                    aria-live="polite"
                                    aria-relevant="additions text"
                                    aria-label="Log da batalha do replay"
                                    className="bg-gray-800 border border-gray-700 rounded-xl p-4 h-56 overflow-y-auto shadow-inner"
                                >
                                    <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2">
                                        📋 Log da Batalha
                                    </p>
                                    {replayState.logs.map((log, i) => (
                                        <p key={i} className={`text-sm mb-0.5 leading-snug ${log.color || 'text-gray-300'}`}>
                                            {log.message}
                                        </p>
                                    ))}
                                    {replayState.logs.length === 1 && (
                                        <p className="text-gray-600 text-xs italic mt-2">
                                            Os logs aparecerão aqui conforme o replay avança...
                                        </p>
                                    )}
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
