import { Pokemon, LogEntry } from '../../../../types';
import { log } from '../../utils';

/**
 * Lógica para o movimento Dança Lunar (Lunar Dance).
 * Categoria: Status.
 * Efeito oficial: o usuário desmaia e o Pokémon que entra em seu lugar é
 * totalmente curado (HP, PP e condições de status). O desmaio é marcado
 * aqui; a cura do substituto acontece em performSwitch ao ler o marcador
 * 'lunar-dance' deixado no Pokémon que sai.
 */
export const LUNAR_DANCE_KEY = 'lunar-dance';

export function handleLunarDance(attacker: Pokemon, logs: LogEntry[]) {
    if (attacker.isFainted) return;

    attacker.hp = 0;
    attacker.isFainted = true;
    attacker.statusEffects[LUNAR_DANCE_KEY] = { turns: -1, sourceMoveName: 'lunar-dance' };
    log(logs, `${attacker.name} fez uma performance de despedida e desmaiou!`, 'text-purple-600 font-bold italic');
}
