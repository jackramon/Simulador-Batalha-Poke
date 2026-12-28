import { Pokemon, LogEntry } from '../../../../types';
import { log } from '../../utils';

/**
 * Lógica para o movimento Bloqueio de Esteira (Mat Block).
 * Categoria: Status. Prioridade: 0.
 * Efeito oficial: protege o usuário de golpes de DANO apenas no primeiro
 * turno depois que ele entra em campo. O bloqueio é aplicado no passo de
 * dano do pipeline (status 'mat-block' em protectStatuses), então golpes
 * de status continuam acertando.
 */
export function handleMatBlock(attacker: Pokemon, logs: LogEntry[]) {
    if (attacker.isFainted) return;

    // turnsActive é 0 no turno de entrada e incrementa no final do turno
    // (mesma fonte do First Impression/Fake Out).
    if ((attacker.turnsActive ?? 0) > 0) {
        log(logs, `Mas falhou!`, 'text-gray-500 italic');
        return;
    }

    attacker.statusEffects['mat-block'] = { turns: 1 };
    log(logs, `${attacker.name} se protegeu usando um tapete como escudo!`, 'text-blue-500 font-bold');
}
