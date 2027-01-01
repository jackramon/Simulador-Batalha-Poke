import { Pokemon, BattleState, LogEntry } from '../../../../types';
import { handleDelayedAttackStart } from './delayedAttack';

/**
 * Compatibilidade: a Visão do Futuro usa a implementação única de ataques
 * adiados (`delayedAttack.ts`), compartilhada com o Desejo Fatal. O
 * agendamento é por posição (nunca `statusEffects` do alvo).
 */
export function handleFutureSightStart(
    attacker: Pokemon,
    defender: Pokemon,
    logs: LogEntry[],
    state?: BattleState,
) {
    return handleDelayedAttackStart(attacker, defender, {
        name: 'future-sight', displayName: 'Visão do Futuro', power: 120, type: 'psychic',
        accuracy: 100, isStatus: false, damageClass: 'special', uses: 0, maxUses: 0, description: '',
    }, logs, state);
}
