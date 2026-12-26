import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMoveDetails } from '../../../services/api/client';
import { saveToCache } from '../../../services/api/cache';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../../data/translations';
import type { Move } from '../../../types';

// Mesmo padrão de Shelter/Spacial Rend: o cache `move_details_v2_<url>`
// continua sendo a fonte, mas a leitura atualiza tradução e efeito a
// partir dos dicionários atuais — um registro antigo de v-create, gravado
// sem o rótulo v-create-drop, passa a exibi-lo sem novo fetch.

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

const MOVE_URL = 'https://pokeapi.co/api/v2/move/v-create/';
const CACHE_KEY = `poke_v1_move_details_v2_${MOVE_URL}`;

const createPokeapiMove = () => ({
  name: 'v-create',
  power: 180,
  accuracy: 95,
  priority: 0,
  pp: 5,
  type: { name: 'fire' },
  damage_class: { name: 'physical' },
  names: [{ language: { name: 'en' }, name: 'V-create' }],
  flavor_text_entries: [
    {
      language: { name: 'en' },
      flavor_text: 'With a hot flame on its forehead, the user hurls itself at its target.\n',
    },
  ],
});

const createLegacyCachedMove = (): Move => ({
  name: 'v-create',
  displayName: 'V-create',
  power: 180,
  type: 'fire',
  accuracy: 95,
  isStatus: false,
  damageClass: 'physical',
  description: 'Descrição antiga sem efeito visual.',
  uses: 5,
  maxUses: 5,
  pp: 5,
  priority: 0,
});

describe('fetchMoveDetails de V-create', () => {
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
      name: 'v-create',
      displayName: 'Criação V',
      description: MOVE_DESCRIPTIONS['v-create'],
      power: 180,
      accuracy: 95,
      priority: 0,
      type: 'fire',
      damageClass: 'physical',
      isStatus: false,
      pp: 5,
      effect: { status: 'v-create-drop', chance: 100 },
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
    expect(second?.displayName).toBe(MOVE_TRANSLATIONS['v-create']);
    expect(second?.description).toBe(MOVE_DESCRIPTIONS['v-create']);
    expect(second?.effect).toEqual({ status: 'v-create-drop', chance: 100 });
    expect(second?.pp).toBe(5);
    expect(second?.uses).toBe(5);
    expect(second?.maxUses).toBe(5);
  });
});
