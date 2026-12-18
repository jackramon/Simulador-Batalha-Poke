import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMoveDetails, fetchRawPokemonData } from '../../../services/api/client';
import { fetchPokemonData } from '../../../services/api/factory';

// Distribuição e hidratação da Mega no caminho da fábrica de equipes.
// A PokeAPI é sempre mockada: a suíte não faz rede.

vi.mock('../../../services/api/client', () => ({
  fetchRawPokemonData: vi.fn(),
  fetchMoveDetails: vi.fn(),
}));

const mockFetchRaw = vi.mocked(fetchRawPokemonData);
const mockFetchMove = vi.mocked(fetchMoveDetails);

type StatName = 'hp' | 'attack' | 'defense' | 'special-attack' | 'special-defense' | 'speed';

const createRawPokemon = (options: {
  name: string;
  id?: number;
  types?: string[];
  abilities?: string[];
  weight?: number;
  stats?: Partial<Record<StatName, number>>;
  spriteTag?: string;
}) => {
  const stats: Record<StatName, number> = {
    hp: 60,
    attack: 60,
    defense: 60,
    'special-attack': 60,
    'special-defense': 60,
    speed: 60,
    ...options.stats,
  };
  const tag = options.spriteTag ?? options.name;

  return {
    id: options.id ?? 1,
    name: options.name,
    species: { name: options.name },
    weight: options.weight ?? 400,
    types: (options.types ?? ['normal']).map(type => ({ type: { name: type } })),
    abilities: (options.abilities ?? ['run-away']).map(ability => ({ ability: { name: ability } })),
    stats: Object.entries(stats).map(([statName, base]) => ({ base_stat: base, stat: { name: statName } })),
    moves: [],
    held_items: [],
    cries: { latest: null, legacy: null },
    sprites: {
      front_default: `front-${tag}`,
      back_default: `back-${tag}`,
      front_shiny: `shiny-${tag}`,
      back_shiny: `back-shiny-${tag}`,
      other: { 'official-artwork': { front_default: `art-${tag}`, front_shiny: `art-shiny-${tag}` } },
    },
  };
};

/** Base + forma Mega registradas no mock, com stats/tipos/habilidade distintos. */
const registerMega = (baseName: string, megaName: string, options: {
  types?: string[];
  abilities?: string[];
  attack?: number;
  speed?: number;
} = {}) => {
  const payloadByName = new Map<string, any>();
  payloadByName.set(baseName, null); // preenchido pelo chamador
  mockFetchRaw.mockImplementation(async (identifier: string | number) => {
    const name = String(identifier);
    if (name === megaName) {
      return createRawPokemon({
        name: megaName,
        types: options.types ?? ['fairy'],
        abilities: options.abilities ?? ['magic-bounce'],
        stats: { attack: options.attack ?? 95, speed: options.speed ?? 120 },
        spriteTag: megaName,
      });
    }
    return createRawPokemon({ name });
  });
};

const load = (identifier: string, megaEnabled = true) =>
  fetchPokemonData(identifier, false, false, false, megaEnabled, false, false);

describe('fábrica de equipes — pedras Z-A e DLC Mega Dimension', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    mockFetchRaw.mockReset();
    mockFetchMove.mockReset();
  });

  it('carrega o perfil de uma Mega de Legends Z-A pelo endpoint correto', async () => {
    registerMega('clefable', 'clefable-mega', { types: ['fairy', 'flying'], abilities: ['magic-bounce'], attack: 95, speed: 120 });

    const pokemon = await load('clefable');

    expect(pokemon.heldItem).toBe('clefablite');
    expect(pokemon.speciesId).toBe('clefable');
    expect(mockFetchRaw).toHaveBeenCalledWith('clefable-mega');
    expect(pokemon.megaProfile?.name).toBe('Mega Clefable');
    expect(pokemon.megaProfile?.types).toEqual(['fairy', 'flying']);
    expect(pokemon.megaProfile?.ability).toBe('magic-bounce');
    expect(pokemon.megaProfile?.stats.attack).toBe(95);
    expect(pokemon.megaProfile?.spriteUrl).toBe('art-clefable-mega');
    expect(pokemon.megaProfile?.pixelSpriteUrl).toBe('front-clefable-mega');
  });

  it('gera perfis distintos para Raichu X e Raichu Y', async () => {
    const payload = (name: string, ability: string, attack: number) => createRawPokemon({
      name,
      types: ['electric'],
      abilities: [ability],
      stats: { attack },
      spriteTag: name,
    });
    mockFetchRaw.mockImplementation(async (identifier: string | number) => {
      const name = String(identifier);
      if (name === 'raichu-mega-x') return payload('raichu-mega-x', 'electric-surge', 135);
      if (name === 'raichu-mega-y') return payload('raichu-mega-y', 'no-guard', 100);
      return createRawPokemon({ name });
    });

    vi.spyOn(Math, 'random').mockReturnValue(0);
    const raichuX = await load('raichu');
    vi.spyOn(Math, 'random').mockReturnValue(0.6);
    const raichuY = await load('raichu');

    expect(raichuX.heldItem).toBe('raichunite-x');
    expect(raichuX.megaProfile?.name).toBe('Mega Raichu X');
    expect(raichuX.megaProfile?.ability).toBe('electric-surge');
    expect(raichuX.megaProfile?.stats.attack).toBe(135);

    expect(raichuY.heldItem).toBe('raichunite-y');
    expect(raichuY.megaProfile?.name).toBe('Mega Raichu Y');
    expect(raichuY.megaProfile?.ability).toBe('no-guard');
    expect(raichuY.megaProfile?.stats.attack).toBe(100);
  });

  it('nomeia as variantes Z com sufixo Z e endpoint próprio', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.6);
    registerMega('absol', 'absol-mega-z', { types: ['dark', 'ghost'], abilities: ['sharpness'] });

    const absol = await load('absol');

    expect(absol.heldItem).toBe('absolite-z');
    expect(mockFetchRaw).toHaveBeenCalledWith('absol-mega-z');
    expect(absol.megaProfile?.name).toBe('Mega Absol Z');
    expect(absol.megaProfile?.types).toEqual(['dark', 'ghost']);
  });

  it('usa o endpoint especial da Floette Eternal', async () => {
    registerMega('floette-eternal', 'floette-mega', { types: ['fairy'], abilities: ['fairy-aura'] });

    const floette = await load('floette-eternal');

    expect(floette.heldItem).toBe('floettite');
    expect(mockFetchRaw).toHaveBeenCalledWith('floette-mega');
    expect(mockFetchRaw).not.toHaveBeenCalledWith('floette-eternal-mega');
    expect(floette.megaProfile?.ability).toBe('fairy-aura');
  });

  it('só Mega Evolui Zygarde na Complete Forme, com endpoint e habilidade herdada', async () => {
    mockFetchRaw.mockImplementation(async (identifier: string | number) => {
      const name = String(identifier);
      if (name === 'zygarde-mega') {
        return createRawPokemon({ name, types: ['dragon', 'ground'], abilities: [], stats: { attack: 130 } });
      }
      return createRawPokemon({ name, types: ['dragon', 'ground'], abilities: ['power-construct'] });
    });

    const complete = await load('zygarde-complete');
    expect(complete.heldItem).toBe('zygardite');
    expect(mockFetchRaw).toHaveBeenCalledWith('zygarde-mega');
    expect(complete.megaProfile?.ability).toBe('power-construct');

    mockFetchRaw.mockClear();
    const fiftyPercent = await load('zygarde-50');
    expect(fiftyPercent.heldItem).not.toBe('zygardite');
    expect(fiftyPercent.megaProfile).toBeUndefined();
    expect(mockFetchRaw).not.toHaveBeenCalledWith('zygarde-mega');
  });

  it('resolve Meowstic masculino e feminino por speciesId', async () => {
    mockFetchRaw.mockImplementation(async (identifier: string | number) => {
      const name = String(identifier);
      if (name === 'meowstic-male-mega' || name === 'meowstic-female-mega') {
        return createRawPokemon({ name, types: ['psychic'], abilities: ['trace'], spriteTag: name });
      }
      return createRawPokemon({ name, types: ['psychic'], abilities: ['keen-eye'] });
    });

    const male = await load('meowstic-male');
    const female = await load('meowstic-female');

    expect(mockFetchRaw).toHaveBeenCalledWith('meowstic-male-mega');
    expect(mockFetchRaw).toHaveBeenCalledWith('meowstic-female-mega');
    expect(male.megaProfile?.spriteUrl).toBe('art-meowstic-male-mega');
    expect(female.megaProfile?.spriteUrl).toBe('art-meowstic-female-mega');
    expect(male.heldItem).toBe('meowsticite');
    expect(female.heldItem).toBe('meowsticite');
  });

  it('resolve Tatsugiri pela forma carregada', async () => {
    registerMega('tatsugiri-droopy', 'tatsugiri-droopy-mega', { types: ['dragon', 'water'], abilities: ['special-order'] });

    const tatsugiri = await load('tatsugiri-droopy');

    expect(mockFetchRaw).toHaveBeenCalledWith('tatsugiri-droopy-mega');
    expect(tatsugiri.megaProfile?.name).toContain('Mega Tatsugiri');
  });

  it('carrega o perfil da Magearna Original Color pelo endpoint específico', async () => {
    registerMega('magearna-original', 'magearna-original-mega', { types: ['steel', 'fairy'], abilities: ['soul-heart'], attack: 125, speed: 90 });

    const pokemon = await load('magearna-original');

    expect(pokemon.heldItem).toBe('magearnite');
    expect(mockFetchRaw).toHaveBeenCalledWith('magearna-original-mega');
    expect(pokemon.megaProfile?.name).toBe('Mega Magearna Original');
    expect(pokemon.megaProfile?.ability).toBe('soul-heart');
    expect(pokemon.megaProfile?.stats.attack).toBe(125);
  });

  ['pyroar', 'pyroar-male', 'pyroar-female'].forEach(speciesId => {
    it(`carrega o perfil Mega de ${speciesId} com pyroarite`, async () => {
      mockFetchRaw.mockImplementation(async (identifier: string | number) => {
        const name = String(identifier);
        if (name === 'pyroar-mega') {
          return createRawPokemon({ name, types: ['fire', 'dark'], abilities: ['intimidate'], stats: { attack: 130 } });
        }
        return createRawPokemon({ name, types: ['fire', 'dark'], abilities: ['rivalry'] });
      });

      const pyroar = await load(speciesId);

      expect(pyroar.heldItem).toBe('pyroarite');
      expect(mockFetchRaw).toHaveBeenCalledWith('pyroar-mega');
      expect(mockFetchRaw).not.toHaveBeenCalledWith('pyroar-female-mega');
      expect(pyroar.megaProfile?.name).toContain('Mega Pyroar');
      expect(pyroar.megaProfile?.ability).toBe('intimidate');
      expect(pyroar.megaProfile?.stats.attack).toBe(130);
    });
  });

  it('não cria perfil para espécie sem Mega (Floette comum) mesmo com a pedra', async () => {
    mockFetchRaw.mockImplementation(async (identifier: string | number) => createRawPokemon({ name: String(identifier) }));

    const floette = await load('floette');
    expect(floette.megaProfile).toBeUndefined();
    expect(mockFetchRaw).not.toHaveBeenCalledWith('floette-mega');
  });

  it('preserva as Megas clássicas (Charizard X, Mewtwo Y e Swampert)', async () => {
    mockFetchRaw.mockImplementation(async (identifier: string | number) => {
      const name = String(identifier);
      const abilities: Record<string, string> = {
        'charizard-mega-x': 'tough-claws',
        'charizard-mega-y': 'drought',
        'mewtwo-mega-y': 'insomnia',
        'swampert-mega': 'swift-swim',
      };
      if (abilities[name]) return createRawPokemon({ name, types: ['fire'], abilities: [abilities[name]] });
      return createRawPokemon({ name });
    });

    vi.spyOn(Math, 'random').mockReturnValue(0);
    const charizardX = await load('charizard');
    expect(charizardX.heldItem).toBe('charizardite-x');
    expect(charizardX.megaProfile?.name).toBe('Mega Charizard X');
    expect(charizardX.megaProfile?.ability).toBe('tough-claws');

    vi.spyOn(Math, 'random').mockReturnValue(0.6);
    const mewtwoY = await load('mewtwo');
    expect(mewtwoY.heldItem).toBe('mewtwonite-y');
    expect(mewtwoY.megaProfile?.name).toBe('Mega Mewtwo Y');
    expect(mewtwoY.megaProfile?.ability).toBe('insomnia');

    vi.spyOn(Math, 'random').mockReturnValue(0);
    const swampert = await load('swampert');
    expect(swampert.megaProfile?.name).toBe('Mega Swampert');
    expect(swampert.megaProfile?.ability).toBe('swift-swim');
  });

  it('não equipa pedra incompatível nem chama a PokeAPI por engano', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.6);
    mockFetchRaw.mockImplementation(async (identifier: string | number) => createRawPokemon({ name: String(identifier) }));

    const slowbroGalar = await load('slowbro-galar');

    expect(slowbroGalar.heldItem).not.toBe('slowbronite');
    expect(slowbroGalar.megaProfile).toBeUndefined();
    expect(mockFetchRaw).not.toHaveBeenCalledWith('slowbro-galar-mega');
  });
});