import type { BattleState, LogEntry } from '../../../../types';
import { ITEMS_DATA } from '../../../../data/items';
import { log } from '../../utils';
import * as Klutz from '../abilities/klutz';
import { consumeHeldItem } from './consumeHeldItem';

/**
 * Serviço de Quarto (Room Service).
 * Regra oficial: quando a Sala Mágica é ativada, cada portador ativo e não suprimido
 * tem a Velocidade reduzida em um estágio e consome o item. A desativação da Sala
 * Mágica, a reativação sobre um campo já ativo e itens suprimidos não ativam o efeito.
 */
export function activateRoomService(state: BattleState, logs: LogEntry[]): void {
  const itemName = ITEMS_DATA['room-service']?.name || 'Serviço de Quarto';

  [state.currentPokemon1, state.currentPokemon2].forEach(pokemon => {
    if (!pokemon || pokemon.isFainted || pokemon.hp <= 0) return;
    if (pokemon.heldItem !== 'room-service') return;
    if (Klutz.isItemSuppressed(pokemon, state)) return;

    pokemon.statStages.speed = Math.max(-6, pokemon.statStages.speed - 1);
    consumeHeldItem(pokemon, logs, state);
    log(logs, `${pokemon.name} usou o ${itemName}: sua Velocidade caiu!`, 'text-blue-600 font-bold');
  });
}
