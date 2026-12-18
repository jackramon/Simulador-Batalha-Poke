import type { Pokemon } from '../types';
import { getMegaApiName, getMegaProfileName, resolveMegaStoneId } from '../data/items/megaStones';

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