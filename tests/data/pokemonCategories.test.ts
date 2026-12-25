import { describe, expect, it } from 'vitest';
import { POKEMON_LIST } from '../../data/pokedex_list';
import {
  LEGENDARY_POKEMON,
  MYTHICAL_POKEMON,
  PARADOX_POKEMON,
  SPECIAL_POKEMON,
  ULTRA_BEAST_POKEMON,
  getBaseSpeciesId,
  getPokemonCategory,
  isPokemonAllowed,
  isSpecialPokemon,
} from '../../data/pokemonCategories';
import type { RandomPokemonCategory } from '../../data/pokemonCategories';

// Classificação estática e determinística da geração aleatória.
// Sem rede e sem Math.random: o helper é puro, portanto não toca PRNG de
// batalha, logs, hash nem replay. Formas alternativas herdam a espécie base.

describe('pokemonCategories — classificação por espécie base', () => {
  it('classifica lendários, míticos, Ultra Beasts e paradoxos', () => {
    expect(getPokemonCategory('mewtwo')).toBe('legendary');
    expect(getPokemonCategory('mew')).toBe('mythical');
    expect(getPokemonCategory('nihilego')).toBe('ultra-beast');
    expect(getPokemonCategory('great-tusk')).toBe('paradox');
    expect(getPokemonCategory('bulbasaur')).toBe('common');
    expect(getPokemonCategory('snorlax')).toBe('common');
  });

  it('faz formas alternativas herdarem a categoria da espécie base', () => {
    expect(getBaseSpeciesId('charizard-mega-x')).toBe('charizard');
    expect(getBaseSpeciesId('pikachu-rock-star')).toBe('pikachu');
    expect(getBaseSpeciesId('rattata-alola')).toBe('rattata');
    expect(getBaseSpeciesId(25)).toBe('25');

    expect(getPokemonCategory('charizard-mega-x')).toBe('common');
    expect(getPokemonCategory('pikachu-rock-star')).toBe('common');
    expect(getPokemonCategory('rattata-alola')).toBe('common');
    expect(getPokemonCategory('mewtwo-mega-y')).toBe('legendary');
    expect(getPokemonCategory('kyogre-primal')).toBe('legendary');
    expect(getPokemonCategory('necrozma-dusk-mane')).toBe('legendary');
    expect(getPokemonCategory('deoxys-attack')).toBe('mythical');
  });

  it('não deixa formas oficiais de especiais escaparem pelo sufixo desconhecido', () => {
    // Sufixos fora da lista de formas: a base conhecida decide a categoria.
    expect(getPokemonCategory('kyurem-white')).toBe('legendary');
    expect(getPokemonCategory('kyurem-black')).toBe('legendary');
    expect(getPokemonCategory('zacian-crowned')).toBe('legendary');
    expect(getPokemonCategory('zamazenta-crowned')).toBe('legendary');
    expect(getPokemonCategory('eternatus-eternamax')).toBe('legendary');
    expect(getPokemonCategory('hoopa-unbound')).toBe('mythical');
    expect(getPokemonCategory('zarude-dada')).toBe('mythical');
    expect(isPokemonAllowed('kyurem-white', 'common')).toBe(false);
    expect(isPokemonAllowed('kyurem-black', 'common')).toBe(false);
    expect(isPokemonAllowed('zacian-crowned', 'common')).toBe(false);
    expect(isPokemonAllowed('hoopa-unbound', 'common')).toBe(false);
    // Nenhuma entrada do pool real cuja espécie-base seja especial pode
    // passar como comum (guarda estrutural sobre a lista inteira).
    for (const name of POKEMON_LIST) {
      if (isSpecialPokemon(name)) {
        expect(isPokemonAllowed(name, 'common'), name).toBe(false);
      }
    }
  });

  it('classifica Silvally/Type: Null, trio lendário de Kitakami e míticos da Gen VII', () => {
    expect(getPokemonCategory('silvally')).toBe('legendary');
    expect(getPokemonCategory('type-null')).toBe('legendary');
    expect(getPokemonCategory('okidogi')).toBe('legendary');
    expect(getPokemonCategory('munkidori')).toBe('legendary');
    expect(getPokemonCategory('fezandipiti')).toBe('legendary');
    expect(getPokemonCategory('magearna')).toBe('mythical');
    expect(getPokemonCategory('magearna-original')).toBe('mythical');
    expect(getPokemonCategory('marshadow')).toBe('mythical');
    expect(getPokemonCategory('zeraora')).toBe('mythical');
    expect(isPokemonAllowed('silvally', 'common')).toBe(false);
    expect(isPokemonAllowed('silvally', 'legendary-mythical')).toBe(true);
  });

  it('mantém os conjuntos disjuntos e a união especial coerente', () => {
    const sets = [LEGENDARY_POKEMON, MYTHICAL_POKEMON, ULTRA_BEAST_POKEMON, PARADOX_POKEMON];
    for (let i = 0; i < sets.length; i += 1) {
      for (let j = i + 1; j < sets.length; j += 1) {
        const intersection = [...sets[i]].filter((name) => sets[j].has(name));
        expect(intersection).toEqual([]);
      }
    }
    expect(SPECIAL_POKEMON.size).toBe(
      LEGENDARY_POKEMON.size + MYTHICAL_POKEMON.size + ULTRA_BEAST_POKEMON.size + PARADOX_POKEMON.size,
    );
    for (const name of SPECIAL_POKEMON) {
      expect(isSpecialPokemon(name)).toBe(true);
      expect(getPokemonCategory(name)).not.toBe('common');
    }
  });

  it('filtra os três modos de forma complementar sobre a lista real', () => {
    const all = POKEMON_LIST.filter((name) => isPokemonAllowed(name, 'all'));
    const common = POKEMON_LIST.filter((name) => isPokemonAllowed(name, 'common'));
    const special = POKEMON_LIST.filter((name) => isPokemonAllowed(name, 'legendary-mythical'));

    expect(all.length).toBe(POKEMON_LIST.length);
    expect(common.length + special.length).toBe(POKEMON_LIST.length);
    expect(common.some((name) => isSpecialPokemon(name))).toBe(false);
    expect(special.length).toBeGreaterThan(0);
    expect(common.length).toBeGreaterThan(special.length);
    expect(common).toContain('bulbasaur');
    expect(common).not.toContain('mewtwo');
    expect(special).toContain('mewtwo');
    expect(special).not.toContain('bulbasaur');
  });

  it('classifica cada espécie especial conhecida nas quatro categorias', () => {
    expect(LEGENDARY_POKEMON.size).toBeGreaterThanOrEqual(65);
    expect(MYTHICAL_POKEMON.size).toBeGreaterThanOrEqual(20);
    expect(ULTRA_BEAST_POKEMON.size).toBe(11);
    expect(PARADOX_POKEMON.size).toBe(20);
    expect(ULTRA_BEAST_POKEMON.has('pheromosa')).toBe(true);
    expect(PARADOX_POKEMON.has('iron-valiant')).toBe(true);
    expect(MYTHICAL_POKEMON.has('pecharunt')).toBe(true);
  });

  it('aceita filtro ausente/inválido como "Todos" sem lançar', () => {
    const filters: Array<RandomPokemonCategory | undefined> = [undefined, 'all'];
    for (const filter of filters) {
      expect(isPokemonAllowed('mewtwo', filter)).toBe(true);
      expect(isPokemonAllowed('bulbasaur', filter)).toBe(true);
    }
    expect(isPokemonAllowed('mewtwo', 'common')).toBe(false);
    expect(isPokemonAllowed('bulbasaur', 'legendary-mythical')).toBe(false);
  });
});
