import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMoveDetails } from '../../../services/api/client';
import { saveToCache } from '../../../services/api/cache';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../../data/translations';
import type { Move } from '../../../types';

// O cache `move_details_v2_<url>` continua sendo a fonte dos golpes já
// buscados, mas a leitura atualiza tradução, descrição e efeito a partir dos
// dicionários atuais: um registro antigo de gunk-shot, gravado sem o rótulo
// poison e com a descrição apenas com o nome, passa a exibi-los sem novo fetch.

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

const MOVE_URL = 'https://pokeapi.co/api/v2/move/gunk-shot/';
const CACHE_KEY = `poke_v1_move_details_v2_${MOVE_URL}`;

const createPokeapiMove = () => ({
  name: 'gunk-shot',
  power: 120,
  accuracy: 80,
  priority: 0,
  pp: 5,
  type: { name: 'poison' },
  damage_class: { name: 'physical' },
  names: [{ language: { name: 'en' }, name: 'Gunk Shot' }],
  flavor_text_entries: [
    {
      language: { name: 'en' },
      flavor_text: 'The user shoots filthy garbage at the target to attack. This may also poison the target.',
    },
  ],
});

const createLegacyCachedMove = (): Move => ({
  name: 'gunk-shot',
  displayName: 'Gunk Shot',
  power: 120,
  type: 'poison',
  accuracy: 80,
  isStatus: false,
  damageClass: 'physical',
  description: 'Tiro de Sujeira',
  uses: 5,
  maxUses: 5,
  pp: 5,
  priority: 0,
});

describe('fetchMoveDetails de Tiro de Sujeira', () => {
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

  it('registro antigo do cache sem efeito e só com o nome recebe descrição e efeito atuais', async () => {
    const move = await fetchMoveDetails(MOVE_URL);

    expect(move).toMatchObject({
      name: 'gunk-shot',
      displayName: 'Tiro de Sujeira',
      description: MOVE_DESCRIPTIONS['gunk-shot'],
      power: 120,
      accuracy: 80,
      priority: 0,
      type: 'poison',
      damageClass: 'physical',
      isStatus: false,
      pp: 5,
      effect: { status: 'poison', chance: 30 },
    });

    const fetchSpy = vi.mocked(globalThis.fetch);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('segunda chamada continua vindo do cache, sem novo fetch, preservando tradução, descrição e PP', async () => {
    const first = await fetchMoveDetails(MOVE_URL);
    const fetchSpy = vi.mocked(globalThis.fetch);
    fetchSpy.mockClear();

    const second = await fetchMoveDetails(MOVE_URL);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(second).toEqual(first);
    expect(second?.displayName).toBe(MOVE_TRANSLATIONS['gunk-shot']);
    expect(second?.description).toBe(MOVE_DESCRIPTIONS['gunk-shot']);
    expect(second?.effect).toEqual({ status: 'poison', chance: 30 });
    expect(second?.pp).toBe(5);
    expect(second?.uses).toBe(5);
    expect(second?.maxUses).toBe(5);
  });
});
