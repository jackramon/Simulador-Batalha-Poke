// @vitest-environment happy-dom
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { BattleSummaryScreen } from '../../components/BattleSummaryScreen';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createBattleState, createPokemon } from '../factories';
import { createBattleConfig } from './coordinator.helpers';

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

describe('resumo da batalha sem dependência de rede', () => {
  let container: HTMLDivElement;
  let root: Root | undefined;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    document.body.innerHTML = '';
    container = document.createElement('div');
    document.body.appendChild(container);
    localStorage.clear();
  });

  afterEach(async () => {
    if (root) await act(async () => root!.unmount());
    root = undefined;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('tela de vitória finalizada exibe o resumo diretamente, sem erro de chunk', async () => {
    const winner = createPokemon({ id: 1, name: 'Vitorioso', hp: 100, maxHP: 100 });
    const loser = createPokemon({ id: 2, name: 'Derrotado', hp: 0, maxHP: 100, isFainted: true });
    // LogEntry usa `message` (types.ts); `text` faria o resumo quebrar em runtime.
    const state = createBattleState([winner], [loser], {
      turn: 2,
      winner: 1,
      isBattleInProgress: false,
      waitingForAction: false,
      logs: [{ message: 'Vitorioso causou 83 de dano!', color: 'red' }],
    });
    const config = createBattleConfig();
    localStorage.setItem('poke_sim_battle_state', JSON.stringify(state));
    localStorage.setItem('poke_sim_battle_config', JSON.stringify(config));

    act(() => {
      root = createRoot(container);
      root.render(<App />);
    });
    await flush();

    expect(document.body.textContent).toContain('Equipe Vencedora');
    expect(document.body.textContent).toContain('Resumo da Batalha');
    expect(document.body.querySelector('[role="alert"]')).toBeNull();
  });

  it('BattleSummaryScreen é importado estaticamente a partir de App', async () => {
    const winner = createPokemon({ id: 1, name: 'Vitorioso', hp: 100, maxHP: 100 });
    const loser = createPokemon({ id: 2, name: 'Derrotado', hp: 0, maxHP: 100, isFainted: true });
    const state = createBattleState([winner], [loser], {
      turn: 2,
      winner: 1,
      isBattleInProgress: false,
      waitingForAction: false,
      logs: [{ message: 'Vitorioso causou 83 de dano!', color: 'red' }],
    });
    const config = createBattleConfig();
    localStorage.setItem('poke_sim_battle_state', JSON.stringify(state));
    localStorage.setItem('poke_sim_battle_config', JSON.stringify(config));

    act(() => {
      root = createRoot(container);
      root.render(<App />);
    });
    await flush();

    const mounted = Array.from(container.querySelectorAll('*')).some(
      (el) => el instanceof HTMLElement && el.innerHTML.includes('Vitorioso'),
    );
    expect(mounted).toBe(true);
    expect(BattleSummaryScreen).toBeTypeOf('function');

    const appSource = readFileSync(join(process.cwd(), 'App.tsx'), 'utf8');
    expect(appSource).toContain("import { BattleSummaryScreen } from './components/BattleSummaryScreen';");
    expect(appSource).not.toContain('loadBattleSummaryScreen');
    expect(appSource).not.toContain("import('./components/BattleSummaryScreen')");
  });
});
