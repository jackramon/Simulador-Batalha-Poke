import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMoveDetails } from '../../../services/api/client';
import { saveToCache } from '../../../services/api/cache';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../../data/translations';
import type { Move } from '../../../types';

// O cache `move_details_v2_<url>` continua sendo a fonte dos golpes já buscados, mas a
// leitura agora atualiza o efeito local a partir do dicionário atual: um registro antigo
// de spacial-rend, gravado sem o rótulo visual, passa a exibi-lo sem novo fetch.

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

const MOVE_URL = 'https://pokeapi.co/api/v2/move/spatial-rend/';
const CACHE_KEY = `poke_v1_move_details_v2_${MOVE_URL}`;

const createPokeapiMove = () => ({
  name: 'spacial-rend',
  power: 100,
  accuracy: 95,
  priority: 0,
  pp: 5,
  type: { name: 'dragon' },
  damage_class: { name: 'special' },
  names: [{ language: { name: 'en' }, name: 'Spacial Rend' }],
  flavor_text_entries: [
    {
      language: { name: 'en' },
      flavor_text: 'The user tears the target along with the space around it.\n',
    },
  ],
});

const createLegacyCachedMove = (): Move => ({
  name: 'spacial-rend',
  displayName: 'Spacial Rend',
  power: 100,
  type: 'dragon',
  accuracy: 95,
  isStatus: false,
  damageClass: 'special',
  description: 'Descrição antiga sem efeito visual.',
  uses: 5,
  maxUses: 5,
  pp: 5,
  priority: 0,
});

describe('fetchMoveDetails de Spacial Rend', () => {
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
      name: 'spacial-rend',
      displayName: 'Laceração Espacial',
      description: MOVE_DESCRIPTIONS['spacial-rend'],
      power: 100,
      accuracy: 95,
      priority: 0,
      type: 'dragon',
      damageClass: 'special',
      isStatus: false,
      pp: 5,
      effect: { status: 'high-crit', chance: 100 },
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
    expect(second?.displayName).toBe(MOVE_TRANSLATIONS['spacial-rend']);
    expect(second?.description).toBe(MOVE_DESCRIPTIONS['spacial-rend']);
    expect(second?.effect).toEqual({ status: 'high-crit', chance: 100 });
    expect(second?.pp).toBe(5);
    expect(second?.uses).toBe(5);
    expect(second?.maxUses).toBe(5);
  });
});