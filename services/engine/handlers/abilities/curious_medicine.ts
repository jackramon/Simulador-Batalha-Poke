import { Pokemon } from '../../../../types';
import { log } from '../../utils';

/**
 * Lógica da habilidade Remédio Curioso (Curious Medicine).
 *
 * Regra oficial: ao entrar em campo, remove todas as mudanças de atributo
 * dos aliados (Showdown onStart: `adjacentAllies().clearBoosts()`). O próprio
 * portador NÃO é alvo. Ajuste 1v1 deste motor (mesmo modelo de Hospitalidade
 * e Coestrelato): o único aliado é o Pokémon do mesmo lado que acabou de sair
 * de campo (`lastPokemon`, instantâneo tirado antes do reset da troca).
 *
 * - Troca normal: o aliado que saiu já foi resetado pelo `performSwitch`,
 *   então o efeito é um no-op sem log (estágios já zerados).
 * - Baton Pass: os estágios herdados pelo portador são limpos — quem recebe
 *   (portador) e quem saiu terminam zerados.
 * - Sem sorteio de PRNG.
 */
export function handleCuriousMedicine(
    pokemon: Pokemon,
    lastPokemon: Pokemon | null,
    logs: { message: string; color: string }[]
): boolean {
    if (pokemon.ability !== 'curious-medicine' || !lastPokemon) {
        return false;
    }

    const zeroStages = {
        accuracy: 0, evasion: 0, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0,
    };

    let cleanedSomething = false;

    // O aliado que saiu: limpa apenas se ainda houver estágios a remover
    // (na troca normal o performSwitch já resetou — no-op sem log).
    if (Object.values(lastPokemon.statStages).some(stage => stage !== 0)) {
        lastPokemon.statStages = { ...zeroStages };
        cleanedSomething = true;
    }

    // Baton Pass: os estágios herdados pelo portador são limpos; na troca
    // normal o portador entra zerado (ou com auto-buffs de entrada posteriores).
    if (Object.values(pokemon.statStages).some(stage => stage !== 0)) {
        pokemon.statStages = { ...zeroStages };
        cleanedSomething = true;
    }

    if (!cleanedSomething) return false;

    log(logs, `O Remédio Curioso de ${pokemon.name} removeu as mudanças de atributo de ${lastPokemon.name}!`, 'text-green-600 font-bold italic');
    return true;
}
