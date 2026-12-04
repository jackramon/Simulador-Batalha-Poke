import { Pokemon, BattleState, LogEntry } from '../../../../types';
import { ITEMS_DATA } from '../../../../data/items';
import { log } from '../../utils';
import * as Klutz from '../abilities/klutz';
import * as Unburden from '../abilities/unburden';

/**
 * Seguro Fraqueza (Weakness Policy).
 * Regra oficial: ao sofrer um golpe de dano super efetivo, o portador ganha +2 de Ataque
 * e +2 de Ataque Especial e o item é consumido. Dano neutro/resistido, golpes de status,
 * Substituto que absorveu o golpe e portador desmaiado não ativam o item.
 */
export function handleWeaknessPolicy(
    pokemon: Pokemon,
    typeMultiplier: number,
    appliedDamage: number,
    logs: LogEntry[],
    state?: BattleState
): boolean {
    if (pokemon.isFainted || pokemon.hp <= 0) return false;
    if (pokemon.heldItem !== 'weakness-policy') return false;
    if (appliedDamage <= 0) return false;
    if (typeMultiplier < 2) return false;
    if (Klutz.isItemSuppressed(pokemon, state)) return false;

    const itemName = ITEMS_DATA['weakness-policy']?.name || 'Seguro Fraqueza';
    pokemon.heldItem = null;
    pokemon.consumedItem = 'weakness-policy';

    pokemon.statStages.attack = Math.min(6, pokemon.statStages.attack + 2);
    pokemon.statStages.spAttack = Math.min(6, pokemon.statStages.spAttack + 2);

    log(logs, `${pokemon.name} usou o ${itemName}! Seu Ataque e Ataque Especial aumentaram!`, 'text-orange-600 font-bold');
    Unburden.triggerUnburden(pokemon, logs);

    return true;
}
