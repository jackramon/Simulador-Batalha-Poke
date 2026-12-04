import { Pokemon, BattleState, Move } from '../../../../types';
import * as Klutz from '../abilities/klutz';

/**
 * Óculos de Proteção (Safety Goggles).
 * Regra oficial: o portador é imune a movimentos de pó/esporo e ao dano residual de clima
 * (Areia e Granizo). Os demais efeitos climáticos continuam valendo.
 *
 * Klutz, Sala Mágica e Embargo suprimem o item; um item removido não protege mais.
 */
const POWDER_MOVES = [
    'spore', 'sleep-powder', 'poison-powder', 'stun-spore',
    'cotton-spore', 'powder', 'rage-powder', 'magic-powder'
];

export function isSafetyGogglesActive(holder: Pokemon, state?: BattleState): boolean {
    if (holder.isFainted) return false;
    if (holder.heldItem !== 'safety-goggles') return false;
    return !Klutz.isItemSuppressed(holder, state);
}

export function isImmuneToPowderMove(holder: Pokemon, move: Move, state?: BattleState): boolean {
    if (!POWDER_MOVES.includes(move.name)) return false;
    return isSafetyGogglesActive(holder, state);
}

export function isImmuneToWeatherDamage(holder: Pokemon, state?: BattleState): boolean {
    return isSafetyGogglesActive(holder, state);
}
