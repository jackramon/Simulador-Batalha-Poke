
import { Pokemon, BattleState } from '../../../../types';
import { log } from '../../utils';
import * as Klutz from '../abilities/klutz';
import { getPokemonPlayerNum, isSamePokemonInstance } from '../../../../utils/pokemonIdentity';

/**
 * Lógica para o item Botão de Ejeção (Eject Button).
 * Efeito: Se o portador for atingido por um ataque de dano e sobreviver,
 * o item é consumido e o portador troca de lugar imediatamente.
 */
export function handleEjectButton(
    holder: Pokemon, 
    state: BattleState, 
    logs: {message: string, color: string}[]
): boolean {
    // 1. Verificações Básicas
    // O item só troca o portador se ele sobreviver ao golpe. `isFainted` ainda não foi
    // marcado neste ponto do pipeline, então o PV zerado precisa ser checado explicitamente
    // para não consumir o Botão de Ejeção em um golpe fatal.
    if (holder.heldItem !== 'eject-button' || holder.hp <= 0 || holder.isFainted) {
        return false;
    }

    // 2. Verifica se o item está suprimido (Klutz, Magic Room - não imp., etc)
    if (Klutz.isItemSuppressed(holder, state)) {
        return false;
    }

    // 3. Verifica se há aliados vivos para trocar
    const isP1 = getPokemonPlayerNum(state, holder) === 1;
    const team = isP1 ? state.team1 : state.team2;
    const hasBackups = team.some(p => !p.isFainted && !isSamePokemonInstance(p, holder));

    if (!hasBackups) {
        return false;
    }

    // --- ATIVAÇÃO ---

    // 4. Consome o Item
    holder.heldItem = null;
    holder.consumedItem = 'eject-button';

    log(logs, `O Botão de Ejeção de ${holder.name} foi ativado!`, 'text-yellow-600 font-bold');
    
    // Retorna true para sinalizar que uma troca foi solicitada (defenderSwitchRequested)
    return true;
}
