import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POKEMON_LIST } from '../../data/pokedex_list';

const { fetchRawMock, moveDetailsMock } = vi.hoisted(() => ({
  fetchRawMock: vi.fn(),
  moveDetailsMock: vi.fn(),
}));
vi.mock('../../services/api/client', () => ({
  fetchRawPokemonData: fetchRawMock,
  fetchMoveDetails: moveDetailsMock,
  POKEAPI_NAME_MAP: {},
}));

import { fetchPokemonData, fetchTeam, formatPokemonName } from '../../services/api/factory';
import { parseShowdownTeam, exportShowdownTeam } from '../../services/showdownParser';
import { createPokemon } from '../factories';

// Castform como família de UMA espécie: só a forma base é selecionável/
// sorteável/gerável; as outras nascem da Previsão em batalha. Slugs legados
// (castform-sunny etc.) resolvem para a base em qualquer entrada.

const CASTFORM_FORMS = ['castform-sunny', 'castform-rainy', 'castform-snowy'];

const createRaw = (identifier: string | number) => {
  const slug = String(identifier).toLowerCase();
  const isCastform = slug.startsWith('castform');
  const data: Record<string, unknown> = {
    id: isCastform ? 351 : 1,
    name: isCastform ? 'castform' : slug,
    species: { name: isCastform ? 'castform' : slug },
    weight: 8,
    types: [{ type: { name: 'normal' } }],
    abilities: [{ ability: { name: 'forecast' } }, { ability: { name: 'run-away' } }],
    stats: ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'].map((name) => ({
      base_stat: 70,
      stat: { name },
    })),
    moves: [
      {
        move: { name: 'tackle', url: 'https://pokeapi.co/api/v2/move/tackle/' },
        version_group_details: [{ move_learn_method: { name: 'level-up' } }],
      },
      {
        move: { name: 'rain-dance', url: 'https://pokeapi.co/api/v2/move/rain-dance/' },
        version_group_details: [{ move_learn_method: { name: 'level-up' } }],
      },
    ],
    held_items: [],
    cries: { latest: null, legacy: null },
    sprites: {
      front_default: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/351.png',
      back_default: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/back/351.png',
      front_shiny: null,
      back_shiny: null,
      other: {
        'official-artwork': {
          front_default: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/351.png',
          front_shiny: null,
        },
      },
    },
  };
  return data;
};

const createMoveDetails = (url: string) => {
  const name = String(url).split('/').filter(Boolean).pop() ?? 'tackle';
  return {
    name,
    displayName: name === 'rain-dance' ? 'Dança da Chuva' : 'Investida',
    power: name === 'rain-dance' ? 0 : 40,
    type: name === 'rain-dance' ? 'water' : 'normal',
    accuracy: 100,
    isStatus: name === 'rain-dance',
    damageClass: name === 'rain-dance' ? 'status' : 'physical',
    description: '',
    uses: 0,
    maxUses: 0,
    pp: 35,
    priority: 0,
  };
};

const requestedSpecies = (): string[] => fetchRawMock.mock.calls.map((call) => String(call[0]).toLowerCase());

describe('Castform — seleção, sorteio e parsers (só a base)', () => {
  beforeEach(() => {
    fetchRawMock.mockReset();
    moveDetailsMock.mockReset();
    fetchRawMock.mockImplementation((identifier: string | number) => createRaw(identifier));
    moveDetailsMock.mockImplementation((url: string) => createMoveDetails(url));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('POKEMON_LIST não expõe as formas de clima', () => {
    for (const form of CASTFORM_FORMS) {
      expect(POKEMON_LIST).not.toContain(form);
    }
    expect(POKEMON_LIST).toContain('castform');
  });

  it('fetchPokemonData com slug de forma resolve para a base Castform Normal', async () => {
    for (const form of CASTFORM_FORMS) {
      fetchRawMock.mockClear();
      const pokemon = await fetchPokemonData(form, false, false, false, false, false);
      expect(pokemon.speciesId).toBe('castform');
      expect(pokemon.name).toBe('Castform');
      expect(pokemon.types).toEqual(['normal']);
      expect(requestedSpecies()).toContain('castform');
      expect(requestedSpecies()).not.toContain(form);
    }
  });

  it('sorteio aleatório nunca pede slug de forma de Castform', async () => {
    // LCG determinístico (como em fetchTeamRandomCategory): Math.random
    // constante faria o sorteio escolher sempre a mesma espécie.
    let rngState = 20260701;
    const rngSpy = vi.spyOn(Math, 'random').mockImplementation(() => {
      rngState = (rngState * 1103515245 + 12345) % 2147483648;
      return rngState / 2147483648;
    });
    try {
      const team = await fetchTeam(6, 'random', '', true, false, false, true, 1, 'all');
      expect(team).toHaveLength(6);
      for (const form of CASTFORM_FORMS) {
        expect(requestedSpecies()).not.toContain(form);
      }
    } finally {
      rngSpy.mockRestore();
    }
  });

  it('nomes exibidos das formas mapeiam de volta para a base', async () => {
    expect(formatPokemonName('castform-sunny')).toBe('Castform Forma Ensolarada');
    expect(formatPokemonName('castform-rainy')).toBe('Castform Forma Chuvosa');
    expect(formatPokemonName('castform-snowy')).toBe('Castform Forma De Neve');
    expect(formatPokemonName('castform')).toBe('Castform');

    for (const displayName of ['Castform Forma Ensolarada', 'Castform Forma Chuvosa', 'Castform Forma de Neve']) {
      const team = await parseShowdownTeam(`${displayName}\nAbility: Forecast\n- Tackle`, { playerNum: 1 });
      expect(team).toHaveLength(1);
      expect(team[0].speciesId).toBe('castform');
      expect(team[0].name).toBe('Castform');
      expect(team[0].ability).toBe('forecast');
    }
  });

  it('exportação Showdown usa sempre a espécie base, nunca a forma sazonal', async () => {
    const sunny = createPokemon({
      id: 351,
      name: 'Castform Forma Ensolarada',
      speciesId: 'castform-sunny',
      ability: 'forecast',
      types: ['fire'],
      moves: [
        {
          name: 'tackle',
          displayName: 'Investida',
          power: 40,
          type: 'normal',
          accuracy: 100,
          isStatus: false,
          damageClass: 'physical',
          description: '',
          uses: 35,
          maxUses: 35,
        },
      ],
    });
    const text = exportShowdownTeam([sunny]);
    expect(text.toLowerCase()).toContain('castform');
    expect(text).not.toContain('castform-sunny');
    expect(text).not.toContain('Forma Ensolarada');
  });
});
