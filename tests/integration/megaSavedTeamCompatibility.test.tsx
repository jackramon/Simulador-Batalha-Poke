/** @vitest-environment happy-dom */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBattleState } from '../../hooks/useBattleState';
import { canMegaEvolveForPokemon } from '../../services/megaProfile';
import { fetchRawPokemonData } from '../../services/api';
import type { BattleState, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';

// Compatibilidade de leitura para times salvos antigos: `heldItem` antigo não é
// reescrito, mas precisa liberar o botão Mega e hidratar o perfil pelo endpoint
// canônico. A PokeAPI está sempre mockada; pedra incompatível não chama fetch.

vi.mock('../../services/api', () => ({
  fetchRawPokemonData: vi.fn(),
  fetchTeam: vi.fn(),
  clearApiCache: vi.fn(),
}));

const mockFetchRaw = vi.mocked(fetchRawPokemonData);

const createRawMega = (name: string) => ({
  id: 302,
  name,
  weight: 70,
  types: [{ type: { name: 'dark' } }, { type: { name: 'ghost' } }],
  abilities: [{ ability: { name: 'magic-bounce' } }],
  stats: ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed']
    .map(stat => ({ base_stat: 90, stat: { name: stat } })),
  sprites: {
    front_default: `front-${name}`,
    back_default: `back-${name}`,
    front_shiny: null,
    back_shiny: null,
    other: { 'official-artwork': { front_default: `art-${name}`, front_shiny: null } },
  },
});

const createSavedSableye = () => createPokemon({
  id: 302,
  name: 'Sableye',
  speciesId: 'sableye',
  instanceId: 'p1-slot-0',
  types: ['dark', 'ghost'],
  ability: 'magic-bounce',
  possibleAbilities: ['magic-bounce'],
  hp: 171,
  maxHP: 171,
  heldItem: 'sableyeite',
  hadItem: true,
  moves: [createMove({ name: 'shadow-ball', displayName: 'Bola Sombria', power: 80, type: 'ghost' })],
});

const createSavedCharizard = () => createPokemon({
  id: 6,
  name: 'Charizard',
  speciesId: 'charizard',
  instanceId: 'p1-slot-0',
  types: ['fire', 'flying'],
  ability: 'blaze',
  possibleAbilities: ['blaze'],
  hp: 200,
  maxHP: 200,
  heldItem: 'venusaurite',
  hadItem: true,
  moves: [createMove({ name: 'flamethrower', displayName: 'Lança Chamas', power: 90, type: 'fire' })],
});

const createSavedFoe = () => createPokemon({
  id: 25,
  name: 'Pikachu',
  speciesId: 'pikachu',
  instanceId: 'p2-slot-0',
  types: ['electric'],
  ability: 'static',
  possibleAbilities: ['static'],
  hp: 120,
  maxHP: 120,
  moves: [createMove({ name: 'thunderbolt', displayName: 'Choque do Trovão', power: 90, type: 'electric' })],
});

describe('hidratação Mega de times salvos antigos', () => {
  let renderer: TestRenderer.ReactTestRenderer | undefined;
  type BattleHook = ReturnType<typeof useBattleState>;
  let battle: BattleHook | undefined;

  const flushHydration = async () => {
    for (let cycle = 0; cycle < 5; cycle += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }
  };

  const mountSavedBattle = async (p1: Pokemon) => {
    const savedState = createBattleState([p1], [createSavedFoe()]);
    localStorage.clear();
    localStorage.setItem('poke_sim_battle_state', JSON.stringify(savedState));

    function Harness() {
      battle = useBattleState();
      return null;
    }

    await act(async () => {
      renderer = TestRenderer.create(React.createElement(Harness));
    });
    await flushHydration();
  };

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    mockFetchRaw.mockReset();
  });

  afterEach(async () => {
    if (renderer) {
      await act(async () => {
        renderer?.unmount();
      });
    }
    renderer = undefined;
    battle = undefined;
    localStorage.clear();
    vi.unstubAllGlobals();
    mockFetchRaw.mockReset();
  });

  it('lê sableyeite como apelio, hidrata o perfil e preserva o heldItem salvo', async () => {
    mockFetchRaw.mockResolvedValue(createRawMega('sableye-mega'));
    await mountSavedBattle(createSavedSableye());

    const active = battle?.state.currentPokemon1 ?? null;

    expect(active).not.toBeNull();
    expect(canMegaEvolveForPokemon(active!)).toBe(true);
    expect(mockFetchRaw).toHaveBeenCalledWith('sableye-mega');
    expect(mockFetchRaw).not.toHaveBeenCalledWith('sableyeite');
    expect(active?.megaProfile?.name).toBe('Mega Sableye');
    expect(active?.megaProfile?.ability).toBe('magic-bounce');
    expect(active).toBe(battle?.state.team1[0]);

    expect(active?.heldItem).toBe('sableyeite');
    expect(battle?.state.team1[0]?.heldItem).toBe('sableyeite');
    const persisted = JSON.parse(localStorage.getItem('poke_sim_battle_state')!) as BattleState;
    expect(persisted.team1[0]?.heldItem).toBe('sableyeite');
  });

  it('não chama a PokeAPI quando a pedra guardada é incompatível', async () => {
    await mountSavedBattle(createSavedCharizard());

    const active = battle?.state.currentPokemon1 ?? null;

    expect(active).not.toBeNull();
    expect(canMegaEvolveForPokemon(active!)).toBe(false);
    expect(active?.megaProfile).toBeUndefined();
    expect(active?.heldItem).toBe('venusaurite');
    expect(mockFetchRaw).not.toHaveBeenCalled();
  });
});