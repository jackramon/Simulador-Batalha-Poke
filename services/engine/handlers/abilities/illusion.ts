
import { Pokemon } from '../../../../types';
import { log } from '../../utils';

/**
 * Lógica para a habilidade Ilusão (Illusion).
 * Regra Oficial: ao entrar em campo, o Pokémon assume a aparência do último
 * Pokémon saudável da equipe (ordem da equipe, exceto ele mesmo), copiando
 * nome, gênero e sprites de exibição (arte, costas, pixel e fallbacks).
 * O disfarce dura até o Pokémon sofrer dano direto de um golpe (dano indireto
 * e Substituto não quebram), trocar de lugar, desmaiar ou ter a habilidade
 * alterada/suprimida.
 */

type IllusionLog = { message: string; color: string };

const isSamePokemon = (left: Pokemon, right: Pokemon): boolean =>
    left === right || (!!left.instanceId && left.instanceId === right.instanceId);

export function applyIllusion(pokemon: Pokemon, team: Pokemon[], logs: IllusionLog[]): boolean {
    if (pokemon.ability !== 'illusion' || pokemon.isFainted) return false;

    // Nunca sobrescreve a identidade original com os dados do disfarce atual.
    if (pokemon.illusionData) breakIllusion(pokemon, logs, { silent: true });

    // Encontra o último Pokémon saudável da equipe que não seja o próprio Pokémon
    const potentialTargets = team.filter(p => !isSamePokemon(p, pokemon) && !p.isFainted);

    if (potentialTargets.length === 0) return false;

    const target = potentialTargets[potentialTargets.length - 1];

    // Salva estado original
    pokemon.illusionData = {
        originalName: pokemon.name,
        originalSprite: pokemon.spriteUrl,
        originalBackSprite: pokemon.backSpriteUrl,
        originalPixelSprite: pokemon.pixelSpriteUrl,
        originalFallbackUrls: [...(pokemon.fallbackUrls ?? [])],
        originalGender: pokemon.gender
    };

    // Aplica disfarce (inclui os sprites usados pela cena de batalha)
    pokemon.name = target.name;
    pokemon.spriteUrl = target.spriteUrl;
    pokemon.backSpriteUrl = target.backSpriteUrl;
    pokemon.pixelSpriteUrl = target.pixelSpriteUrl;
    pokemon.fallbackUrls = [...(target.fallbackUrls ?? [])];
    pokemon.gender = target.gender;

    // Nota: a habilidade não é anunciada na entrada enquanto o disfarce está ativo.
    return true;
}

export function breakIllusion(
    pokemon: Pokemon,
    logs: IllusionLog[],
    options: { silent?: boolean } = {}
): boolean {
    if (!pokemon.illusionData) return false;
    const data = pokemon.illusionData;

    // Restaura estado original
    pokemon.name = data.originalName;
    pokemon.spriteUrl = data.originalSprite;
    if (data.originalBackSprite !== undefined) pokemon.backSpriteUrl = data.originalBackSprite;
    if (data.originalPixelSprite !== undefined) pokemon.pixelSpriteUrl = data.originalPixelSprite;
    if (data.originalFallbackUrls !== undefined) pokemon.fallbackUrls = [...data.originalFallbackUrls];
    pokemon.gender = data.originalGender;

    delete pokemon.illusionData;

    if (!options.silent) {
        log(logs, `A ilusão de ${pokemon.name} desapareceu!`, 'text-purple-600 font-bold italic');
    }
    return true;
}

export function isUnderIllusion(pokemon: Pokemon): boolean {
    return !!pokemon.illusionData;
}
