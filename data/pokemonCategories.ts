// Classificação estática e determinística das categorias de geração aleatória.
//
// Este módulo é intencionalmente puro: não faz rede, não usa Math.random e
// não guarda estado mutável. A classificação governa apenas QUAL pool o
// sorteio inicial usa; jamais toca o PRNG de batalha, seed/cursor, logs,
// hash ou replay. As listas estão por espécie BASE (slug canônico da PokéAPI
// sem sufixo de forma), e qualquer forma alternativa (mega, alola, galar,
// hisui, origem, ataque/defesa, tinhosa...) herda a categoria da base.
//
// Decisões de classificação (mundo canônico, pré-9ª geração incluída):
// - Lendários: titulares de capa/substituto, trio/regi, guardiões e mascotes
//   das caixas duplas, tapu e tesouros — incluindo Sinistea-to-Poltchageist? Não:
//   Poltchageist é pré-evolução mítica (ver míticos). Cosmog/Cosmoem são
//   pré-estágios de lendário (Solgaleo/Lunala), portanto comuns. Zygarde-10%
//   e Zygarde-completo herdam de zygarde (lendário); Necrozma herda como
//   lendário, embora Dusk Mane/Dawn Wings tenham energia de Ultra Beasts — a
//   espécie-base manda. Urshifu é lendário (não mítico) no cânone oficial.
// - Míticos (eventos): Mew, Celebi, Jirachi, Deoxys, Phione/Manaphy, Darkrai,
//   Shaymin, Arceus, Victini, Keldeo, Genesect, Diancie, Hoopa, Volcanion,
//   Meltan/Melmetal, Zarude, Pecharunt e as pré-evoluções míticas de
//   Teal Mask (Poltchageist/Sinistcha) e Ogerpon (lendário, não mítico).
//   Phione é contado como mítico por design de evento, embora possa nascer
//   de Manaphy. Cosmoem/Cosmog ficam fora (comuns).
// - Ultra Beasts: as 11 canônicas da Fundação Aether (incl. Poipole/Naganadel
//   e Stakataka/Blacephalon). Necrozma NÃO entra: é o lendário de Alola.
// - Paradoxos: as 19 espécies de Paldea (futuro/passado + DLC), sem as
//   pré-evoluções/totens. Walking Wake e Iron Leaves contam; Iron Boulder e
//   Iron Crown também. Great Tusk/Scream Tail etc. são paradoxos puros.

export type RandomPokemonCategory = 'all' | 'common' | 'legendary-mythical';
export type PokemonSpecialCategory =
  | 'legendary'
  | 'mythical'
  | 'ultra-beast'
  | 'paradox'
  | 'common';

const asSpeciesSet = (species: readonly string[]): ReadonlySet<string> =>
  new Set(species.map((name) => name.toLowerCase()));

// Lendários (espécie base). Inclui mascotes e formes titulares.
export const LEGENDARY_POKEMON: ReadonlySet<string> = asSpeciesSet([
  // Gen II
  'articuno', 'zapdos', 'moltres',
  'mewtwo',
  'raikou', 'entei', 'suicune', 'lugia', 'ho-oh',
  // Gen III
  'regirock', 'regice', 'registeel', 'latias', 'latios', 'kyogre', 'groudon', 'rayquaza',
  // Gen IV
  'uxie', 'mesprit', 'azelf', 'dialga', 'palkia', 'heatran', 'regigigas', 'giratina',
  'cresselia',
  // Gen V
  'cobalion', 'terrakion', 'virizion', 'tornadus', 'thundurus', 'reshiram', 'zekrom',
  'landorus', 'kyurem',
  // Gen VI
  'xerneas', 'yveltal', 'zygarde',
  // Gen VII
  'tapu-koko', 'tapu-lele', 'tapu-bulu', 'tapu-fini',
  'solgaleo', 'lunala', 'necrozma',
  'type-null', 'silvally',
  // Gen VIII
  'zacian', 'zamazenta', 'eternatus',
  'regieleki', 'regidrago', 'glastrier', 'spectrier', 'calyrex',
  'enamorus',
  // Hisui (lendários regionais)
  'wyrdeer', 'kleavor', 'ursaluna', 'basculegion', 'sneasler', 'overqwil',
  // Gen IX — tesouros de Paldea + DLC
  'wo-chien', 'chien-pao', 'ting-lu', 'chi-yu',
  'koraidon', 'miraidon',
  'kubfu', 'urshifu',
  'ogerpon',
  'okidogi', 'munkidori', 'fezandipiti',
  'terapagos',
]);

// Míticos (espécie base, distribuição por evento).
export const MYTHICAL_POKEMON: ReadonlySet<string> = asSpeciesSet([
  'mew',
  'celebi',
  'jirachi',
  'deoxys',
  'phione', 'manaphy',
  'darkrai', 'shaymin', 'arceus',
  'victini',
  'keldeo', 'meloetta', 'genesect',
  'diancie', 'hoopa', 'volcanion',
  'magearna', 'marshadow', 'zeraora',
  'meltan', 'melmetal',
  'zarude',
  'pecharunt', 'poltchageist', 'sinistcha',
]);

// Ultra Beasts (as 11 canônicas).
export const ULTRA_BEAST_POKEMON: ReadonlySet<string> = asSpeciesSet([
  'nihilego', 'buzzwole', 'pheromosa', 'xurkitree', 'celesteela', 'kartana',
  'guzzlord', 'poipole', 'naganadel', 'stakataka', 'blacephalon',
]);

// Paradoxos de Paldea (20 espécies: 16 base + Walking Wake/Iron Leaves +
// Gouging Fire/Raging Bolt + Iron Boulder/Iron Crown).
export const PARADOX_POKEMON: ReadonlySet<string> = asSpeciesSet([
  'great-tusk', 'scream-tail', 'brute-bonnet', 'flutter-mane', 'slither-wing',
  'sandy-shocks', 'roaring-moon',
  'iron-treads', 'iron-bundle', 'iron-hands', 'iron-jugulis', 'iron-moth',
  'iron-thorns', 'iron-valiant',
  'walking-wake', 'iron-leaves',
  'gouging-fire', 'raging-bolt',
  'iron-boulder', 'iron-crown',
]);

// União especial (para consultas rápidas de conjunto).
export const SPECIAL_POKEMON: ReadonlySet<string> = asSpeciesSet([
  ...LEGENDARY_POKEMON,
  ...MYTHICAL_POKEMON,
  ...ULTRA_BEAST_POKEMON,
  ...PARADOX_POKEMON,
]);

// Sufixos de forma que NUNCA mudam a categoria: a espécie base decide.
// (cosplay do Pikachu, Mega/Primal, Attack/Defense/Speed, Origin/Altered,
// Shield/Sword, Hero/Zero, Hangry/Full Belly, School/Solo, Blade/Shield,
// Noice/Eiscue face, Busted, Galar/Hisui/Alola, Terastal/Stellar,
// Wellspring/Hearthflame/Cornerstone, etc. — tudo herda da base.)
const FORM_SUFFIX_TO_STRIP = new Set([
  'mega-x', 'mega-y',
  'primal',
  'alola', 'galar', 'hisui',
  'attack', 'defense', 'speed', 'normal',
  'origin', 'altered', 'sky', 'land',
  'resolute', 'aria', 'pirouette',
  'school', 'solo',
  'blade', 'shield',
  'hero', 'zero',
  'hangry', 'full-belly',
  'noice',
  'busted',
  'terastal', 'stellar',
  'wellspring', 'hearthflame', 'cornerstone',
  'dusk-mane', 'dawn-wings', 'ultra',
  '10', 'complete', 'power-construct', '50',
  'incarnate', 'therian',
  'ordinary', 'single-strike', 'rapid-strike',
  'male', 'female', 'bloodmoon',
  'ice', 'shadow',
  'cosplay', 'rock-star', 'pop-star', 'phd', 'libre', 'belle', 'original-cap',
  'battle-bond', 'ash',
  'starter', 'gmax',
  'antique', 'authentic',
]);

/**
 * Reduz um identificador (slug da PokéAPI, nome da lista ou id numérico
 * como texto) à espécie base canônica.
 *
 * Estratégia determinística e sem rede: normaliza case/espaços e remove,
 * da cauda para a cabeça, qualquer sufixo de forma conhecido; se nenhum
 * sufixo conhecido for removido, devolve o slug normalizado inteiro. Ids
 * numéricos são devolvidos como texto (não há mapa id→espécie aqui, por
 * design: a categoria é decidida no sorteio, sobre slugs da lista).
 */
export function getBaseSpeciesId(identifier: string | number): string {
  const normalized = String(identifier).trim().toLowerCase();
  if (!normalized || /^\d+$/.test(normalized)) return normalized;

  const parts = normalized.split('-').filter(Boolean);
  // Remove sufixos compostos primeiro (dois segmentos: "mega-x",
  // "power-construct", "full-belly", "dusk-mane", "dawn-wings", "rock-star",...).
  while (parts.length > 1) {
    const two = `${parts[parts.length - 2]}-${parts[parts.length - 1]}`;
    if (FORM_SUFFIX_TO_STRIP.has(two)) {
      parts.splice(parts.length - 2, 2);
      continue;
    }
    if (FORM_SUFFIX_TO_STRIP.has(parts[parts.length - 1])) {
      parts.pop();
      continue;
    }
    break;
  }
  return parts.join('-');
}

/** Categoria especial da espécie base do identificador (ou 'common'). */
export function getPokemonCategory(identifier: string | number): PokemonSpecialCategory {
  const base = getBaseSpeciesId(identifier);
  if (LEGENDARY_POKEMON.has(base)) return 'legendary';
  if (MYTHICAL_POKEMON.has(base)) return 'mythical';
  if (ULTRA_BEAST_POKEMON.has(base)) return 'ultra-beast';
  if (PARADOX_POKEMON.has(base)) return 'paradox';
  // Formas oficiais com sufixo fora da lista acima (Kyurem Branco/Preto,
  // Zacian/Zamazenta coroados, Eternamax, Hoopa Desvinculado, Zarude Dada):
  // se o slug CORTO (sem o sufixo) é uma espécie-base especial conhecida, a
  // forma herda a categoria dela — nunca passa como comum. O corte só vale
  // em fronteira de hífen e exige que o restante seja um sufixo de forma
  // conhecido ou curto (<=2 segmentos): assim `ursaluna-bloodmoon` continua
  // lendário pela base acima, mas um slug comum qualquer que apenas comece
  // com o nome de um especial não é reclassificado por acidente. A regra é
  // só-leitura sobre os conjuntos: não inventa espécie nova.
  const normalized = String(identifier).trim().toLowerCase();
  if (normalized && !/^\d+$/.test(normalized)) {
    const baseSpecies = [LEGENDARY_POKEMON, MYTHICAL_POKEMON, ULTRA_BEAST_POKEMON, PARADOX_POKEMON];
    const categories: PokemonSpecialCategory[] = ['legendary', 'mythical', 'ultra-beast', 'paradox'];
    for (let i = 0; i < baseSpecies.length; i += 1) {
      for (const species of baseSpecies[i]) {
        if (normalized === species || normalized.startsWith(`${species}-`)) {
          const remainder = normalized.slice(species.length + 1);
          const remainderParts = remainder.split('-').filter(Boolean);
          if (remainderParts.length <= 2) return categories[i];
        }
      }
    }
  }
  return 'common';
}

/** Verdadeiro se a espécie base é lendária, mítica, UB ou paradoxo. */
export function isSpecialPokemon(identifier: string | number): boolean {
  return getPokemonCategory(identifier) !== 'common';
}

/**
 * Decide se um identificador pode entrar no pool do filtro escolhido.
 * Filtro ausente/desconhecido é tratado como 'all' (compat com configs
 * antigas e chamadores que não passam a nova opção).
 */
export function isPokemonAllowed(
  identifier: string | number,
  filter: RandomPokemonCategory = 'all',
): boolean {
  if (filter === 'common') return !isSpecialPokemon(identifier);
  if (filter === 'legendary-mythical') return isSpecialPokemon(identifier);
  return true;
}

/** Normaliza um valor persistido cru para um filtro válido (default 'all'). */
export function normalizeRandomPokemonCategory(
  raw: unknown,
): RandomPokemonCategory {
  return raw === 'common' || raw === 'legendary-mythical' ? raw : 'all';
}
