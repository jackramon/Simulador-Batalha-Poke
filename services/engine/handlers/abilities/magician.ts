import { Pokemon, Move, BattleState } from '../../../../types';
import { log } from '../../utils';
import { ITEMS_DATA } from '../../../../data/items';
import * as NeutralizingGas from './neutralizing_gas';

/**
 * Lógica para a habilidade Mágico (Magician).
 * Regra Oficial: se o Pokémon atingir um oponente com um movimento de dano e não estiver segurando
 * um item, ele rouba o item segurado pelo alvo.
 *
 * Restrições oficiais já modeladas no roubo de itens (`handlers/moves/thief.ts`): Viscosidade
 * (Sticky Hold) bloqueia, Placas de Arceus, Memórias de Silvally e Energia Booster de Pokémon
 * paradoxo com habilidade ativa não podem ser roubadas, e item Choice libera o travamento.
 */
export function handleMagician(
    attacker: Pokemon, 
    defender: Pokemon, 
    move: Move, 
    logs: {message: string, color: string}[],
    state?: BattleState
) {
    // 1. Verificações básicas: movimento de dano, atacante vivo, defensor vivo
    if (move.damageClass === 'status' || attacker.isFainted || defender.isFainted) return;

    // 2. Habilidade ativa e não suprimida (Gás Neutralizante/Ácido Gástrico)
    if (attacker.ability !== 'magician') return;
    if (!NeutralizingGas.canAbilityTrigger(attacker, state)) return;

    // 3. Condições de roubo: atacante sem item e defensor com item
    if (attacker.heldItem || !defender.heldItem) return;

    const isGasActive = NeutralizingGas.isGasActive(state);
    const defenderAbilitySuppressed = NeutralizingGas.isAbilitySuppressed(defender.ability, isGasActive);

    // 4. Imunidade: Viscosidade (Sticky Hold) impede o roubo de item
    if (defender.ability === 'sticky-hold' && !defenderAbilitySuppressed) {
        log(logs, `A Viscosidade de ${defender.name} impediu que seu item fosse roubado!`, 'text-gray-500 italic text-xs');
        return;
    }

    const stolenItemKey = defender.heldItem;

    // 5. Itens que nunca podem ser roubados (mesmas regras de Thief/Covet)
    if (defender.name.includes('Arceus') && stolenItemKey.endsWith('-plate')) return;
    if (defender.name.includes('Silvally') && stolenItemKey.endsWith('-memory')) return;
    if (
        stolenItemKey === 'booster-energy'
        && (defender.ability === 'protosynthesis' || defender.ability === 'quark-drive')
        && !defenderAbilitySuppressed
    ) {
        return;
    }

    const itemName = ITEMS_DATA[stolenItemKey]?.name || stolenItemKey;

    // 6. Executa a transferência no draft atual; item Choice libera o travamento do defensor
    if (stolenItemKey.includes('choice')) {
        defender.lockedMove = null;
    }
    attacker.heldItem = stolenItemKey;
    defender.heldItem = null;
    defender.hadItem = true; // Marca que o defensor perdeu o item

    log(logs, `${attacker.name} roubou o item ${itemName} de ${defender.name} com sua habilidade Mágico!`, 'text-purple-600 font-bold italic');
}
