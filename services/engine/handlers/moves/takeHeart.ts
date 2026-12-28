import { Pokemon, BattleState, LogEntry } from '../../../../types';
import { log } from '../../utils';
import * as StatChanges from './statChanges';

const CURABLE_STATUSES = ['burn', 'poison', 'toxic', 'paralysis', 'sleep', 'freeze'];

/**
 * Lógica para o movimento Tomar Coragem (Take Heart).
 * Categoria: Status.
 * Efeito oficial (Gen 9): cura as condições não-voláteis do usuário e
 * aumenta seu Atq. Especial e sua Def. Especial em 1 estágio cada. Não
 * falha quando não há condição para curar.
 */
export function handleTakeHeart(attacker: Pokemon, logs: LogEntry[], state?: BattleState) {
    if (attacker.isFainted) return;

    const cured = CURABLE_STATUSES.filter(s => attacker.statusEffects[s]);
    for (const status of cured) {
        delete attacker.statusEffects[status];
    }
    if (cured.length > 0) {
        log(logs, `${attacker.name} curou seu problema de status!`, 'text-green-600 font-bold');
    }

    StatChanges.applyMoveStatChange(attacker, 'spAttack-up', logs, false, false, 'take-heart', state);
    StatChanges.applyMoveStatChange(attacker, 'spDefense-up', logs, false, false, 'take-heart', state);
}
