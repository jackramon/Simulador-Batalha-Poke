import { Pokemon, BattleState, LogEntry } from '../../../../types';
import { handleDelayedAttackStart } from './delayedAttack';

/**
 * Compatibilidade: o Desejo Fatal usa a implementação única de ataques
 * adiados (`delayedAttack.ts`), compartilhada com a Visão do Futuro. O
 * agendamento é por posição (nunca `statusEffects` do alvo).
 */
export function handleDoomDesireStart(
    attacker: Pokemon,
    defender: Pokemon,
    logs: LogEntry[],
    state?: BattleState,
) {
    return handleDelayedAttackStart(attacker, defender, {
        name: 'doom-desire', displayName: 'Desejo Fatal', power: 140, type: 'steel',
        accuracy: 100, isStatus: false, damageClass: 'special', uses: 0, maxUses: 0, description: '',
    }, logs, state);
}
