import { Pokemon, BattleState, LogEntry, StatStages } from '../../../../types';
import { ABILITY_EFFECTS } from '../../../../data/abilities';
import { STAT_NAMES_PT } from '../../../../data/pokemon';
import { log } from '../../utils';
import * as NeutralizingGas from './neutralizing_gas';

/**
 * Elevação (Eelevate) — habilidade exclusiva da Mega Eelektross.
 * Combina dois efeitos oficiais:
 * 1. Levitação: o Pokémon flutua, ficando imune a golpes do tipo Terra e
 *    aos hazards de chão (Espinhos, Espinhos Tóxicos, Teia Pegajosa e
 *    Armadilha de Arena). O aterramento forçado (Gravidade, Enraizar,
 *    Derrubada, Bola de Ferro) e o Ácido Gástrico/Gás Neutralizante
 *    desativam a flutuação — resolvidos em `handlers/terrain.ts` e
 *    `mechanics/effectiveness.ts`.
 * 2. Ultra Impulso: ao nocautear um oponente com um golpe de dano, o
 *    portador aumenta em 1 estágio o seu atributo mais alto (exceto HP),
 *    com teto de +6.
 *
 * Não consome draws de PRNG.
 */

/**
 * Verifica se a Elevação do portador está ativa (sem supressão por
 * Gás Neutralizante/Ácido Gástrico).
 */
export function isEelevateActive(pokemon: Pokemon | null | undefined, state?: BattleState): boolean {
    if (!pokemon || pokemon.ability !== 'eelevate') return false;
    return NeutralizingGas.canAbilityTrigger(pokemon, state);
}

/**
 * Aumenta em 1 estágio o atributo mais alto do atacante (exceto HP)
 * quando ele nocauteia um oponente com um golpe. Devolve `true` quando
 * o aumento aconteceu.
 */
export function handleEelevateKnockoutBoost(attacker: Pokemon, logs: LogEntry[], state?: BattleState): boolean {
    if (!isEelevateActive(attacker, state)) return false;

    const stats = [
        { key: 'attack', val: attacker.attackStat },
        { key: 'defense', val: attacker.defenseStat },
        { key: 'spAttack', val: attacker.spAttackStat },
        { key: 'spDefense', val: attacker.spDefenseStat },
        { key: 'speed', val: attacker.speedStat },
    ];
    stats.sort((a, b) => b.val - a.val);
    const highestStatKey = stats[0].key as keyof StatStages;

    if (attacker.statStages[highestStatKey] >= 6) return false;

    attacker.statStages[highestStatKey]++;
    const abilityName = ABILITY_EFFECTS[attacker.ability]?.name || attacker.ability;
    log(logs, `${attacker.name} aumentou seu ${STAT_NAMES_PT[highestStatKey]} devido a ${abilityName}!`, 'text-indigo-600 font-bold');
    return true;
}
