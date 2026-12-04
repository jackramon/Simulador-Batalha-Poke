import { Pokemon, BattleState, LogEntry } from '../../../../types';
import { ITEMS_DATA } from '../../../../data/items';
import { log } from '../../utils';
import * as Klutz from '../abilities/klutz';
import * as Unburden from '../abilities/unburden';
import * as Terrain from '../terrain';

/**
 * Balão de Ar (Air Balloon).
 * Enquanto intacto e não suprimido (Klutz, Sala Mágica, Embargo), concede imunidade aos
 * golpes de Terra — exceto Ataque de Areia — desde que o portador esteja flutuando.
 * Gravidade, Derrubada e Bola de Ferro aterram o portador e anulam a proteção.
 *
 * O balão estoura e é consumido quando o portador é atingido por um movimento de dano.
 * Golpes de status, dano residual e efeitos próprios (recuo, confusão) não o estouram.
 */
export function isAirBalloonActive(holder: Pokemon, state?: BattleState): boolean {
    if (holder.isFainted) return false;
    if (holder.heldItem !== 'air-balloon') return false;
    return !Klutz.isItemSuppressed(holder, state);
}

export function blocksGroundMove(
    holder: Pokemon,
    moveType: string,
    moveName: string,
    state?: BattleState
): boolean {
    if (moveType !== 'ground' || moveName === 'sand-attack') return false;
    if (!isAirBalloonActive(holder, state)) return false;
    // Gravidade / Smack Down / Ingrain / Bola de Ferro aterram o portador.
    return !Terrain.isGrounded(holder, state);
}

export function handleAirBalloonPop(holder: Pokemon, logs: LogEntry[]): boolean {
    if (holder.heldItem !== 'air-balloon') return false;

    holder.heldItem = null;
    holder.consumedItem = 'air-balloon';

    const itemName = ITEMS_DATA['air-balloon']?.name || 'Balão de Ar';
    log(logs, `O ${itemName} de ${holder.name} estourou!`, 'text-blue-500 font-bold');
    Unburden.triggerUnburden(holder, logs);

    return true;
}
