import type { BattleState, Pokemon } from '../types';
import { MEGA_NO_SHINY_ART, MEGA_SPRITE_IDS } from '../data/items/megaSpriteIds';
import { getMegaApiName, getMegaProfileName, resolveMegaStoneId } from '../data/items/megaStones';
import { isSamePokemonInstance, restoreActivePokemonIdentity } from '../utils/pokemonIdentity';

/**
 * Construção única do perfil Mega.
 *
 * A fábrica de equipes (`services/api/factory.ts`), a hidratação em segundo plano
 * (`hooks/useBattleState.ts`) e o Construtor (`components/TeamBuilderModal.tsx`)
 * montavam o mesmo objeto em quatro cópias ligeiramente diferentes — inclusive
 * com nomes de API construídos de formas distintas. Este módulo concentra o
 * endpoint e o formato do perfil; o motor continua consumindo `megaProfile` como
 * sempre (nenhuma regra de batalha muda aqui).
 */

type MegaProfile = NonNullable<Pokemon['megaProfile']>;

export interface MegaTarget {
  /** Pedra responsável pela Mega. */
  stoneId: string;
  /** Slug do endpoint Mega na PokeAPI (já validado contra o catálogo). */
  apiName: string;
}

const getRawStat = (source: any, name: string): number =>
  source?.stats?.find((stat: any) => stat?.stat?.name === name)?.base_stat || 50;

/**
 * Resolve a Mega de uma instância: `speciesId` é a chave canônica; o nome exibido
 * só entra quando a instância não traz `speciesId`. Devolve `null` quando a pedra
 * não existe, a espécie não é compatível ou a forma não permite a Mega — nunca deixa
 * o fetch cair no fallback da espécie base.
 */
export function resolveMegaTarget(pokemon: {
  speciesId?: string | null;
  name?: string | null;
  heldItem?: string | null;
}): MegaTarget | null {
  // Ids antigos (`sableyeite`, `mawileite`) são lidos como apelio sem alterar
  // `heldItem` do estado salvo; apenas a resolução usa a pedra canônica.
  const stoneId = resolveMegaStoneId(pokemon.heldItem);
  if (!stoneId) return null;

  const speciesId = pokemon.speciesId ?? pokemon.name ?? null;
  const apiName = getMegaApiName(speciesId, stoneId);
  if (!apiName) return null;

  return { stoneId, apiName };
}

/** Guarda do botão/toggle Mega: só habilita quando a pedra combina com a espécie. */
export function canMegaEvolveForPokemon(pokemon: {
  speciesId?: string | null;
  name?: string | null;
  heldItem?: string | null;
}): boolean {
  return resolveMegaTarget(pokemon) !== null;
}

/**
 * Monta o `megaProfile` a partir do payload da PokeAPI.
 * Nome exibido vem do rótulo da pedra (X/Y/Z); habilidade cai para a do Pokémon
 * base quando o endpoint da forma não declara nenhuma (casos de dados incompletos
 * na PokeAPI, como Zygarde e Zeraora Mega).
 */
export function buildMegaProfile(
  megaData: any,
  options: {
    displayName: string;
    stoneId: string;
    isShiny?: boolean;
    fallbackAbility?: string;
  },
): MegaProfile {
  let spriteUrl = megaData.sprites?.other?.['official-artwork']?.front_default || megaData.sprites?.front_default;
  let backSpriteUrl = megaData.sprites?.back_default || megaData.sprites?.front_default;
  let pixelSpriteUrl = megaData.sprites?.front_default;

  if (options.isShiny) {
    if (megaData.sprites?.other?.['official-artwork']?.front_shiny) {
      spriteUrl = megaData.sprites.other['official-artwork'].front_shiny;
    } else if (megaData.sprites?.front_shiny) {
      spriteUrl = megaData.sprites.front_shiny;
    }
    if (megaData.sprites?.back_shiny) backSpriteUrl = megaData.sprites.back_shiny;
    if (megaData.sprites?.front_shiny) pixelSpriteUrl = megaData.sprites.front_shiny;
  }

  return {
    name: getMegaProfileName(options.displayName, options.stoneId),
    stats: {
      hp: getRawStat(megaData, 'hp'),
      attack: getRawStat(megaData, 'attack'),
      defense: getRawStat(megaData, 'defense'),
      spAttack: getRawStat(megaData, 'special-attack'),
      spDefense: getRawStat(megaData, 'special-defense'),
      speed: getRawStat(megaData, 'speed'),
    },
    ability: megaData.abilities?.[0]?.ability?.name || options.fallbackAbility || 'unknown',
    types: (megaData.types ?? []).map((type: any) => type.type.name),
    spriteUrl,
    backSpriteUrl,
    pixelSpriteUrl,
    weight: megaData.weight || 500,
  };
}

const SPRITE_ROOT = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';

export interface MegaSpriteUrls {
  spriteUrl: string;
  backSpriteUrl: string;
  pixelSpriteUrl: string;
}

/**
 * URLs de sprite da forma Mega a partir do id da PokeAPI (fallback JIT do motor,
 * quando a evolução acontece sem `megaProfile` hidratado).
 *
 * As regras de shiny são as mesmas de `buildMegaProfile`: arte shiny quando a
 * PokeAPI publica, senão o sprite pixel shiny; costas shiny variante a variante.
 * Devolve `null` quando o `apiName` não está na tabela — o chamador mantém o
 * sprite atual da instância.
 */
export function buildMegaSpriteUrls(apiName: string, isShiny?: boolean): MegaSpriteUrls | null {
  const id = MEGA_SPRITE_IDS[apiName];
  if (!id) return null;

  if (!isShiny) {
    return {
      spriteUrl: `${SPRITE_ROOT}/other/official-artwork/${id}.png`,
      backSpriteUrl: `${SPRITE_ROOT}/back/${id}.png`,
      pixelSpriteUrl: `${SPRITE_ROOT}/${id}.png`,
    };
  }

  return {
    spriteUrl: MEGA_NO_SHINY_ART.has(apiName)
      ? `${SPRITE_ROOT}/shiny/${id}.png`
      : `${SPRITE_ROOT}/other/official-artwork/shiny/${id}.png`,
    backSpriteUrl: `${SPRITE_ROOT}/back/shiny/${id}.png`,
    pixelSpriteUrl: `${SPRITE_ROOT}/shiny/${id}.png`,
  };
}

/**
 * URLs que a Mega Evolução desta instância vai exibir: perfil hidratado quando
 * existe, senão o fallback JIT do motor (mesma resolução espécie+pedra), senão
 * os sprites atuais. Usado só para pré-carregar/apresentar a animação — o
 * motor continua aplicando exatamente as mesmas URLs na execução.
 */
export function resolveMegaEvolutionSpriteUrls(pokemon: Pokemon): MegaSpriteUrls {
  if (pokemon.megaProfile) {
    return {
      spriteUrl: pokemon.megaProfile.spriteUrl,
      backSpriteUrl: pokemon.megaProfile.backSpriteUrl,
      pixelSpriteUrl: pokemon.megaProfile.pixelSpriteUrl,
    };
  }
  const target = resolveMegaTarget(pokemon);
  const urls = target ? buildMegaSpriteUrls(target.apiName, pokemon.isShiny) : null;
  if (urls) return urls;
  return {
    spriteUrl: pokemon.spriteUrl,
    backSpriteUrl: pokemon.backSpriteUrl,
    pixelSpriteUrl: pokemon.pixelSpriteUrl,
  };
}

const isTransformedPokemon = (pokemon: Pokemon): boolean =>
  !!(pokemon.statusEffects?.['transformed'] || pokemon.statusEffects?.['imposter']);

const findProfileSource = (prev: BattleState, target: Pokemon): Pokemon | null => {
  const candidates = [...prev.team1, ...prev.team2, prev.currentPokemon1, prev.currentPokemon2];
  return candidates.find(candidate => !!candidate?.megaProfile && isSamePokemonInstance(candidate, target)) ?? null;
};

/**
 * Preserva o `megaProfile` hidratado em segundo plano nos commits do motor.
 *
 * A hidratação é assíncrona e pode concluir no meio de um turno; o snapshot que o
 * coordinator devolve foi montado antes e não sabe do perfil. Sem esta
 * preservação, o commit seguinte apaga o perfil e a Mega Evolução seguinte cai no
 * fallback JIT — que exibia o sprite da espécie base nas espécies de Legends:
 * Z-A/DLC (mapa antigo cobria só as Megas clássicas).
 *
 * Regras: só repõe o perfil quando a instância é a mesma, a pedra continua
 * compatível e é a MESMA de quando o perfil foi construído — pedra removida,
 * trocada ou transformação/Ilusão mantêm a limpeza intencional. A entrada nunca é
 * mutada; quando nada há a restaurar, `next` é devolvido como está.
 */
export function preserveMegaProfiles(prev: BattleState, next: BattleState): BattleState {
  let restored = false;

  const mergeTeam = (team: Pokemon[]): Pokemon[] => team.map(pokemon => {
    if (pokemon.megaProfile || isTransformedPokemon(pokemon)) return pokemon;
    const source = findProfileSource(prev, pokemon);
    if (!source?.megaProfile) return pokemon;
    const sourceTarget = resolveMegaTarget(source);
    const nextTarget = resolveMegaTarget(pokemon);
    if (!sourceTarget || !nextTarget || sourceTarget.stoneId !== nextTarget.stoneId) return pokemon;
    restored = true;
    return { ...pokemon, megaProfile: source.megaProfile };
  });

  const team1 = mergeTeam(next.team1);
  const team2 = mergeTeam(next.team2);
  if (!restored) return next;

  // O ativo precisa continuar sendo o objeto canônico da equipe atualizada.
  return restoreActivePokemonIdentity({ ...next, team1, team2 });
}