import { ItemData } from './types';

/**
 * Fonte única das Mega Evoluções.
 *
 * `MEGA_STONE_DEFINITIONS` guarda, por pedra, o sufixo do endpoint da PokeAPI, as
 * espécies (`speciesId`) que podem Mega Evoluir com ela e a base canônica quando o
 * slug da forma não é simplesmente `<speciesId><sufixo>`.
 *
 * Nenhum caminho do app monta o nome da API por conta própria: a fábrica de equipes,
 * o estado da batalha e o Construtor usam `getMegaApiName`/`resolveMegaTarget`.
 * Isso evita o fallback silencioso de `fetchRawPokemonData` (que troca um slug
 * inválido pela espécie base e produziria um perfil Mega inventado).
 *
 * Compatibilidade é por `speciesId`, nunca pelo nome exibido. As regras oficiais
 * de forma ficam explícitas na lista de espécies: Floette só na Eternal, Zygarde só
 * na Complete Forme, Pyroar sem restrição de gênero (o endpoint oficial é único),
 * Meowstic nas duas formas e Tatsugiri nas três.
 *
 * Leitura de ids antigos é por apelido (`sableyeite`, `mawileite`): nenhum alias
 * entra em `MEGA_STONES`/catálogo canônico; só `getMegaApiName`, a validação e a
 * hidratação reconhecem a grafia antiga sem reescrever `heldItem`.
 */
export interface MegaStoneDefinition {
  /** Sufixo aplicado ao slug base (ex.: '-mega', '-mega-x', '-mega-z'). */
  suffix: string;
  /** `speciesId` da PokeAPI compatíveis, na forma exata exigida pela regra oficial. */
  species: string[];
  /** Chave de `POKEMON_TO_MEGA_STONES` (nome base, sem forma). Padrão: a primeira espécie. */
  base?: string;
  /** Base canônica do endpoint quando ela difere do `speciesId`. */
  apiBase?: Record<string, string>;
}

export const MEGA_STONE_DEFINITIONS: Record<string, MegaStoneDefinition> = {
  // --- Megas clássicas (XY / ORAS) ---
  'venusaurite': { suffix: '-mega', species: ['venusaur'] },
  'charizardite-x': { suffix: '-mega-x', species: ['charizard'] },
  'charizardite-y': { suffix: '-mega-y', species: ['charizard'] },
  'blastoisinite': { suffix: '-mega', species: ['blastoise'] },
  'beedrillite': { suffix: '-mega', species: ['beedrill'] },
  'pidgeotite': { suffix: '-mega', species: ['pidgeot'] },
  'alakazite': { suffix: '-mega', species: ['alakazam'] },
  'slowbronite': { suffix: '-mega', species: ['slowbro'] },
  'gengarite': { suffix: '-mega', species: ['gengar'] },
  'kangaskhanite': { suffix: '-mega', species: ['kangaskhan'] },
  'pinsirite': { suffix: '-mega', species: ['pinsir'] },
  'gyaradosite': { suffix: '-mega', species: ['gyarados'] },
  'aerodactylite': { suffix: '-mega', species: ['aerodactyl'] },
  'mewtwonite-x': { suffix: '-mega-x', species: ['mewtwo'] },
  'mewtwonite-y': { suffix: '-mega-y', species: ['mewtwo'] },
  'ampharosite': { suffix: '-mega', species: ['ampharos'] },
  'steelixite': { suffix: '-mega', species: ['steelix'] },
  'scizorite': { suffix: '-mega', species: ['scizor'] },
  'heracronite': { suffix: '-mega', species: ['heracross'] },
  'houndoominite': { suffix: '-mega', species: ['houndoom'] },
  'tyranitarite': { suffix: '-mega', species: ['tyranitar'] },
  'sceptilite': { suffix: '-mega', species: ['sceptile'] },
  'blazikenite': { suffix: '-mega', species: ['blaziken'] },
  'swampertite': { suffix: '-mega', species: ['swampert'] },
  'gardevoirite': { suffix: '-mega', species: ['gardevoir'] },
  // Id oficial na PokeAPI é `sablenite` (`sableyeite` não existe como item).
  'sablenite': { suffix: '-mega', species: ['sableye'] },
  // Id oficial na PokeAPI é `mawilite` (`mawileite` não existe como item).
  'mawilite': { suffix: '-mega', species: ['mawile'] },
  'aggronite': { suffix: '-mega', species: ['aggron'] },
  'medichamite': { suffix: '-mega', species: ['medicham'] },
  'manectite': { suffix: '-mega', species: ['manectric'] },
  'sharpedonite': { suffix: '-mega', species: ['sharpedo'] },
  'cameruptite': { suffix: '-mega', species: ['camerupt'] },
  'altarianite': { suffix: '-mega', species: ['altaria'] },
  'banettite': { suffix: '-mega', species: ['banette'] },
  'absolite': { suffix: '-mega', species: ['absol'] },
  'glalitite': { suffix: '-mega', species: ['glalie'] },
  'salamencite': { suffix: '-mega', species: ['salamence'] },
  'metagrossite': { suffix: '-mega', species: ['metagross'] },
  'latiasite': { suffix: '-mega', species: ['latias'] },
  'latiosite': { suffix: '-mega', species: ['latios'] },
  'lopunnite': { suffix: '-mega', species: ['lopunny'] },
  'garchompite': { suffix: '-mega', species: ['garchomp'] },
  'lucarionite': { suffix: '-mega', species: ['lucario'] },
  'abomasite': { suffix: '-mega', species: ['abomasnow'] },
  'galladite': { suffix: '-mega', species: ['gallade'] },
  'audinite': { suffix: '-mega', species: ['audino'] },
  'diancite': { suffix: '-mega', species: ['diancie'] },

  // --- Legends: Z-A (jogo base) ---
  'clefablite': { suffix: '-mega', species: ['clefable'] },
  'victreebelite': { suffix: '-mega', species: ['victreebel'] },
  'starminite': { suffix: '-mega', species: ['starmie'] },
  'dragoninite': { suffix: '-mega', species: ['dragonite'] },
  // Id oficial na PokeAPI é `meganiumite` (`megiumite` não existe como item).
  'meganiumite': { suffix: '-mega', species: ['meganium'] },
  'feraligite': { suffix: '-mega', species: ['feraligatr'] },
  'skarmorite': { suffix: '-mega', species: ['skarmory'] },
  'froslassite': { suffix: '-mega', species: ['froslass'] },
  'emboarite': { suffix: '-mega', species: ['emboar'] },
  'excadrite': { suffix: '-mega', species: ['excadrill'] },
  'scolipite': { suffix: '-mega', species: ['scolipede'] },
  'scraftinite': { suffix: '-mega', species: ['scrafty'] },
  'eelektrossite': { suffix: '-mega', species: ['eelektross'] },
  'chandelurite': { suffix: '-mega', species: ['chandelure'] },
  'chesnaughtite': { suffix: '-mega', species: ['chesnaught'] },
  'delphoxite': { suffix: '-mega', species: ['delphox'] },
  'greninjite': { suffix: '-mega', species: ['greninja'] },
  'pyroarite': {
    suffix: '-mega',
    species: ['pyroar', 'pyroar-male', 'pyroar-female'],
    base: 'pyroar',
    // A PokeAPI tem um único perfil `pyroar-mega`; as formas apenas resolvem para ele.
    apiBase: { 'pyroar': 'pyroar', 'pyroar-male': 'pyroar', 'pyroar-female': 'pyroar' },
  },
  // A pedra só funciona na Floette Eternal; a forma Mega da PokeAPI é `floette-mega`.
  'floettite': {
    suffix: '-mega',
    species: ['floette-eternal'],
    base: 'floette',
    apiBase: { 'floette-eternal': 'floette' },
  },
  'malamarite': { suffix: '-mega', species: ['malamar'] },
  'barbaracite': { suffix: '-mega', species: ['barbaracle'] },
  'dragalgite': { suffix: '-mega', species: ['dragalge'] },
  'hawluchanite': { suffix: '-mega', species: ['hawlucha'] },
  // Somente a Complete Forme Mega Evolui; a forma Mega da PokeAPI é `zygarde-mega`.
  'zygardite': {
    suffix: '-mega',
    species: ['zygarde-complete'],
    base: 'zygarde',
    apiBase: { 'zygarde-complete': 'zygarde' },
  },
  'drampanite': { suffix: '-mega', species: ['drampa'] },
  'falinksite': { suffix: '-mega', species: ['falinks'] },

  // --- DLC Mega Dimension ---
  'raichunite-x': { suffix: '-mega-x', species: ['raichu'] },
  'raichunite-y': { suffix: '-mega-y', species: ['raichu'] },
  'chimechite': { suffix: '-mega', species: ['chimecho'] },
  'absolite-z': { suffix: '-mega-z', species: ['absol'] },
  'staraptite': { suffix: '-mega', species: ['staraptor'] },
  'garchompite-z': { suffix: '-mega-z', species: ['garchomp'] },
  'lucarionite-z': { suffix: '-mega-z', species: ['lucario'] },
  'heatranite': { suffix: '-mega', species: ['heatran'] },
  'darkranite': { suffix: '-mega', species: ['darkrai'] },
  'golurkite': { suffix: '-mega', species: ['golurk'] },
  'meowsticite': {
    suffix: '-mega',
    species: ['meowstic-male', 'meowstic-female'],
    base: 'meowstic',
  },
  'crabominite': { suffix: '-mega', species: ['crabominable'] },
  'golisopite': { suffix: '-mega', species: ['golisopod'] },
  'magearnite': { suffix: '-mega', species: ['magearna', 'magearna-original'] },
  'zeraorite': { suffix: '-mega', species: ['zeraora'] },
  'scovillainite': { suffix: '-mega', species: ['scovillain'] },
  'glimmoranite': { suffix: '-mega', species: ['glimmora'] },
  'tatsugirinite': {
    suffix: '-mega',
    species: ['tatsugiri-curly', 'tatsugiri-droopy', 'tatsugiri-stretchy'],
    base: 'tatsugiri',
  },
  'baxcalibrite': { suffix: '-mega', species: ['baxcalibur'] }
};

const stoneIds = Object.keys(MEGA_STONE_DEFINITIONS);

/** Mapa público pedra -> sufixo do endpoint (consumido por Klutz, UI e testes). */
export const MEGA_STONES: Record<string, string> = {};
stoneIds.forEach(stoneId => {
  MEGA_STONES[stoneId] = MEGA_STONE_DEFINITIONS[stoneId].suffix;
});

/** Espécies compatíveis por pedra (fonte canônica da regra oficial de forma). */
export const MEGA_STONE_SPECIES: Record<string, string[]> = {};
stoneIds.forEach(stoneId => {
  MEGA_STONE_SPECIES[stoneId] = [...MEGA_STONE_DEFINITIONS[stoneId].species];
});

/** Índice inverso speciesId -> pedras, para distribuição e hidratação. */
const stonesBySpecies: Record<string, string[]> = {};
stoneIds.forEach(stoneId => {
  MEGA_STONE_DEFINITIONS[stoneId].species.forEach(speciesId => {
    if (!stonesBySpecies[speciesId]) stonesBySpecies[speciesId] = [];
    stonesBySpecies[speciesId].push(stoneId);
  });
});

/** Definição de ItemData para exibição na UI (gerada a partir do catálogo). */
export const MEGA_STONE_ITEMS: Record<string, ItemData> = {};
stoneIds.forEach(id => {
  // Formata o nome (ex: charizardite-x -> Charizardite X)
  const name = id.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  MEGA_STONE_ITEMS[id] = {
    name,
    desc: "Permite a Mega Evolução durante a batalha.",
    category: 'held'
  };
});

/**
 * Mapping for Smart Distribution: nome base da espécie -> pedras válidas.
 * Derivado do catálogo para nunca divergir dele.
 */
export const POKEMON_TO_MEGA_STONES: Record<string, string[]> = {};
stoneIds.forEach(stoneId => {
  const definition = MEGA_STONE_DEFINITIONS[stoneId];
  const key = definition.base ?? definition.species[0];
  if (!POKEMON_TO_MEGA_STONES[key]) POKEMON_TO_MEGA_STONES[key] = [];
  POKEMON_TO_MEGA_STONES[key].push(stoneId);
});

/**
 * Normaliza um identificador de espécie para o slug da PokeAPI.
 * Aceita `speciesId`, nome exibido ou combinações com símbolos de gênero.
 */
export function toSpeciesSlug(value?: string | null): string {
  return (value ?? '')
    .toLowerCase()
    .trim()
    .replace(/♀/g, '')
    .replace(/♂/g, '')
    .replace(/[ .']/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Apelios históricos de pedras Mega.
 * Apenas para leitura de estados/equipes antigas: o catálogo canônico continua
 * com os ids oficiais da PokeAPI (`sablenite`, `mawilite`).
 */
export const LEGACY_MEGA_STONE_ALIASES: Record<string, string> = {
  sableyeite: 'sablenite',
  mawileite: 'mawilite',
};

/** Resolve o id da pedra para o catálogo oficial quando ele é um apelio antigo. */
export function resolveMegaStoneId(stoneId?: string | null): string {
  const stone = toSpeciesSlug(stoneId);
  if (!stone) return '';
  return LEGACY_MEGA_STONE_ALIASES[stone] ?? stone;
}

/** Pedras compatíveis com um `speciesId` (lista vazia quando não há Mega). */
export function getMegaStonesForSpecies(speciesId?: string | null): string[] {
  const slug = toSpeciesSlug(speciesId);
  if (!slug) return [];
  return [...(stonesBySpecies[slug] ?? [])];
}

/**
 * Pedras compatíveis com uma instância de Pokémon. `speciesId` é a chave canônica;
 * o nome exibido só é usado como fallback quando a instância não traz `speciesId`.
 */
export function getMegaStonesForPokemon(pokemon: { speciesId?: string | null; name?: string | null }): string[] {
  const speciesSlug = toSpeciesSlug(pokemon.speciesId);
  if (speciesSlug) return getMegaStonesForSpecies(speciesSlug);

  const nameSlug = toSpeciesSlug(pokemon.name);
  if (!nameSlug) return [];
  const direct = POKEMON_TO_MEGA_STONES[nameSlug];
  if (direct) return [...direct];

  // Nomes exibidos podem carregar sufixos ("Meowstic Female", "Charizard Shiny").
  const baseSlug = nameSlug.split('-')[0];
  return POKEMON_TO_MEGA_STONES[baseSlug] ? [...POKEMON_TO_MEGA_STONES[baseSlug]] : [];
}

/** A pedra é compatível com a espécie? */
export function canUseMegaStone(speciesId: string | null | undefined, stoneId: string | null | undefined): boolean {
  const stone = resolveMegaStoneId(stoneId);
  const species = toSpeciesSlug(speciesId);
  if (!stone || !species) return false;
  const definition = MEGA_STONE_DEFINITIONS[stone];
  return !!definition && definition.species.includes(species);
}

/**
 * Endpoint Mega na PokeAPI para a combinação espécie + pedra.
 * Devolve `null` quando a combinação não é válida, em vez de deixar o fetch cair
 * no fallback da espécie base.
 */
export function getMegaApiName(speciesId: string | null | undefined, stoneId: string | null | undefined): string | null {
  const stone = resolveMegaStoneId(stoneId);
  const species = toSpeciesSlug(speciesId);
  if (!stone || !species) return null;
  const definition = MEGA_STONE_DEFINITIONS[stone];
  if (!definition || !definition.species.includes(species)) return null;

  const base = definition.apiBase?.[species] ?? species;
  return `${base}${definition.suffix}`;
}

/** Rótulo da variante da pedra: 'X', 'Y', 'Z' ou `null` para a Mega simples. */
export function getMegaVariant(stoneId: string | null | undefined): 'X' | 'Y' | 'Z' | null {
  const suffix = MEGA_STONES[resolveMegaStoneId(stoneId)] ?? '';
  if (suffix.endsWith('-x')) return 'X';
  if (suffix.endsWith('-y')) return 'Y';
  if (suffix.endsWith('-z')) return 'Z';
  return null;
}

/** Nome exibido do perfil Mega, refletindo o sufixo X/Y/Z da pedra. */
export function getMegaProfileName(displayName: string, stoneId: string | null | undefined): string {
  const variant = getMegaVariant(stoneId);
  return `Mega ${displayName}${variant ? ` ${variant}` : ''}`;
}