import { Pokemon, Move, LogEntry, BattleState } from '../../../../types';
import { log } from '../../utils';
import * as NeutralizingGas from './neutralizing_gas';
import * as MoldBreaker from './mold_breaker';
import * as SheerForce from './sheer_force';

/**
 * Lógica da habilidade Frenesi (Berserk).
 * 
 * Regra oficial:
 * 1. Um golpe de dano que reduza o HP do portador para metade ou menos do HP máximo
 *    aumenta o Atq. Especial do portador em 1 estágio.
 * 2. A ativação ocorre no golpe que causou a travessia do limiar, antes de efeitos
 *    de restauração do item segurado.
 * 3. Não é ativada por dano indireto (clima, status, hazards etc).
 * 4. Sheer Force suprime a ativação, porque o golpe deixa de ter o efeito secundário
 *    que dispararia a habilidade.
 */
export function handleBerserk(
    defender: Pokemon,
    attacker: Pokemon,
    move: Move,
    previousHp: number,
    logs: LogEntry[],
    state?: BattleState
): boolean {
    if (defender.ability !== 'berserk' || defender.isFainted) return false;

    // Supressões oficiais: Gás Neutralizante e habilidades que ignoram habilidades.
    if (!NeutralizingGas.canAbilityTrigger(defender, state)) return false;
    if (MoldBreaker.suppressesAbilities(attacker.ability)) return false;

    // Um golpe só ativa Berserk se ele realmente reduziu o HP para o limiar.
    const halfHp = Math.floor(defender.maxHP / 2);
    const wasAboveHalf = previousHp > halfHp;
    const isBelowHalf = defender.hp <= halfHp;
    if (!wasAboveHalf || !isBelowHalf) return false;

    // Sheer Force suprime a ativação apenas quando o golpe é elegível para o bônus.
    if (SheerForce.isMoveBoosted(move) && attacker.ability === 'sheer-force') return false;

    if (defender.statStages.spAttack >= 6) return false;

    defender.statStages.spAttack++;
    log(logs, `O Frenesi de ${defender.name} aumentou seu Atq. Especial!`, 'text-purple-600 font-bold');
    return true;
}