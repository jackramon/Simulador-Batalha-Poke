import { Pokemon, BattleState, LogEntry } from '../../../../types';
import * as StatChanges from './statChanges';

/**
 * Lógica para o movimento Dança da Vitória (Victory Dance).
 * Categoria: Status.
 * Efeito oficial (Gen 9): +1 em Ataque, Defesa e Velocidade do usuário.
 * A magnitude sai do caminho genérico applyMoveStatChange com o nome do
 * golpe (não está em magnitudeTwoMoves: é +1 por atributo).
 */
export function handleVictoryDance(attacker: Pokemon, logs: LogEntry[], state?: BattleState) {
    if (attacker.isFainted) return;
    StatChanges.applyMoveStatChange(attacker, 'attack-up', logs, false, false, 'victory-dance', state);
    StatChanges.applyMoveStatChange(attacker, 'defense-up', logs, false, false, 'victory-dance', state);
    StatChanges.applyMoveStatChange(attacker, 'speed-up', logs, false, false, 'victory-dance', state);
}
