import { Pokemon, Move, BattleState } from '../../../../types';
import { BattlePRNG, nextBattleRandom } from '../../../../utils/prng';
import * as Effects from '../../../effectHandlers';
import * as NeutralizingGas from './neutralizing_gas';

/**
 * Lógica para a habilidade Corrente Tóxica (Toxic Chain).
 * Regra Oficial: quando o portador atinge um oponente com um movimento de dano, há 30% de chance
 * de o alvo ficar gravemente envenenado (Toxic).
 *
 * - Um único draw por golpe que atinge o alvo (nunca por acerto de multi-golpe).
 * - Nenhum draw quando a habilidade não está envolvida (golpe de status, alvo já desmaiado,
 *   substituo absorvendo o golpe) nem quando ela está suprimida (Gás Neutralizante/Ácido Gástrico).
 * - Imunidades de tipo, Safeguard, terreno e habilidades são resolvidas por `applyStatus`.
 */
export function handleToxicChain(
    attacker: Pokemon,
    defender: Pokemon,
    move: Move,
    logs: {message: string, color: string}[],
    prng?: BattlePRNG,
    state?: BattleState
) {
    if (attacker.ability !== 'toxic-chain') return;
    if (move.damageClass === 'status' || defender.isFainted) return;

    // Habilidade suprimida não rola nada: sem Gás Neutralizante nem Ácido Gástrico.
    if (!NeutralizingGas.canAbilityTrigger(attacker, state)) return;

    if (nextBattleRandom(state, prng) < 0.3) {
        // applyStatus aplica imunidades de tipo, Safeguard, terreno e habilidades do alvo.
        Effects.applyStatus(defender, 'toxic', logs, attacker, false, state);
    }
}
