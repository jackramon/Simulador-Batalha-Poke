// @vitest-environment happy-dom
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TurnAnimator } from '../../services/animation/turnAnimator';
import type { TurnStepResult } from '../../services/engine/coordinator';
import { InteractiveLogMessage } from '../../components/InteractiveLogMessage';
import { computeBattleSummary } from '../../utils/battleSummary';
import {
  logCriticalHit,
  logDirectDamage,
  logFaint,
  logMiss,
  logMultiHitDamage,
  logMultiHitTotal,
  logRecoil,
  logResidualDamage,
  readDamageLog,
  readResidualAnimationLog,
  readStatusBlockLog,
} from '../../utils/battleLogEvents';
import { hashBattleReplayState, REPLAY_ENGINE_REVISION } from '../../services/replayLogic';
import type { BattleState, LogEntry, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

const createUiActions = () => ({ setAnimationState: vi.fn() });
const animatedValues = (uiActions: ReturnType<typeof createUiActions>) =>
  uiActions.setAnimationState.mock.calls.map(call => call[0]).filter(value => value !== null);

const legacyLogs = (logs: LogEntry[]): LogEntry[] => logs.map(({ message, color }) => ({ message, color }));
const withLegacyLogs = (state: BattleState): BattleState => ({ ...state, logs: legacyLogs(state.logs) });

const makeStep = (overrides: Partial<TurnStepResult> & Pick<TurnStepResult, 'state'>): TurnStepResult => ({
  logs: [],
  phase: 'before-action',
  ...overrides,
});

const runAnimation = async (promise: Promise<void>) => {
  await vi.runAllTimersAsync();
  await promise;
};

const summarySnapshot = (state: BattleState) => {
  const summary = computeBattleSummary(state);
  return {
    totalDamage: summary.totalDamage,
    critCount: summary.critCount,
    missCount: summary.missCount,
    faintCount: summary.faintCount,
    mostUsedMove: summary.mostUsedMove,
    hero: summary.hero,
    mostResilient: summary.mostResilient,
    leastEffective: summary.leastEffective,
    mostActive: summary.mostActive,
  };
};

/** Batalha de um turno em que P2 desmaia, pelo caminho público do coordinator. */
const runFaintTurn = () => {
  const p1 = createPokemon({
    id: 1,
    name: 'Atacante',
    hp: 400,
    maxHP: 400,
    speedStat: 150,
    moves: [createMove({ name: 'golpe-forte', displayName: 'Golpe Forte', power: 120 })],
  });
  const p2 = createPokemon({ id: 2, name: 'Alvo', hp: 1, maxHP: 300, speedStat: 40, moves: [createMove()] });
  const state = createBattleState([p1], [p2]);
  return runCoordinatorTurn({
    seed: 20260101,
    initialState: state,
    p1Action: createMoveAction(p1, p1.moves[0], 1),
    p2Action: createMoveAction(p2, p2.moves[0], 2),
    config: createBattleConfig({ fixedRoll: 100, forceAccuracyOutcome: 'hit' }),
  });
};

describe('eventos semânticos de log', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('metadados gerados pelo motor', () => {
    it('anota uso de golpe com classe, dano direto e desmaio sem alterar o texto', () => {
      const turn = runFaintTurn();
      const logs = turn.steps.flatMap(step => step.logs);
      const p1 = turn.finalState.team1[0];
      const p2 = turn.finalState.team2[0];

      const moveUsed = logs.find(entry => entry.event?.kind === 'move-used');
      expect(moveUsed?.message).toBe(`${p1.name} usou Golpe Forte!`);
      expect(moveUsed?.color).toBe('text-green-800 font-bold');
      expect(moveUsed?.event).toMatchObject({
        kind: 'move-used',
        actorId: p1.id,
        moveName: 'golpe-forte',
        moveClass: 'physical',
        moveType: 'normal',
      });

      const damage = logs.find(entry => entry.event?.kind === 'damage');
      const damageInfo = damage ? readDamageLog(damage) : null;
      expect(damage?.message).toBe(`Causou ${damageInfo?.amount} de dano!`);
      expect(damage?.color).toBe('text-red-700 font-bold');
      expect(damage?.event).toMatchObject({ kind: 'damage', targetId: p2.id, variant: 'single' });
      expect(damageInfo?.countsAsDirectDamage).toBe(true);

      const faint = logs.find(entry => entry.event?.kind === 'faint');
      expect(faint?.message).toBe(`${p2.name} desmaiou!`);
      expect(faint?.event).toMatchObject({ kind: 'faint', targetId: p2.id });
    });

    it('reprodução determinística regenera os mesmos metadados', () => {
      const first = runFaintTurn();
      const second = runFaintTurn();
      expect(second.steps.flatMap(step => step.logs)).toEqual(first.steps.flatMap(step => step.logs));
    });

    it('hash e revisão do replay ignoram os metadados de apresentação', () => {
      const turn = runFaintTurn();
      const state = turn.finalState;
      expect(hashBattleReplayState(withLegacyLogs(state))).toBe(hashBattleReplayState(state));
      expect(REPLAY_ENGINE_REVISION).toBe('4.6.14');
    });
  });

  describe('TurnAnimator', () => {
    it('anima ataque pelo metadado de uso de golpe mesmo sem os campos do passo', async () => {
      const state = createBattleState();
      const uiActions = createUiActions();
      const step = makeStep({
        state,
        phase: 'before-action',
        logs: [{
          message: 'Texto alterado que não descreve a ação',
          color: '',
          event: {
            kind: 'move-used',
            actorId: 7,
            actorName: 'Qualquer',
            moveName: 'tackle',
            moveClass: 'physical',
            moveType: 'normal',
          },
        }],
      });

      await runAnimation(TurnAnimator.processStep(step, uiActions, 1));
      expect(animatedValues(uiActions)).toEqual([{
        id: 7,
        type: 'attack',
        moveClass: 'physical',
        moveType: 'normal',
        moveName: 'tackle',
      }]);
    });

    it('anima dano pelo metadado quando o passo não traz targetId', async () => {
      const state = createBattleState();
      const uiActions = createUiActions();
      const logs: LogEntry[] = [];
      logDirectDamage(logs, state.team2[0], 42);
      const step = makeStep({ state, phase: 'after-action', logs });

      await runAnimation(TurnAnimator.processStep(step, uiActions, 1));
      expect(animatedValues(uiActions)).toEqual([{ id: state.team2[0].id, type: 'damage' }]);
    });

    it('anima status pelo metadado mesmo com texto ambíguo', async () => {
      const state = createBattleState();
      const uiActions = createUiActions();
      const step = makeStep({
        state,
        phase: 'after-action',
        logs: [{
          message: 'Mensagem reescrita',
          color: '',
          event: { kind: 'status-block', targetId: 9, targetName: 'Alvo', status: 'paralysis' },
        }],
      });

      await runAnimation(TurnAnimator.processStep(step, uiActions, 1));
      expect(animatedValues(uiActions)).toEqual([{ id: 9, type: 'paralysis' }]);
    });

    it('mantém o fallback por regex para logs antigos sem metadados', async () => {
      const state = createBattleState();
      const uiActions = createUiActions();
      const step = makeStep({
        state,
        phase: 'after-action',
        logs: [{ message: `${state.team2[0].name} está paralisado e não pode se mover!`, color: '' }],
      });

      await runAnimation(TurnAnimator.processStep(step, uiActions, 1));
      expect(animatedValues(uiActions)).toEqual([{ id: state.team2[0].id, type: 'paralysis' }]);
    });

    it('não reinterpreta o texto quando o log traz um metadado de outro tipo', async () => {
      const state = createBattleState();
      const uiActions = createUiActions();
      const step = makeStep({
        state,
        phase: 'turn-end',
        logs: [{
          message: `${state.team1[0].name} sofreu 12 de dano devido a Veneno!`,
          color: '',
          event: { kind: 'residual-damage', targetId: state.team1[0].id, targetName: state.team1[0].name, amount: 12, source: 'other' },
        }],
      });

      await runAnimation(TurnAnimator.processStep(step, uiActions, 1));
      expect(animatedValues(uiActions)).toEqual([]);
    });

    it('anima dano residual pelo metadado, com o alvo vindo do evento', async () => {
      const state = createBattleState();
      const uiActions = createUiActions();
      const logs: LogEntry[] = [];
      logResidualDamage(logs, state.team1[0], 12, 'burn');
      logResidualDamage(logs, state.team2[0], 12, 'toxic');
      const step = makeStep({ state, phase: 'turn-end', logs });

      await runAnimation(TurnAnimator.processStep(step, uiActions, 1));
      expect(animatedValues(uiActions)).toEqual([
        { id: state.team1[0].id, type: 'burn' },
        { id: state.team2[0].id, type: 'poison' },
      ]);
    });

    it('mantém o fallback por regex para dano residual antigo', async () => {
      const state = createBattleState();
      const uiActions = createUiActions();
      const name = state.team1[0].name;
      const step = makeStep({
        state,
        phase: 'turn-end',
        logs: [{ message: `${name} sofreu 9 de dano devido a Queimadura!`, color: '' }],
      });

      await runAnimation(TurnAnimator.processStep(step, uiActions, 1));
      expect(animatedValues(uiActions)).toEqual([{ id: state.team1[0].id, type: 'burn' }]);
    });

    it('com movimento reduzido continua sem timers, sem escrita e sem atraso tardio', async () => {
      vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as unknown as MediaQueryList);
      const state = createBattleState();
      const uiActions = createUiActions();
      const logs: LogEntry[] = [];
      logDirectDamage(logs, state.team2[0], 15);
      const step = makeStep({ state, phase: 'after-action', logs });

      const animation = TurnAnimator.processStep(step, uiActions, 1);
      expect(vi.getTimerCount()).toBe(0);
      await animation;
      expect(uiActions.setAnimationState).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe('classificação de dano', () => {
    const buildMixedLogs = (defender: Pokemon, attacker: Pokemon): LogEntry[] => {
      const logs: LogEntry[] = [];
      logDirectDamage(logs, defender, 30);
      logMultiHitDamage(logs, defender, 1, 10, false);
      logMultiHitDamage(logs, defender, 2, 10, true);
      logMultiHitDamage(logs, defender, 3, 10, false);
      logMultiHitTotal(logs, defender, 3, 30);
      logResidualDamage(logs, defender, 5, 'burn');
      logResidualDamage(logs, attacker, 7, 'poison');
      logRecoil(logs, attacker, 8, 'damage');
      logCriticalHit(logs, defender);
      logMiss(logs, attacker);
      logFaint(logs, defender);
      return logs;
    };

    it('dano residual, recuo e acertos parciais não contam como dano direto', () => {
      const attacker = createPokemon({ id: 1, name: 'Atacante' });
      const defender = createPokemon({ id: 2, name: 'Defensor' });
      const logs = buildMixedLogs(defender, attacker);

      const partial = logs.filter(entry => readDamageLog(entry)?.countsAsDirectDamage === false);
      expect(partial).toHaveLength(3);

      const total = logs.reduce((sum, entry) => sum + (readDamageLog(entry)?.countsAsDirectDamage ? readDamageLog(entry)!.amount : 0), 0);
      expect(total).toBe(60);
    });

    it('resumo estruturado mantém paridade total com o resumo legado', () => {
      const attacker = createPokemon({ id: 1, name: 'Atacante', turnsActive: 3, moves: [createMove({ name: 'a', displayName: 'A', uses: 30, maxUses: 35 })] });
      const defender = createPokemon({ id: 2, name: 'Defensor', hp: 0, maxHP: 80, isFainted: true, turnsActive: 4 });
      const state = createBattleState([attacker], [defender], { winner: 1, logs: buildMixedLogs(defender, attacker) });

      const structured = summarySnapshot(state);
      const legacy = summarySnapshot(withLegacyLogs(state));
      expect(structured).toEqual(legacy);
      expect(structured.totalDamage).toBe(60);
      expect(structured.critCount).toBe(1);
      expect(structured.missCount).toBe(1);
      expect(structured.faintCount).toBe(1);
      expect(structured.mostUsedMove).toEqual({ displayName: 'A', count: 5 });
    });

    it('metadado prevalece quando o texto é alterado', () => {
      const state = createBattleState();
      const logs: LogEntry[] = [];
      logDirectDamage(logs, state.team2[0], 33);
      logs[0].message = 'Mensagem reescrita sem números';

      const structuredState = { ...state, logs };
      expect(summarySnapshot(structuredState).totalDamage).toBe(33);
      expect(summarySnapshot(withLegacyLogs(structuredState)).totalDamage).toBe(0);
    });

    it('residual e recuo trazem alvo e fonte no metadado', () => {
      const state = createBattleState();
      const logs: LogEntry[] = [];
      logResidualDamage(logs, state.team1[0], 11, 'toxic');
      logRecoil(logs, state.team1[0], 6, 'struggle');

      expect(readResidualAnimationLog(logs[0])).toEqual({ type: 'poison', targetId: state.team1[0].id });
      expect(logs[1].event).toMatchObject({ kind: 'recoil', source: 'struggle', amount: 6, actorId: state.team1[0].id });
    });

    it('status estruturado expõe tipo e alvo para a animação', () => {
      const state = createBattleState();
      const entry: LogEntry = {
        message: 'qualquer',
        color: '',
        event: { kind: 'status-block', targetId: 4, targetName: 'X', status: 'confusion' },
      };
      expect(readStatusBlockLog(entry)).toEqual({ type: 'confusion', targetId: 4 });
      expect(readStatusBlockLog({ message: 'confusão antiga', color: '' })).toBeNull();
    });
  });

  describe('exibição dos logs', () => {
    let container: HTMLDivElement;
    let root: Root | undefined;

    beforeEach(() => {
      container = document.createElement('div');
      document.body.appendChild(container);
    });

    afterEach(async () => {
      if (root) await act(async () => root!.unmount());
      root = undefined;
    });

    it('mantém texto e cor legados visíveis no log interativo', async () => {
      const state = createBattleState();
      const logs: LogEntry[] = [];
      logDirectDamage(logs, state.team2[0], 21);
      logResidualDamage(logs, state.team1[0], 9, 'burn');

      await act(async () => {
        root = createRoot(container);
        root.render(
          <div>
            {logs.map((entry, index) => (
              <InteractiveLogMessage key={index} message={entry.message} color={entry.color} state={state} />
            ))}
          </div>,
        );
      });

      expect(logs[0].message).toBe('Causou 21 de dano!');
      expect(logs[0].color).toBe('text-red-700 font-bold');
      expect(logs[1].message).toBe(`${state.team1[0].name} sofreu 9 de dano devido a Queimadura!`);
      expect(logs[1].color).toBe('text-red-500 italic text-xs');
      expect(container.textContent).toContain('Causou 21 de dano!');
      expect(container.textContent).toContain(`sofreu 9 de dano devido a Queimadura!`);
      expect(container.querySelectorAll('button').length).toBeGreaterThan(0);
    });
  });
});
