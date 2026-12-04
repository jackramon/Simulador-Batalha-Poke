import { Pokemon, BattleState, LogEntry } from '../../../../types';
import { ITEMS_DATA } from '../../../../data/items';
import { log } from '../../utils';
import * as Klutz from '../abilities/klutz';
import * as Unburden from '../abilities/unburden';

/**
 * Faixa de Foco (Focus Sash).
 * Regra oficial: se o portador estiver com o PV cheio e sofrer um golpe de dano que o
 * levaria a 0 PV, ele sobrevive com 1 PV e o item é consumido.
 *
 * A checagem é feita por acerto, no momento em que o dano é aplicado. Isso reproduz a
 * regra de multi-hit: o item só ativa no acerto que encontra o PV cheio (normalmente o
 * primeiro) e os acertos seguintes derrubam o portador. Golpes de status não passam por
 * este caminho, o Substituto absorve o dano antes e Klutz/Sala Mágica/Embargo suprimem o item.
 */
export function applyFocusSash(
    defender: Pokemon,
    damage: number,
    logs: LogEntry[],
    state?: BattleState
): number {
    if (defender.isFainted) return damage;
    if (defender.heldItem !== 'focus-sash') return damage;
    if (defender.hp <= 0 || defender.hp !== defender.maxHP) return damage;
    if (damage < defender.hp) return damage;
    if (Klutz.isItemSuppressed(defender, state)) return damage;

    const itemName = ITEMS_DATA['focus-sash']?.name || 'Faixa de Foco';
    defender.heldItem = null;
    defender.consumedItem = 'focus-sash';

    log(logs, `${defender.name} resistiu ao golpe com sua ${itemName}!`, 'text-blue-600 font-bold');
    Unburden.triggerUnburden(defender, logs);

    return defender.hp - 1;
}
