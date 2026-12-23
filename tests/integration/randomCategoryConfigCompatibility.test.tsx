/** @vitest-environment happy-dom */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBattleState } from '../../hooks/useBattleState';
import { fetchTeam } from '../../services/api';
import { createPokemon } from '../factories';

// Config antiga persistida (sem `randomPokemonCategory`) precisa hidratar
// como "Todos": o campo novo não pode mudar o comportamento de quem já tinha
// a configuração salva, nem quebrar o `startBattle` antigo.

vi.mock('../../services/api', () => ({
  fetchTeam: vi.fn(),
  fetchRawPokemonData: vi.fn(async () => null),
  clearApiCache: vi.fn(),
}));

const mockFetchTeam = vi.mocked(fetchTeam);

type BattleHook = ReturnType<typeof useBattleState>;

describe('config antiga sem categoria de geração aleatória', () => {
  let renderer: TestRenderer.ReactTestRenderer | undefined;
  let battle: BattleHook | undefined;

  const mount = async () => {
    function Harness() {
      battle = useBattleState();
      return null;
    }
    await act(async () => {
      renderer = TestRenderer.create(React.createElement(Harness));
    });
    await act(async () => { await Promise.resolve(); });
  };

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    localStorage.clear();
    mockFetchTeam.mockReset();
    mockFetchTeam.mockImplementation(async (_count: number, _mode: string, _input: string,
      _ivs: boolean, _levels: boolean, _mega: boolean, _items: boolean, playerNum: 1 | 2) => {
      void _mode; void _input;
      return [createPokemon({
        id: 25, name: 'Pikachu', speciesId: 'pikachu', instanceId: `p${playerNum}-slot-0`,
      })];
    });
  });

  afterEach(async () => {
    if (renderer) {
      await act(async () => { renderer?.unmount(); });
    }
    renderer = undefined;
    battle = undefined;
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('config salva sem o campo hidrata como "Todos"', async () => {
    localStorage.setItem('poke_sim_battle_config', JSON.stringify({
      p1Mode: 'random', p1TeamSize: 1, p1Input: '',
      p2Mode: 'random', p2TeamSize: 1, p2Input: '',
      opponentMode: 'manual', weatherEnabled: true, terrainEnabled: true,
      itemsEnabled: true, terastallizationEnabled: true, megaEvolutionEnabled: true,
      moveLimitEnabled: true, p1AutoMode: false, useLLM: false,
      randomIvs: true, randomLevels: false,
    }));

    await mount();

    expect(battle?.config.randomPokemonCategory).toBe('all');
  });

  it('repasse dos dois lados: startBattle envia a categoria ao fetchTeam de P1 e P2', async () => {
    localStorage.setItem('poke_sim_battle_config', JSON.stringify({
      p1Mode: 'random', p1TeamSize: 1, p1Input: '',
      p2Mode: 'random', p2TeamSize: 1, p2Input: '',
      opponentMode: 'manual', weatherEnabled: true, terrainEnabled: true,
      itemsEnabled: true, terastallizationEnabled: true, megaEvolutionEnabled: true,
      moveLimitEnabled: true, p1AutoMode: false, useLLM: false,
      randomIvs: true, randomLevels: false,
      randomPokemonCategory: 'common',
    }));

    await mount();
    await act(async () => { await battle!.startBattle(); });

    expect(mockFetchTeam).toHaveBeenCalledTimes(2);
    for (const call of mockFetchTeam.mock.calls) {
      expect(call[1]).toBe('random');
      expect(call[8]).toBe('common');
    }
    expect(mockFetchTeam.mock.calls.map((call) => call[7])).toEqual([1, 2]);
  });
});
