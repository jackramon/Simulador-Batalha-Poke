
import { Pokemon, Move, BattleState } from '../../../../types';
import { log } from '../../utils';
import { BATTLE_MESSAGES } from '../../../../data/battleMessages';
import * as Venoshock from '../moves/venoshock';

export function getPoisonMovePower(
    attacker: Pokemon,
    defender: Pokemon,
    move: Move,
    state: BattleState | undefined,
    hitIndex: number,
    logs: {message: string, color: string}[]
): number {
    let basePower = move.power;

    switch (move.name) {
        case 'venoshock': {
            const res = Venoshock.getVenoshockPower(defender, basePower);
            if (res.isBoosted && hitIndex === 0) {
                log(logs, BATTLE_MESSAGES.VENOSHOCK_BOOST(), 'text-purple-600 text-xs italic');
            }
            return res.power;
        }
        case 'barb-barrage': {
            // Barragem de Farpas: poder dobrado se o alvo já estiver
            // envenenado (veneno ou veneno grave). O envenenamento em si é
            // o efeito secundário genérico (50%).
            const poisoned = defender.statusEffects?.['poison'] || defender.statusEffects?.['toxic'] || defender.statusEffects?.['bad-poison'];
            return poisoned ? basePower * 2 : basePower;
        }
        default:
            return basePower;
    }
}
