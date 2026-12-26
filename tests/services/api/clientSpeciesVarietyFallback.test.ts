import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  POKEAPI_BASE_URL,
  POKEAPI_NAME_MAP,
  POKEAPI_SPECIES_BASE_URL,
  fetchRawPokemonData,
} from '../../../services/api/client';
import { fetchTeam } from '../../../services/api/factory';
import { POKEMON_LIST } from '../../../data/pokedex_list';

// A PokeAPI passou a expor `/pokemon/jellicent` como 404 e a publicar o mesmo
// Pokémon sob a variedade padrão `jellicent-male`. O cliente precisa resolver
// a variedade pela espécie, manter o catálogo sincronizado e não abortar a
// formação do time por falhas transitórias (429/5xx) no lote inicial.

const cacheState = vi.hoisted(() => new Map<string, unknown>());

vi.mock('idb-keyval', () => ({
  get: (key: string) => Promise.resolve(cacheState.get(key) ?? null),
  set: (key: string, value: unknown) => {
    cacheState.set(key, value);
    return Promise.resolve();
  },
  clear: () => {
    cacheState.clear();
    return Promise.resolve();
  },
}));

const createRawPokemon = (name: string, id = 593) => ({
  id,
  name,
  species: { name: name.replace(/-male$|-female$/, '') },
  weight: 330,
  types: [{ type: { name: 'water' } }, { type: { name: 'ghost' } }],
  abilities: [{ ability: { name: 'cursed-body' } }],
  stats: ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed']
    .map(stat => ({ base_stat: 60, stat: { name: stat } })),
  moves: [
    { move: { name: 'shadow-ball', url: 'https://pokeapi.co/api/v2/move/shadow-ball/' }, version_group_details: [{ move_learn_method: { name: 'level-up' } }] },
    { move: { name: 'surf', url: 'https://pokeapi.co/api/v2/move/surf/' }, version_group_details: [{ move_learn_method: { name: 'level-up' } }] },
  ],
  held_items: [],
  cries: { latest: '', legacy: '' },
  sprites: {
    front_default: `front-${name}.png`,
    back_default: `back-${name}.png`,
    front_shiny: null,
    back_shiny: null,
    other: { 'official-artwork': { front_default: `art-${name}.png`, front_shiny: null } },
  },
});

const jsonResponse = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

const speciesResponse = (name: string) => ({
  varieties: [{ is_default: true, pokemon: { name } }],
});

describe('resolução de variedades e resiliência da PokeAPI', () => {
  beforeEach(() => {
    cacheState.clear();
    vi.unstubAllGlobals();
  });

  it('mantém o catálogo de sorteio mapeado para endpoints atualmente válidos', () => {
    // Slugs que a PokeAPI deixou de servir sob o nome da espécie/forma antiga.
    // Nenhum deles pode chegar ao fetch sem passar por POKEAPI_NAME_MAP.
    const retiredSlugs = [
      'cherrim-sunny',
      'dudunsparce',
      'maushold',
      'gimmighoul-chest',
      'jellicent',
      'frillish',
      'pyroar',
      'pyroar-female',
    ];
    const mapped = POKEMON_LIST.map(slug => POKEAPI_NAME_MAP[slug] ?? slug);
    expect(mapped.filter(slug => retiredSlugs.includes(slug))).toEqual([]);
    expect(POKEAPI_NAME_MAP['jellicent']).toBe('jellicent-male');
    expect(POKEAPI_NAME_MAP['frillish']).toBe('frillish-male');
    expect(POKEAPI_NAME_MAP['pyroar']).toBe('pyroar-male');
  });

  it('busca a variedade padrão via /pokemon-species quando /pokemon/<espécie> retorna 404', async () => {
    const payload = createRawPokemon('jellicent-male');
    const fetchMock = vi.fn(async (url: string) => {
      if (url === `${POKEAPI_BASE_URL}jellicent`) return jsonResponse(null, 404);
      if (url === `${POKEAPI_SPECIES_BASE_URL}jellicent`) return jsonResponse(speciesResponse('jellicent-male'));
      if (url === `${POKEAPI_BASE_URL}jellicent-male`) return jsonResponse(payload);
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    // Simula o catálogo antes do mapeamento explícito para provar que a
    // resolução dinâmica por /pokemon-species também cobre o slug da espécie.
    const mapped = POKEAPI_NAME_MAP['jellicent'];
    delete POKEAPI_NAME_MAP['jellicent'];
    try {
      const data = await fetchRawPokemonData('jellicent');
      expect(data.name).toBe('jellicent-male');
      expect(cacheState.has('poke_v1_pokemon_raw_jellicent')).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(3);
    } finally {
      POKEAPI_NAME_MAP['jellicent'] = mapped;
    }
  });

  it('usa diretamente a variedade mapeada sem requisição de espécie', async () => {
    const payload = createRawPokemon('jellicent-male');
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toBe(`${POKEAPI_BASE_URL}jellicent-male`);
      return jsonResponse(payload);
    });
    vi.stubGlobal('fetch', fetchMock);

    const data = await fetchRawPokemonData('jellicent');
    expect(data.name).toBe('jellicent-male');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('tenta novamente em falha transitória 503 sem trocar o Pokémon por outro', async () => {
    const payload = createRawPokemon('jellicent-male');
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toBe(`${POKEAPI_BASE_URL}jellicent-male`);
      return fetchMock.mock.calls.length === 1 ? jsonResponse(null, 503) : jsonResponse(payload);
    });
    vi.stubGlobal('fetch', fetchMock);

    const data = await fetchRawPokemonData('jellicent');
    expect(data.name).toBe('jellicent-male');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('continua rejeitando espécies inexistentes', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(null, 404));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchRawPokemonData('missingno')).rejects.toThrow('Pokémon missingno not found');
  });

  it('não aborta a montagem do time quando o sorteio cai em Jellicent', async () => {
    const payload = createRawPokemon('jellicent-male');
    const movePayload = (name: string) => ({
      name,
      power: 80,
      accuracy: 100,
      priority: 0,
      pp: 15,
      type: { name: 'ghost' },
      damage_class: { name: 'special' },
      names: [{ language: { name: 'en' }, name }],
      flavor_text_entries: [],
    });
    const fetchMock = vi.fn(async (url: string) => {
      if (url === `${POKEAPI_BASE_URL}jellicent-male`) return jsonResponse(payload);
      if (url.startsWith('https://pokeapi.co/api/v2/move/')) {
        return jsonResponse(movePayload(url.split('/').filter(Boolean).pop() ?? 'tackle'));
      }
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const team = await fetchTeam(1, 'manual', 'jellicent', false, false, false, false);
    expect(team).toHaveLength(1);
    expect(team[0].speciesId).toBe('jellicent-male');
    expect(team[0].moves.map(move => move.name)).toContain('shadow-ball');
  });
});
