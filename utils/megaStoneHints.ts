import { canUseMegaStone, getMegaStonesForPokemon, resolveMegaStoneId } from '../data/items/megaStones';
import { ITEMS_DATA } from '../data/items';
import { PlayerInventory, Pokemon } from '../types';

// Indicação (somente apresentação) de pedras Mega equipáveis a partir da mochila.
// Não toca no motor, na IA, no replay nem hasheia: é leitura pura do estado atual.

const stoneName = (stoneId: string): string => ITEMS_DATA[stoneId]?.name ?? stoneId;

/** Pedras da mochila (quantidade > 0, ids canônicos) que a espécie pode usar. */
export function getAssignableMegaStones(pokemon: Pokemon, inventory?: PlayerInventory | null): string[] {
  if (!inventory?.items?.length) return [];
  const compatible = new Set(getMegaStonesForPokemon(pokemon).map(resolveMegaStoneId));
  if (compatible.size === 0) return [];

  // Quem já segura uma das pedras compatíveis não precisa de outra da mochila.
  const held = resolveMegaStoneId(pokemon.heldItem);
  if (held && compatible.has(held)) return [];

  const assignable: string[] = [];
  for (const item of inventory.items) {
    if (!item || item.quantity <= 0) continue;
    const stoneId = resolveMegaStoneId(item.id);
    if (compatible.has(stoneId) && !assignable.includes(stoneId)) assignable.push(stoneId);
  }
  return assignable;
}

/** Quem da equipe pode receber a pedra selecionada (já equipada com ela não conta). */
export function getEquippableMegaStones(team: Pokemon[], stoneId?: string | null): Pokemon[] {
  const stone = resolveMegaStoneId(stoneId);
  if (!stone) return [];
  return team.filter(pokemon => {
    if (!pokemon || pokemon.isFainted) return false;
    if (!canUseMegaStone(pokemon.speciesId ?? pokemon.name, stone)) return false;
    return resolveMegaStoneId(pokemon.heldItem) !== stone;
  });
}

/**
 * Texto do selo exibido no card/linha. Para um Pokémon, lista as pedras da mochila
 * que ele pode receber; para um item, lista os Pokémon da equipe compatíveis.
 */
export function formatMegaStoneHint(stonesOrTeam: string[] | Pokemon[]): string {
  if (stonesOrTeam.length === 0) return '';
  const first = stonesOrTeam[0];
  if (typeof first === 'string') {
    const names = (stonesOrTeam as string[]).map(stoneName);
    return names.length === 1 ? `Mega: ${names[0]}` : `Mega: ${names.join(', ')}`;
  }
  const names = (stonesOrTeam as Pokemon[]).map(pokemon => pokemon.name ?? 'Pokémon');
  return names.length === 1 ? `Mega: ${names[0]}` : `Mega: ${names.join(', ')}`;
}
