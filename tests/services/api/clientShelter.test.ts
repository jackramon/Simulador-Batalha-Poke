import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMoveDetails } from '../../../services/api/client';
import { saveToCache } from '../../../services/api/cache';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../../data/translations';
import type { Move } from '../../../types';

// O cache `move_details_v2_<url>` continua sendo a fonte dos golpes já buscados, mas a
// leitura agora atualiza o efeito local a partir do dicionário atual: um registro antigo
// de shelter, gravado sem o rótulo defense-up, passa a exibi-lo sem novo fetch.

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

const MOVE_URL = 'https://pokeapi.co/api/v2/move/shelter/';
const CACHE_KEY = `poke_v1_move_details_v2_${MOVE_URL}`;

const createPokeapiMove = () => ({
  name: 'shelter',
  power: null,
  accuracy: null,
  priority: 0,
  pp: 10,
  type: { name: 'steel' },
  damage_class: { name: 'status' },
  names: [{ language: { name: 'en' }, name: 'Shelter' }],
  flavor_text_entries: [
    {
      language: { name: 'en' },
      flavor_text: 'The user makes its skin as hard as an iron shield.\n',
    },
  ],
});

const createLegacyCachedMove = (): Move => ({
  name: 'shelter',
  displayName: 'Shelter',
  power: 0,
  type: 'steel',
  accuracy: 100,
  isStatus: true,
  damageClass: 'status',
  description: 'Descrição antiga sem efeito visual.',
  uses: 10,
  maxUses: 10,
  pp: 10,
  priority: 0,
});

describe('fetchMoveDetails de Shelter', () => {
  beforeEach(async () => {
    cacheState.clear();
    await saveToCache(CACHE_KEY.slice('poke_v1_'.length), createLegacyCachedMove());

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        expect(url).toBe(MOVE_URL);
        return {
          ok: true,
          json: async () => createPokeapiMove(),
        } as unknown as Response;
      }),
    );
  });

  it('movimento antigo do cache sem efeito recebe o efeito atual do dicionário', async () => {
    const move = await fetchMoveDetails(MOVE_URL);

    expect(move).toMatchObject({
      name: 'shelter',
      displayName: 'Abrigo',
      description: MOVE_DESCRIPTIONS['shelter'],
      power: 0,
      accuracy: 100,
      priority: 0,
      type: 'steel',
      damageClass: 'status',
      isStatus: true,
      pp: 10,
      effect: { status: 'defense-up', chance: 100 },
    });

    const fetchSpy = vi.mocked(globalThis.fetch);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('segunda chamada continua vindo do cache, sem novo fetch, preservando tradução e PP', async () => {
    const first = await fetchMoveDetails(MOVE_URL);
    const fetchSpy = vi.mocked(globalThis.fetch);
    fetchSpy.mockClear();

    const second = await fetchMoveDetails(MOVE_URL);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(second).toEqual(first);
    expect(second?.displayName).toBe(MOVE_TRANSLATIONS['shelter']);
    expect(second?.description).toBe(MOVE_DESCRIPTIONS['shelter']);
    expect(second?.effect).toEqual({ status: 'defense-up', chance: 100 });
    expect(second?.pp).toBe(10);
    expect(second?.uses).toBe(10);
    expect(second?.maxUses).toBe(10);
  });
});