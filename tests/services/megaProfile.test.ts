import { describe, expect, it } from 'vitest';
import {
  buildMegaProfile,
  canMegaEvolveForPokemon,
  resolveMegaTarget,
} from '../../services/megaProfile';

// Construtor único do perfil Mega: as três hidratações (factory, useBattleState
// e Construtor) passaram a consumir estas funções, então o contrato é testado
// aqui com dados da PokeAPI simulados, sem rede.

const createRawMega = (options: {
  name: string;
  types?: string[];
  abilities?: string[];
  stats?: Partial<Record<'hp' | 'attack' | 'defense' | 'special-attack' | 'special-defense' | 'speed', number>>;
  weight?: number;
  artwork?: string | null;
  artworkShiny?: string | null;
  front?: string | null;
  back?: string | null;
  backShiny?: string | null;
}) => {
  const stats = {
    hp: 80,
    attack: 90,
    defense: 100,
    'special-attack': 110,
    'special-defense': 120,
    speed: 130,
    ...options.stats,
  };

  return {
    name: options.name,
    weight: options.weight ?? 900,
    types: (options.types ?? ['fairy']).map(type => ({ type: { name: type } })),
    abilities: (options.abilities ?? ['magic-bounce']).map(ability => ({ ability: { name: ability } })),
    stats: Object.entries(stats).map(([statName, base]) => ({ base_stat: base, stat: { name: statName } })),
    sprites: {
      front_default: options.front ?? 'front-default.png',
      back_default: options.back ?? null,
      back_shiny: options.backShiny ?? 'back-shiny.png',
      front_shiny: 'front-shiny.png',
      other: {
        'official-artwork': {
          front_default: options.artwork === undefined ? 'artwork.png' : options.artwork,
          front_shiny: options.artworkShiny === undefined ? 'artwork-shiny.png' : options.artworkShiny,
        },
      },
    },
  };
};

describe('resolveMegaTarget', () => {
  it('responde o endpoint e a pedra de uma Mega de Legends Z-A', () => {
    expect(resolveMegaTarget({ speciesId: 'clefable', name: 'Clefable', heldItem: 'clefablite' }))
      .toEqual({ stoneId: 'clefablite', apiName: 'clefable-mega' });
  });

  it('prioriza speciesId sobre o nome exibido', () => {
    expect(resolveMegaTarget({ speciesId: 'charizard', name: 'Mega Charizard X', heldItem: 'charizardite-y' })?.apiName)
      .toBe('charizard-mega-y');
    expect(resolveMegaTarget({ speciesId: 'floette-eternal', name: 'Floette', heldItem: 'floettite' })?.apiName)
      .toBe('floette-mega');
  });

  it('devolve null sem pedra, com item comum ou com espécie incompatível', () => {
    expect(resolveMegaTarget({ speciesId: 'charizard', heldItem: null })).toBeNull();
    expect(resolveMegaTarget({ speciesId: 'charizard', heldItem: 'leftovers' })).toBeNull();
    expect(resolveMegaTarget({ speciesId: 'floette', heldItem: 'floettite' })).toBeNull();
    expect(resolveMegaTarget({ speciesId: 'zygarde-50', heldItem: 'zygardite' })).toBeNull();
    expect(resolveMegaTarget({ speciesId: 'slowbro-galar', heldItem: 'slowbronite' })).toBeNull();
    expect(resolveMegaTarget({ speciesId: 'charizard', heldItem: 'venusaurite' })).toBeNull();
  });

  it('serve de guarda para o botão Mega da batalha', () => {
    expect(canMegaEvolveForPokemon({ speciesId: 'absol', name: 'Absol', heldItem: 'absolite-z' })).toBe(true);
    expect(canMegaEvolveForPokemon({ speciesId: 'absol', name: 'Absol', heldItem: 'leftovers' })).toBe(false);
    expect(canMegaEvolveForPokemon({ speciesId: 'zygarde-10', name: 'Zygarde', heldItem: 'zygardite' })).toBe(false);
    expect(canMegaEvolveForPokemon({ speciesId: 'zygarde-complete', name: 'Zygarde', heldItem: 'zygardite' })).toBe(true);
  });

  [
    { species: 'sableye', name: 'Sableye', legacyId: 'sableyeite', canonicalId: 'sablenite', apiName: 'sableye-mega' },
    { species: 'mawile', name: 'Mawile', legacyId: 'mawileite', canonicalId: 'mawilite', apiName: 'mawile-mega' },
  ].forEach(({ species, name, legacyId, canonicalId, apiName }) => {
    it(`reconhece ${legacyId} como apelio de ${canonicalId} sem reescrever o estado salvo`, () => {
      const savedPokemon = { speciesId: species, name, heldItem: legacyId };

      expect(resolveMegaTarget(savedPokemon)).toEqual({ stoneId: canonicalId, apiName });
      expect(canMegaEvolveForPokemon(savedPokemon)).toBe(true);
      expect(savedPokemon.heldItem).toBe(legacyId);
    });
  });
});

describe('buildMegaProfile', () => {
  it('carrega stats, tipos, habilidade e sprites do endpoint Mega', () => {
    const profile = buildMegaProfile(createRawMega({ name: 'clefable-mega', types: ['fairy', 'flying'] }), {
      displayName: 'Clefable',
      stoneId: 'clefablite',
    });

    expect(profile.name).toBe('Mega Clefable');
    expect(profile.types).toEqual(['fairy', 'flying']);
    expect(profile.ability).toBe('magic-bounce');
    expect(profile.stats).toEqual({ hp: 80, attack: 90, defense: 100, spAttack: 110, spDefense: 120, speed: 130 });
    expect(profile.spriteUrl).toBe('artwork.png');
    expect(profile.pixelSpriteUrl).toBe('front-default.png');
    expect(profile.weight).toBe(900);
  });

  it('usa o sprite frontal como costas quando o endpoint não tem back', () => {
    const profile = buildMegaProfile(createRawMega({ name: 'raichu-mega-x' }), {
      displayName: 'Raichu',
      stoneId: 'raichunite-x',
    });
    expect(profile.name).toBe('Mega Raichu X');
    expect(profile.backSpriteUrl).toBe('front-default.png');
  });

  it('troca as três URLs de sprite no shiny', () => {
    const profile = buildMegaProfile(createRawMega({ name: 'absol-mega-z' }), {
      displayName: 'Absol',
      stoneId: 'absolite-z',
      isShiny: true,
    });
    expect(profile.name).toBe('Mega Absol Z');
    expect(profile.spriteUrl).toBe('artwork-shiny.png');
    expect(profile.backSpriteUrl).toBe('back-shiny.png');
    expect(profile.pixelSpriteUrl).toBe('front-shiny.png');
  });

  it('mantém a habilidade base quando a forma Mega chega sem habilidade', () => {
    const profile = buildMegaProfile(createRawMega({ name: 'zygarde-mega', abilities: [] }), {
      displayName: 'Zygarde',
      stoneId: 'zygardite',
      fallbackAbility: 'power-construct',
    });
    expect(profile.ability).toBe('power-construct');
  });

  it('preserva o comportamento das Megas clássicas', () => {
    const profile = buildMegaProfile(createRawMega({ name: 'charizard-mega-y', types: ['fire', 'flying'], abilities: ['drought'] }), {
      displayName: 'Charizard',
      stoneId: 'charizardite-y',
    });
    expect(profile.name).toBe('Mega Charizard Y');
    expect(profile.types).toEqual(['fire', 'flying']);
    expect(profile.ability).toBe('drought');
  });

  it('não herda campos de apresentação do endpoint (nome vem do rótulo)', () => {
    const profile = buildMegaProfile(createRawMega({ name: 'meowstic-female-mega', weight: 0 }), {
      displayName: 'Meowstic',
      stoneId: 'meowsticite',
    });
    expect(profile.name).toBe('Mega Meowstic');
    expect(profile.name).not.toContain('Female');
    expect(profile.weight).toBe(500);
  });
});