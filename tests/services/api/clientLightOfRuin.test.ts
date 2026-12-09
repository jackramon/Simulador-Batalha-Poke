import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMoveDetails } from '../../../services/api/client';
import { saveToCache } from '../../../services/api/cache';
import type { Move } from '../../../types';

// O cache de detalhes de golpe foi versionado: `move_details_v2_<url>` impede que um
// registro antigo, gravado sem os campos de recuo, continue sendo aceito sem os novos dados.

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

const MOVE_URL = 'https://pokeapi.co/api/v2/move/light-of-ruin/';
const OLD_CACHE_KEY = `poke_v1_move_details_${MOVE_URL}`;
const NEW_CACHE_KEY = `poke_v1_move_details_v2_${MOVE_URL}`;

const createPokeapiMove = () => ({
  name: 'light-of-ruin',
  power: 140,
  accuracy: 90,
  priority: 0,
  pp: 5,
  type: { name: 'fairy' },
  damage_class: { name: 'special' },
  names: [{ language: { name: 'en' }, name: 'Light of Ruin' }],
  flavor_text_entries: [
    {
      language: { name: 'en' },
      flavor_text: 'The user emits a destructive light.\n',
    },
  ],
});

const createLegacyCachedMove = (): Move => ({
  name: 'light-of-ruin',
  displayName: 'Light of Ruin',
  power: 0,
  type: 'fairy',
  accuracy: 0,
  isStatus: false,
  damageClass: 'special',
  description: 'Descrição antiga sem recuo.',
  uses: 0,
  maxUses: 0,
});

describe('fetchMoveDetails de Light of Ruin', () => {
  beforeEach(async () => {
    cacheState.clear();
    await saveToCache(`move_details_${MOVE_URL}`, createLegacyCachedMove());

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

  it('ignora o cache antigo e retorna recoilType/recoilValue novos', async () => {
    const move = await fetchMoveDetails(MOVE_URL);

    expect(move).toMatchObject({
      name: 'light-of-ruin',
      displayName: 'Luz da Ruína',
      description: 'O usuário libera uma luz arrasadora, mas sofre dano igual à metade do dano causado no alvo.',
      power: 140,
      accuracy: 90,
      priority: 0,
      type: 'fairy',
      damageClass: 'special',
      isStatus: false,
      pp: 5,
      recoilType: 'damage',
      recoilValue: 0.5,
    });

    expect(cacheState.has(OLD_CACHE_KEY)).toBe(true);
    expect(cacheState.has(NEW_CACHE_KEY)).toBe(true);
  });

  it('usa a nova versão de cache e mantém a tradução aplicada', async () => {
    const first = await fetchMoveDetails(MOVE_URL);
    const fetchSpy = vi.mocked(globalThis.fetch);
    fetchSpy.mockClear();

    const second = await fetchMoveDetails(MOVE_URL);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(second).toEqual(first);
    expect(second?.recoilType).toBe('damage');
    expect(second?.recoilValue).toBe(0.5);
    expect(second?.displayName).toBe('Luz da Ruína');
  });
});