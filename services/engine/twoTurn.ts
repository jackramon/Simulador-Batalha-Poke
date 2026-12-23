import { BattleState, Pokemon } from '../../types';
import { TWO_TURN_MOVES } from '../../data/moves';
import * as AirLock from './handlers/abilities/air_lock';

/** Clima realmente ativo na batalha (nulo quando suprimido por Air Lock / Nuvem Nove). */
export function effectiveWeatherName(state: BattleState): BattleState['weather'] {
    return AirLock.isWeatherSuppressed(state) ? 'none' : state.weather;
}

/**
 * Movimentos de dois turnos que dispensam o turno de carga em certas condições:
 * Solar Beam / Solar Blade no Sol e Electro Shot na Chuva.
 * Fonte única da regra — o motor decide o turno real e a animação lê daqui para
 * não desenhar dano no turno em que o movimento só está sendo carregado.
 */
export function skipsTwoTurnCharge(moveName: string | undefined | null, effectiveWeather: string): boolean {
    if (!moveName) return false;
    if (moveName === 'solar-beam' || moveName === 'solar-blade') return effectiveWeather === 'sun';
    if (moveName === 'electro-shot') return effectiveWeather === 'rain';
    return false;
}

export type TwoTurnPhase = 'charge' | 'release';

/** Golpes de dois turnos que tiram o sprite de cena enquanto armados. */
export const CHARGING_VANISH_MOVES: readonly string[] = [
    'dig', 'dive', 'fly', 'bounce', 'phantom-force', 'shadow-force',
];

/** `true` quando o golpe armado esconde o sprite (e a sombra) entre os turnos. */
export function hidesSpriteWhileCharging(moveName: string | undefined | null): boolean {
    return !!moveName && CHARGING_VANISH_MOVES.includes(moveName);
}

/**
 * Fase do movimento de dois turnos na ação atual do atacante:
 * - `charge`: primeiro turno (o dano ainda não acontece);
 * - `release`: segundo turno (o movimento é liberado e só então causa dano).
 * Retorna `null` quando o movimento não é de dois turnos.
 */
export function getTwoTurnPhase(
    attacker: Pick<Pokemon, 'chargingMove'> | null | undefined,
    moveName: string | undefined | null,
    state?: BattleState | null,
): TwoTurnPhase | null {
    if (!attacker || !moveName || !TWO_TURN_MOVES[moveName]) return null;
    // Qualquer movimento já armado está sendo liberado neste turno (mesma leitura do motor).
    if (attacker.chargingMove) return 'release';
    if (state && skipsTwoTurnCharge(moveName, effectiveWeatherName(state))) return 'release';
    return 'charge';
}
