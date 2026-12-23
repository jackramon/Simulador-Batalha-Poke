import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchRawMock, moveDetailsMock } = vi.hoisted(() => ({
  fetchRawMock: vi.fn(),
  moveDetailsMock: vi.fn(),
}));
vi.mock('../../../services/api/client', () => ({
  fetchRawPokemonData: fetchRawMock,
  fetchMoveDetails: moveDetailsMock,
  POKEAPI_NAME_MAP: {},
}));

import { fetchTeam } from '../../../services/api/factory';
import { isPokemonAllowed } from '../../../data/pokemonCategories';
import type { RandomPokemonCategory } from '../../../data/pokemonCategories';

// Filtragem do pool aleatório ANTES de qualquer requisição: o mock registra
// cada slug buscado e a asserção prova que nenhum bloqueado foi buscado.
// Math.random determinístico (LCG) apenas para reproduzir o sorteio do teste;
// não é o PRNG de batalha e não toca seed/cursor de replay.

const hashString = (value: string): number => {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

const createRaw = (identifier: string | number) => {
  const slug = String(identifier).toLowerCase();
  const hash = hashString(slug);
  return {
    id: typeof identifier === 'number' ? identifier : 1 + (hash % 1025),
    name: slug,
    species: { name: slug },
    weight: 100,
    types: [{ type: { name: 'normal' } }],
    abilities: [{ ability: { name: 'run-away' } }],
    stats: ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed']
      .map((name) => ({ base_stat: 60, stat: { name } })),
    moves: [
      { move: { name: 'tackle', url: 'https://pokeapi.co/api/v2/move/tackle/' }, version_group_details: [{ move_learn_method: { name: 'level-up' } }] },
      { move: { name: 'scratch', url: 'https://pokeapi.co/api/v2/move/scratch/' }, version_group_details: [{ move_learn_method: { name: 'level-up' } }] },
    ],
    held_items: [],
    cries: { latest: null, legacy: null },
    sprites: {
      front_default: `front-${slug}`,
      back_default: `back-${slug}`,
      front_shiny: null,
      back_shiny: null,
      other: { 'official-artwork': { front_default: `art-${slug}`, front_shiny: null } },
    },
  };
};

const createMove = (url: string) => {
  const name = String(url).split('/').filter(Boolean).pop() ?? 'tackle';
  return {
    name, displayName: name, power: 40, type: 'normal', accuracy: 100,
    isStatus: false, damageClass: 'physical', description: '', uses: 0, maxUses: 0, pp: 35, priority: 0,
  };
};

let rngState = 1;

const requestedSpecies = (): string[] =>
  fetchRawMock.mock.calls.map((call) => String(call[0]).toLowerCase());

const generate = (category: RandomPokemonCategory, count = 6) =>
  fetchTeam(count, 'random', '', true, false, false, true, 1, category);

describe('fetchTeam random — categoria de geração aleatória', () => {
  beforeEach(() => {
    fetchRawMock.mockReset();
    moveDetailsMock.mockReset();
    fetchRawMock.mockImplementation((identifier: string | number) => createRaw(identifier));
    moveDetailsMock.mockImplementation((url: string) => createMove(url));
    rngState = 20260701;
    vi.spyOn(Math, 'random').mockImplementation(() => {
      rngState = (rngState * 1103515245 + 12345) % 2147483648;
      return rngState / 2147483648;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('modo "Todos" mantém o comportamento atual (pool completo)', async () => {
    const team = await generate('all');

    expect(team).toHaveLength(6);
    expect(team.every((p) => isPokemonAllowed(p.speciesId, 'all'))).toBe(true);
    expect(new Set(requestedSpecies()).size).toBe(6);
  });

  it('omite o filtro e continua gerando normalmente (default seguro)', async () => {
    const team = await fetchTeam(3, 'random', '', true, false, false, true, 1);

    expect(team).toHaveLength(3);
  });

  it('apenas comuns: nenhum lendário/mítico/UB/paradoxo e nenhum fetch bloqueado', async () => {
    const team = await generate('common');

    expect(team).toHaveLength(6);
    for (const requested of requestedSpecies()) {
      expect(isPokemonAllowed(requested, 'common')).toBe(true);
    }
    for (const pokemon of team) {
      expect(isPokemonAllowed(pokemon.speciesId, 'common')).toBe(true);
    }
  });

  it('apenas lendários e míticos: só especiais (UB/paradoxos inclusos), sem comuns', async () => {
    const team = await generate('legendary-mythical');

    expect(team).toHaveLength(6);
    for (const requested of requestedSpecies()) {
      expect(isPokemonAllowed(requested, 'legendary-mythical')).toBe(true);
    }
    for (const pokemon of team) {
      expect(isPokemonAllowed(pokemon.speciesId, 'legendary-mythical')).toBe(true);
    }
  });

  it('respeita a blacklist de formas exclusivas de batalha no pool filtrado', async () => {
    const battleOnly = new Set([
      'palafin-hero', 'meloetta-pirouette', 'aegislash-blade', 'wishiwashi-school',
      'mimikyu-busted', 'eiscue-noice', 'morpeko-hangry', 'eternatus-eternamax',
      'terapagos-terastal', 'terapagos-stellar',
    ]);

    await generate('all');
    await generate('common');
    await generate('legendary-mythical');

    for (const requested of requestedSpecies()) {
      expect(battleOnly.has(requested)).toBe(false);
    }
  });

  it('não entra em loop infinito quando count excede o pool: entrega o que houver', async () => {
    const team = await generate('legendary-mythical', 500);

    // O pool especial da lista real tem bem menos de 500 entradas únicas;
    // o retorno é parcial, finito e sem repetidos, em vez de travar.
    expect(team.length).toBeGreaterThan(0);
    expect(team.length).toBeLessThan(500);
    expect(new Set(team.map((p) => p.speciesId)).size).toBe(team.length);
    expect(team.every((p) => isPokemonAllowed(p.speciesId, 'legendary-mythical'))).toBe(true);
  });

  it('modo manual ignora o filtro (busca exatamente o pedido)', async () => {
    const team = await fetchTeam(1, 'manual', 'bulbasaur', true, false, false, true, 1, 'legendary-mythical');

    expect(team).toHaveLength(1);
    expect(requestedSpecies()).toContain('bulbasaur');
  });
});
