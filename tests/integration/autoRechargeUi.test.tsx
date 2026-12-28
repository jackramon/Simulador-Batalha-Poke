import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { MoveButton } from '../../components/MoveButton';
import * as AiLogic from '../../services/aiLogic';
import { BattleCoordinator, type TurnStepResult } from '../../services/engine/coordinator';
import { createRechargeActionData } from '../../services/engine/temporaryActions';
import type { Action, BattleConfig, BattleState } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig } from './coordinator.helpers';

interface TurnTrace {
  turn: number;
  p1Action: Action | undefined;
  p2Action: Action | undefined;
  phases: TurnStepResult['phase'][];
}

/** RED: o turno de recarga dos golpes de dois turnos é executado automaticamente, sem botão. */
describe('recarga automática na UI do turno de descanso', () => {
  let renderer: TestRenderer.ReactTestRenderer;
  let traces: TurnTrace[];
  let storedState: BattleState;
  let storage: Map<string, string>;

  const buildScenario = (
    rechargeSide: 1 | 2,
    opponentMode: 'manual' | 'auto' = 'auto',
    options: { p1AutoMode?: boolean; chargingMove?: string } = {},
  ) => {
    const durable = options.p1AutoMode === true;
    const p1 = createPokemon({
      id: 1,
      name: 'Durant',
      hp: durable ? 999 : 155,
      maxHP: durable ? 999 : 230,
      attackStat: 120,
      defenseStat: 100,
      speedStat: 120,
      mustRecharge: rechargeSide === 1,
      chargingMove: options.chargingMove ?? null,
      moves: [options.chargingMove
        ? createMove({ name: options.chargingMove, displayName: 'Voar', power: 90, type: 'flying', damageClass: 'physical' })
        : createMove({ name: 'hyper-beam', displayName: 'Hiper Raio', power: 150, type: 'normal', damageClass: 'special' })],
    });
    const p2 = createPokemon({
      id: 2,
      name: 'Luxio',
      hp: durable ? 999 : 227,
      maxHP: durable ? 999 : 227,
      attackStat: 100,
      defenseStat: 100,
      speedStat: 100,
      mustRecharge: rechargeSide === 2,
      moves: [createMove({ name: 'tackle', displayName: 'Investida', power: 40, type: 'normal', damageClass: 'physical' })],
    });
    const state = createBattleState([p1], [p2], { turn: 10, waitingForAction: false });
    const config = createBattleConfig({
      opponentMode,
      p1AutoMode: options.p1AutoMode ?? false,
      weatherEnabled: false,
      terrainEnabled: false,
      forceAccuracyOutcome: 'hit',
      fixedRoll: 1,
    });
    return { state, config };
  };

  const mount = async (
    rechargeSide: 1 | 2,
    opponentMode: 'manual' | 'auto' = 'auto',
    options: { p1AutoMode?: boolean; chargingMove?: string } = {},
  ) => {
    const saved = buildScenario(rechargeSide, opponentMode, options);
    storedState = saved.state;
    storage = new Map<string, string>([
      ['poke_sim_battle_state', JSON.stringify(saved.state)],
      ['poke_sim_battle_config', JSON.stringify(saved.config as BattleConfig)],
    ]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
        if (key === 'poke_sim_battle_state') storedState = JSON.parse(value) as BattleState;
      },
      removeItem: (key: string) => storage.delete(key),
    });

    const originalRunTurn = BattleCoordinator.runTurn;
    vi.spyOn(BattleCoordinator, 'runTurn').mockImplementation((initialState, p1Action, p2Action, config) => {
      const trace: TurnTrace = { turn: initialState.turn, p1Action, p2Action, phases: [] };
      traces.push(trace);
      const generator = originalRunTurn(initialState, p1Action, p2Action, config);
      const originalNext = generator.next.bind(generator);
      generator.next = ((...args: Parameters<typeof generator.next>) => {
        const result = originalNext(...args);
        if (!result.done) trace.phases.push(result.value.phase);
        return result;
      }) as typeof generator.next;
      return generator;
    });

    await act(async () => {
      renderer = TestRenderer.create(React.createElement(App));
    });
    await act(async () => { await Promise.resolve(); });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('window', {
      dispatchEvent: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal('document', {
      documentElement: { classList: { add: vi.fn(), remove: vi.fn() } },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal('CustomEvent', class {
      constructor(public type: string, public options?: unknown) {}
    });
    vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Rede proibida no teste da UI'); }));
    traces = [];
  });

  afterEach(async () => {
    if (renderer) await act(async () => renderer.unmount());
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('passa a vez automaticamente no turno de recarga do P1, sem botão de clique', async () => {
    await mount(1);

    expect(JSON.stringify(renderer.toJSON())).not.toContain('precisa descansar');
    for (let i = 0; i < 4; i += 1) {
      await act(async () => { await vi.runAllTimersAsync(); await Promise.resolve(); });
    }

    expect(traces).toHaveLength(1);
    expect(traces[0].turn).toBe(10);
    expect(traces[0].p1Action?.data).toEqual(createRechargeActionData());
    expect(storedState.turn).toBe(11);
    expect(storedState.currentPokemon1?.mustRecharge).toBe(false);
  });

  it('passa a vez automaticamente no turno de recarga do P2 em modo manual, sem botão de clique', async () => {
    await mount(2, 'manual');

    const p1Moves = renderer.root.findAllByType(MoveButton);
    const tackle = p1Moves.find(button => button.props.move.name === 'hyper-beam')!;
    await act(async () => { tackle.props.onSelect(); });
    expect(JSON.stringify(renderer.toJSON())).not.toContain('precisa descansar');
    for (let i = 0; i < 4; i += 1) {
      await act(async () => { await vi.runAllTimersAsync(); await Promise.resolve(); });
    }

    expect(traces).toHaveLength(1);
    expect(traces[0].p2Action?.data).toEqual(createRechargeActionData());
    expect(storedState.turn).toBe(11);
    expect(storedState.currentPokemon2?.mustRecharge).toBe(false);
  });

  const mockSimpleAi = () => vi.spyOn(AiLogic, 'decideAIAction').mockImplementation((
    aiPokemon, _opponent, _team, _opponentTeam, _weather, _moveLimit, _inventory,
    _tera, _teraUsed, _state, _mega, _megaUsed, botPlayerNum = 2,
  ) => {
    if (aiPokemon.mustRecharge) {
      return { type: 'move', data: createRechargeActionData(), user: aiPokemon, playerNum: botPlayerNum, priority: 0 };
    }
    const move = aiPokemon.moves[0];
    return { type: 'move', data: move, user: aiPokemon, playerNum: botPlayerNum, priority: move.priority ?? 0 };
  });

  it('continua a batalha quando a IA do P1 está ativa no turno de recarga', async () => {
    const aiSpy = mockSimpleAi();
    await mount(1, 'auto', { p1AutoMode: true });

    for (let i = 0; i < 8; i += 1) {
      await act(async () => { await vi.runAllTimersAsync(); await Promise.resolve(); });
    }

    expect(aiSpy).toHaveBeenCalled();
    expect(traces.length).toBeGreaterThanOrEqual(2);
    expect(traces[0].p1Action?.data).toEqual(createRechargeActionData());
    expect(traces[1].p1Action?.type).toBe('move');
    expect(traces[1].p1Action?.data.name).toBe('hyper-beam');
    expect(storedState.turn).toBeGreaterThan(11);
  });

  it('liga a IA do P1 durante o turno de recarga e continua a batalha', async () => {
    mockSimpleAi();
    await mount(1, 'auto', { p1AutoMode: false });

    const aiButton = renderer.root.find(node =>
      node.type === 'button' && node.props['aria-label'] === 'Alternar controle por IA do Jogador 1');
    await act(async () => { aiButton.props.onClick(); });

    for (let i = 0; i < 8; i += 1) {
      await act(async () => { await vi.runAllTimersAsync(); await Promise.resolve(); });
    }

    expect(traces.length).toBeGreaterThanOrEqual(2);
    expect(traces[0].p1Action?.data).toEqual(createRechargeActionData());
    expect(traces[1].p1Action?.data.name).toBe('hyper-beam');
    expect(storedState.turn).toBeGreaterThan(11);
  });

  it('continua a batalha quando a IA do P1 está ativa com golpe de dois turnos', async () => {
    const aiSpy = mockSimpleAi();
    await mount(1, 'auto', { p1AutoMode: true, chargingMove: 'fly' });

    for (let i = 0; i < 8; i += 1) {
      await act(async () => { await vi.runAllTimersAsync(); await Promise.resolve(); });
    }

    expect(aiSpy).toHaveBeenCalled();
    expect(traces.length).toBeGreaterThanOrEqual(2);
    expect(traces[0].p1Action?.data.name).toBe('fly');
    expect(traces[1].p1Action?.type).toBe('move');
    expect(storedState.turn).toBeGreaterThan(11);
  });
});
