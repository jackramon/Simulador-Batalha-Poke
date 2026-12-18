import { describe, expect, it } from 'vitest';
import { ITEMS_DATA } from '../../data/items';
import {
  MEGA_STONE_DEFINITIONS,
  MEGA_STONE_ITEMS,
  MEGA_STONES,
  MEGA_STONE_SPECIES,
  POKEMON_TO_MEGA_STONES,
  canUseMegaStone,
  getMegaApiName,
  getMegaProfileName,
  getMegaStonesForPokemon,
  getMegaStonesForSpecies,
  getMegaVariant,
  toSpeciesSlug,
} from '../../data/items/megaStones';
import pokeapiCatalog from '../fixtures/pokeapiMegaCatalog.json';

// Catálogo de Mega Evoluções conferido contra a PokeAPI real.
// O fixture `pokeapiMegaCatalog.json` é a fotografia das consultas a
// https://pokeapi.co/api/v2/pokemon/ e .../item/ (nomes de formas Mega e de pedras).
// A suíte continua offline: nada aqui dispara rede.

const certifiedItems = new Set(pokeapiCatalog.itemIds);
const certifiedForms = new Set(pokeapiCatalog.formIds);
const stoneIds = Object.keys(MEGA_STONES);
const speciesOf = (stoneId: string) => MEGA_STONE_SPECIES[stoneId] ?? [];

describe('catálogo de pedras Mega contra a PokeAPI', () => {
  it('toda pedra do catálogo existe como item na PokeAPI', () => {
    const missing = stoneIds.filter(id => !certifiedItems.has(id));
    expect(missing).toEqual([]);
    expect(stoneIds.length).toBeGreaterThanOrEqual(92);
  });

  it('toda forma Mega resolvida existe como Pokémon na PokeAPI', () => {
    const missing: string[] = [];
    stoneIds.forEach(stoneId => {
      expect(speciesOf(stoneId).length).toBeGreaterThan(0);
      speciesOf(stoneId).forEach(speciesId => {
        const apiName = getMegaApiName(speciesId, stoneId);
        if (!apiName || !certifiedForms.has(apiName)) missing.push(`${stoneId} -> ${speciesId} -> ${apiName}`);
      });
    });
    expect(missing).toEqual([]);
  });

  it('substitui os ids inválidos de Sableye e Mawile pelos ids oficiais', () => {
    expect(MEGA_STONES).toHaveProperty('sablenite');
    expect(MEGA_STONES).not.toHaveProperty('sableyeite');
    expect(MEGA_STONES).toHaveProperty('mawilite');
    expect(MEGA_STONES).not.toHaveProperty('mawileite');
    expect(POKEMON_TO_MEGA_STONES['sableye']).toEqual(['sablenite']);
    expect(POKEMON_TO_MEGA_STONES['mawile']).toEqual(['mawilite']);
  });

  it('usa o id oficial Meganiumite em vez do id inventado Megiumite', () => {
    expect(MEGA_STONES).toHaveProperty('meganiumite');
    expect(MEGA_STONES).not.toHaveProperty('megiumite');
    expect(getMegaApiName('meganium', 'meganiumite')).toBe('meganium-mega');
  });

  it('POKEMON_TO_MEGA_STONES cobre todas as pedras e só aponta pedras válidas', () => {
    const distributed = new Set(Object.values(POKEMON_TO_MEGA_STONES).flat());
    const notDistributed = stoneIds.filter(id => !distributed.has(id));
    expect(notDistributed).toEqual([]);
    expect(Object.values(POKEMON_TO_MEGA_STONES).flat().filter(id => !MEGA_STONES[id])).toEqual([]);
  });

  it('cada definição declara sufixo e base consistentes com o mapa público', () => {
    Object.entries(MEGA_STONE_DEFINITIONS).forEach(([stoneId, definition]) => {
      expect(definition.suffix).toBe(MEGA_STONES[stoneId]);
      expect(definition.species.length).toBeGreaterThan(0);
    });
    expect(Object.keys(MEGA_STONE_DEFINITIONS).sort()).toEqual([...stoneIds].sort());
  });

  it('expõe as pedras novas como itens segurados da UI', () => {
    expect(MEGA_STONE_ITEMS['clefablite']?.name).toBe('Clefablite');
    expect(MEGA_STONE_ITEMS['raichunite-x']?.name).toBe('Raichunite X');
    expect(MEGA_STONE_ITEMS['absolite-z']?.name).toBe('Absolite Z');
    stoneIds.forEach(stoneId => {
      expect(ITEMS_DATA[stoneId]?.category).toBe('held');
    });
  });
});

describe('compatibilidade por speciesId', () => {
  it('resolve Magearna comum e Original Color com a mesma pedra', () => {
    expect(getMegaApiName('magearna', 'magearnite')).toBe('magearna-mega');
    expect(getMegaApiName('magearna-original', 'magearnite')).toBe('magearna-original-mega');
  });

  it('aceita Pyroar sem restrição de gênero e usa o mesmo endpoint Mega', () => {
    ['pyroar', 'pyroar-male', 'pyroar-female'].forEach(speciesId => {
      expect(canUseMegaStone(speciesId, 'pyroarite')).toBe(true);
      expect(getMegaApiName(speciesId, 'pyroarite')).toBe('pyroar-mega');
    });
  });

  it('lê ids antigos como apelios sem adicioná-los ao catálogo canônico', () => {
    expect(getMegaApiName('sableye', 'sableyeite')).toBe('sableye-mega');
    expect(getMegaApiName('mawile', 'mawileite')).toBe('mawile-mega');
    expect(canUseMegaStone('sableye', 'sableyeite')).toBe(true);
    expect(canUseMegaStone('mawile', 'mawileite')).toBe(true);
    expect(MEGA_STONES).not.toHaveProperty('sableyeite');
    expect(MEGA_STONES).not.toHaveProperty('mawileite');
    expect(MEGA_STONE_ITEMS).not.toHaveProperty('sableyeite');
    expect(MEGA_STONE_ITEMS).not.toHaveProperty('mawileite');
  });

  it('Floette Eternal é a única forma que Mega Evolui com floettite', () => {
    expect(getMegaApiName('floette-eternal', 'floettite')).toBe('floette-mega');
    expect(getMegaApiName('floette', 'floettite')).toBeNull();
    expect(getMegaApiName('floette-eternal', 'floettite')).not.toBe('floette-eternal-mega');
  });

  it('Zygarde só Mega Evolui na Complete Forme', () => {
    expect(getMegaApiName('zygarde-complete', 'zygardite')).toBe('zygarde-mega');
    expect(getMegaApiName('zygarde-50', 'zygardite')).toBeNull();
    expect(getMegaApiName('zygarde-10', 'zygardite')).toBeNull();
    expect(getMegaApiName('zygarde', 'zygardite')).toBeNull();
  });

  it('Raichu X e Raichu Y usam pedras e endpoints distintos', () => {
    expect(getMegaApiName('raichu', 'raichunite-x')).toBe('raichu-mega-x');
    expect(getMegaApiName('raichu', 'raichunite-y')).toBe('raichu-mega-y');
    expect(getMegaApiName('raichu', 'raichunite-x')).not.toBe(getMegaApiName('raichu', 'raichunite-y'));
  });

  it('Absol, Garchomp e Lucário têm pedras Z distintas das originais', () => {
    expect(getMegaApiName('absol', 'absolite')).toBe('absol-mega');
    expect(getMegaApiName('absol', 'absolite-z')).toBe('absol-mega-z');
    expect(getMegaApiName('garchomp', 'garchompite')).toBe('garchomp-mega');
    expect(getMegaApiName('garchomp', 'garchompite-z')).toBe('garchomp-mega-z');
    expect(getMegaApiName('lucario', 'lucarionite')).toBe('lucario-mega');
    expect(getMegaApiName('lucario', 'lucarionite-z')).toBe('lucario-mega-z');
  });

  it('Meowstic masculino e feminino têm chaves e endpoints próprios', () => {
    expect(getMegaStonesForSpecies('meowstic-male')).toEqual(['meowsticite']);
    expect(getMegaStonesForSpecies('meowstic-female')).toEqual(['meowsticite']);
    expect(getMegaApiName('meowstic-male', 'meowsticite')).toBe('meowstic-male-mega');
    expect(getMegaApiName('meowstic-female', 'meowsticite')).toBe('meowstic-female-mega');
  });

  it('Tatsugiri resolve cada uma das três formas', () => {
    expect(getMegaApiName('tatsugiri-curly', 'tatsugirinite')).toBe('tatsugiri-curly-mega');
    expect(getMegaApiName('tatsugiri-droopy', 'tatsugirinite')).toBe('tatsugiri-droopy-mega');
    expect(getMegaApiName('tatsugiri-stretchy', 'tatsugirinite')).toBe('tatsugiri-stretchy-mega');
  });

  it('não inventa Mega para Galarian Slowbro', () => {
    expect(canUseMegaStone('slowbro', 'slowbronite')).toBe(true);
    expect(canUseMegaStone('slowbro-galar', 'slowbronite')).toBe(false);
    expect(getMegaApiName('slowbro-galar', 'slowbronite')).toBeNull();
  });

  it('não deixa a PokeAPI cair no fallback da espécie base para pedra incompatível', () => {
    expect(getMegaApiName('charizard', 'venusaurite')).toBeNull();
    expect(getMegaApiName('pikachu', 'raichunite-x')).toBeNull();
    expect(getMegaApiName('meowstic-male', 'absolite')).toBeNull();
  });

  it('prioriza speciesId sobre o nome exibido', () => {
    expect(getMegaStonesForPokemon({ speciesId: 'clefable', name: 'Mega Charizard X' })).toEqual(['clefablite']);
    expect(getMegaStonesForPokemon({ speciesId: 'floette-eternal', name: 'Floette' })).toEqual(['floettite']);
    expect(getMegaStonesForPokemon({ speciesId: 'floette', name: 'Floette Eterno' })).toEqual([]);
  });

  it('cai para o nome apenas quando a instância não traz speciesId', () => {
    expect(getMegaStonesForPokemon({ name: 'Charizard' })).toEqual(['charizardite-x', 'charizardite-y']);
    expect(getMegaStonesForPokemon({ name: 'Meowstic ♀' })).toEqual(['meowsticite']);
    expect(toSpeciesSlug('Meowstic ♀')).toBe('meowstic');
  });

  it('mantém as Megas clássicas iguais', () => {
    expect(getMegaApiName('charizard', 'charizardite-x')).toBe('charizard-mega-x');
    expect(getMegaApiName('charizard', 'charizardite-y')).toBe('charizard-mega-y');
    expect(getMegaApiName('mewtwo', 'mewtwonite-x')).toBe('mewtwo-mega-x');
    expect(getMegaApiName('mewtwo', 'mewtwonite-y')).toBe('mewtwo-mega-y');
    expect(getMegaApiName('swampert', 'swampertite')).toBe('swampert-mega');
    expect(getMegaApiName('sableye', 'sablenite')).toBe('sableye-mega');
  });
});

describe('rótulos do perfil Mega', () => {
  it('reflete o sufixo X, Y e Z no nome do perfil', () => {
    expect(getMegaVariant('raichunite-x')).toBe('X');
    expect(getMegaVariant('raichunite-y')).toBe('Y');
    expect(getMegaVariant('absolite-z')).toBe('Z');
    expect(getMegaVariant('clefablite')).toBeNull();
    expect(getMegaProfileName('Charizard', 'charizardite-x')).toBe('Mega Charizard X');
    expect(getMegaProfileName('Raichu', 'raichunite-y')).toBe('Mega Raichu Y');
    expect(getMegaProfileName('Absol', 'absolite-z')).toBe('Mega Absol Z');
    expect(getMegaProfileName('Clefable', 'clefablite')).toBe('Mega Clefable');
  });
});