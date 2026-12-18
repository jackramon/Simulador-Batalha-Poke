import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMoveDetails } from '../../../services/api/client';
import { saveToCache } from '../../../services/api/cache';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../../data/translations';
import { MOVE_EFFECTS } from '../../../data/moves';
import type { Move } from '../../../types';

// O cache `move_details_v2_<url>` continua sendo a fonte dos golpes já buscados, mas a
// leitura atualiza o efeito local a partir do dicionário atual: um registro antigo de
// jaw-lock, gravado antes do efeito explícito, passa a exibi-lo sem novo fetch.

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

const MOVE_URL = 'https://pokeapi.co/api/v2/move/jaw-lock/';
const CACHE_KEY = `poke_v1_move_details_v2_${MOVE_URL}`;

const createPokeapiMove = () => ({
  name: 'jaw-lock',
  power: 80,
  accuracy: 100,
  priority: 0,
  pp: 10,
  type: { name: 'dark' },
  damage_class: { name: 'physical' },
  names: [{ language: { name: 'en' }, name: 'Jaw Lock' }],
  flavor_text_entries: [
    {
      language: { name: 'en' },
      flavor_text: 'This move prevents the user and the target from switching out until either of them leaves the field.\n',
    },
  ],
});

const createLegacyCachedMove = (): Move => ({
  name: 'jaw-lock',
  displayName: 'Jaw Lock',
  power: 80,
  type: 'dark',
  accuracy: 100,
  isStatus: false,
  damageClass: 'physical',
  description: 'Descrição antiga sem o efeito de aprisionamento.',
  uses: 10,
  maxUses: 10,
  pp: 10,
  priority: 0,
});

describe('fetchMoveDetails de Trava de Mandíbula', () => {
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

  it('registro antigo do cache sem efeito recebe o efeito atual do dicionário', async () => {
    const move = await fetchMoveDetails(MOVE_URL);

    expect(move).toMatchObject({
      name: 'jaw-lock',
      displayName: 'Trava de Mandíbula',
      description: MOVE_DESCRIPTIONS['jaw-lock'],
      power: 80,
      accuracy: 100,
      priority: 0,
      type: 'dark',
      damageClass: 'physical',
      isStatus: false,
      pp: 10,
      effect: { status: 'jaw-lock-trap', chance: 100 },
    });

    const fetchSpy = vi.mocked(globalThis.fetch);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('segunda chamada continua vindo do cache, preservando tradução e PP', async () => {
    const first = await fetchMoveDetails(MOVE_URL);
    const fetchSpy = vi.mocked(globalThis.fetch);
    fetchSpy.mockClear();

    const second = await fetchMoveDetails(MOVE_URL);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(second).toEqual(first);
    expect(second?.displayName).toBe(MOVE_TRANSLATIONS['jaw-lock']);
    expect(second?.description).toBe(MOVE_DESCRIPTIONS['jaw-lock']);
    expect(second?.effect).toEqual(MOVE_EFFECTS['jaw-lock']);
    expect(second?.pp).toBe(10);
    expect(second?.uses).toBe(10);
    expect(second?.maxUses).toBe(10);
  });
});