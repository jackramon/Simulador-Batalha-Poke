import { Pokemon, BattleState, LogEntry } from '../../../../types';
import { log } from '../../utils';
import * as StatChanges from './statChanges';

/**
 * Lógica para o movimento Arrumação (Tidy Up).
 * Categoria: Status.
 * Efeito oficial: remove Spikes, Toxic Spikes, Stealth Rock, Sticky Web e
 * Substitute dos DOIS lados e aumenta Ataque e Velocidade do usuário em 1.
 * Os atributos sobem mesmo sem nada para remover.
 */
export function handleTidyUp(state: BattleState, attacker: Pokemon, logs: LogEntry[]) {
    if (attacker.isFainted) return;

    for (const hazards of [state.p1Hazards, state.p2Hazards]) {
        hazards.spikes = 0;
        hazards.toxicSpikes = 0;
        hazards.stealthRock = false;
        hazards.stickyWeb = false;
    }

    for (const active of [state.currentPokemon1, state.currentPokemon2]) {
        if (active?.statusEffects?.['substitute']) {
            delete active.statusEffects['substitute'];
        }
    }

    log(logs, `${attacker.name} organizou o campo de batalha!`, 'text-green-600 font-bold italic');

    StatChanges.applyMoveStatChange(attacker, 'attack-up', logs, false, false, 'tidy-up', state);
    StatChanges.applyMoveStatChange(attacker, 'speed-up', logs, false, false, 'tidy-up', state);
}
