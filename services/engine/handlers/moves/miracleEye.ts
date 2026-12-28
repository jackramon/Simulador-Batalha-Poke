import { Pokemon, LogEntry } from '../../../../types';
import { log } from '../../utils';

/**
 * Lógica para o movimento Olho Milagroso (Miracle Eye).
 * Categoria: Status (alvo: oponente).
 * Efeito oficial: o alvo fica marcado até sair de campo — aumentos de
 * Evasiva são ignorados contra ele (mechanics/accuracy) e golpes Psíquicos
 * acertam alvos do tipo Sombrio (mechanics/effectiveness). Os estágios de
 * Evasiva NÃO são resetados (isso é o Foresight).
 */
export function handleMiracleEye(attacker: Pokemon, defender: Pokemon, logs: LogEntry[]) {
    if (defender.isFainted) return;

    if (defender.statusEffects['miracle-eye']) {
        log(logs, `Mas falhou!`, 'text-gray-500 italic');
        return;
    }

    defender.statusEffects['miracle-eye'] = {
        turns: -1,
        sourceMoveName: 'miracle-eye',
    };
    log(logs, `${defender.name} foi marcado pelo Olho Milagroso!`, 'text-blue-600 font-bold italic');
}
