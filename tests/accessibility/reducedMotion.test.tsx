/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TurnAnimator } from '../../services/animation/turnAnimator';
import { BattleCoordinator } from '../../services/engine/coordinator';
import type { TurnStepResult } from '../../services/engine/coordinator';
import { BagModal } from '../../components/BagModal';
import { getMotionAwareDelay, prefersReducedMotion } from '../../utils/motionPreference';
import type { BattleState } from '../../types';
import { createBattleState, createBagItem, createMove, createPlayerInventory, createPokemon } from '../factories';
import { createBattleConfig } from '../integration/coordinator.helpers';

const setReducedMotion = (matches: boolean) => {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? matches : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }) as unknown as MediaQueryList);
};

const runTurnWithAnimator = async (reduced: boolean) => {
  setReducedMotion(reduced);
  const p1 = createPokemon({
    id: 1,
    name: 'Atacante',
    hp: 400,
    maxHP: 400,
    speedStat: 140,
    moves: [createMove({ name: 'golpe-a', power: 40 })],
  });
  const p2 = createPokemon({
    id: 2,
    name: 'Defensor',
    hp: 400,
    maxHP: 400,
    speedStat: 90,
    moves: [createMove({ name: 'golpe-b', power: 30 })],
  });
  const config = createBattleConfig({ fixedRoll: 100, forceAccuracyOutcome: 'hit' });
  const state = createBattleState([p1], [p2]);
  const generator = BattleCoordinator.runTurn(
    state,
    { type: 'move', data: p1.moves[0], user: p1, playerNum: 1, priority: 0, tieBreaker: 0.5 },
    { type: 'move', data: p2.moves[0], user: p2, playerNum: 2, priority: 0, tieBreaker: 0.25 },
    config,
  );
  const uiActions = { setAnimationState: vi.fn() };
  const snapshots: BattleState[] = [];
  let result = generator.next();
  while (!result.done) {
    const step = result.value as TurnStepResult;
    const animation = TurnAnimator.processStep(step, uiActions, 1);
    if (!reduced) await vi.runAllTimersAsync();
    await animation;
    snapshots.push(structuredClone(step.state));
    result = generator.next();
  }
  return { snapshots, finalState: snapshots.at(-1)!, uiActions };
};

describe('movimento reduzido', () => {
  let container: HTMLDivElement;
  let root: Root | undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    document.body.innerHTML = '';
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(async () => {
    if (root) await act(async () => root!.unmount());
    root = undefined;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('TurnAnimator conclui sem timers e sem escrever animação quando o usuário pede movimento reduzido', async () => {
    setReducedMotion(true);
    const state = createBattleState();
    const uiActions = { setAnimationState: vi.fn() };
    const step = {
      state,
      logs: [],
      phase: 'before-action' as const,
      activeActorId: state.currentPokemon1?.id,
      actionType: 'move' as const,
    };

    const animation = TurnAnimator.processStep(step, uiActions, 1);

    expect(prefersReducedMotion()).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    await animation;
    expect(uiActions.setAnimationState).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('não altera snapshots, dano nem PRNG do turno em relação ao movimento normal', async () => {
    const normal = await runTurnWithAnimator(false);
    vi.clearAllTimers();
    const reduced = await runTurnWithAnimator(true);

    expect(reduced.snapshots).toEqual(normal.snapshots);
    expect(reduced.finalState.currentPokemon1?.hp).toBeLessThan(400);
    expect(reduced.finalState.currentPokemon2?.hp).toBeLessThan(400);
    expect(reduced.finalState.currentPokemon1?.hp).toBe(normal.finalState.currentPokemon1?.hp);
    expect(reduced.finalState.currentPokemon2?.hp).toBe(normal.finalState.currentPokemon2?.hp);
    expect(reduced.finalState.prngState).toEqual(normal.finalState.prngState);
  });

  it('abortar durante uma animação normal não deixa escrita tardia', async () => {
    setReducedMotion(false);
    const controller = new AbortController();
    const state = createBattleState();
    const uiActions = { setAnimationState: vi.fn() };
    const animation = TurnAnimator.processStep(
      { state, logs: [], phase: 'before-action', activeActorId: state.currentPokemon1?.id, actionType: 'move' },
      uiActions,
      1,
      controller.signal,
    );

    controller.abort();
    uiActions.setAnimationState.mockClear();
    await vi.runAllTimersAsync();
    await animation;

    expect(uiActions.setAnimationState).not.toHaveBeenCalled();
  });

  it('atraso condicionado ao movimento reduzido zera pausas não essenciais', () => {
    setReducedMotion(true);
    expect(getMotionAwareDelay(1800)).toBe(0);
    setReducedMotion(false);
    expect(getMotionAwareDelay(1800)).toBe(1800);
  });

  it('BagModal resolve a sequência automática da IA sem timers pendentes', async () => {
    setReducedMotion(true);
    const pokemon = createPokemon({ id: 25, name: 'Pikachu', hp: 50, maxHP: 100 });
    await act(async () => {
      root = createRoot(container);
      root.render(
        <BagModal
          inventory={createPlayerInventory({ items: [createBagItem({ id: 'potion' })] })}
          team={[pokemon]}
          aiSelection={{ itemId: 'potion', targetId: 25, isGive: false }}
          onUseItem={vi.fn()}
          onGiveItem={vi.fn()}
          onCancel={vi.fn()}
        />,
      );
    });

    expect(vi.getTimerCount()).toBe(0);
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Usar em quem?');
  });

  it('CSS reduz animações e transições não essenciais', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf-8');
    expect(html).toContain('prefers-reduced-motion: reduce');
    expect(html).toMatch(/animation:\s*none\s*!important/);
    expect(html).toMatch(/transition:\s*none\s*!important/);
  });
});
