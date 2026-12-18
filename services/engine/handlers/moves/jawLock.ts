import { BattleState, LogEntry, Pokemon } from '../../../../types';
import { log } from '../../utils';

/**
 * Identidade canônica usada para ligar os dois Pokémon presos pelo golpe.
 * Em batalha o `instanceId` existe e distingue espécies repetidas; o id da espécie
 * só é fallback para chamadas diretas sem normalização do estado.
 */
const identityOf = (pokemon: Pokemon): string => String(pokemon.instanceId ?? pokemon.id);

/**
 * Lógica do movimento Trava de Mandíbula (Jaw Lock).
 *
 * Regra oficial: golpe de dano que, ao acertar o Pokémon alvo, impede o usuário e o
 * alvo de fugir ou trocar até que um dos dois deixe o campo. Não há dano residual.
 *
 * - Pokémon Fantasma são imunes ao aprisionamento.
 * - Se qualquer um dos dois já estiver preso por outro `cant-escape`, o efeito não é
 *   substituído nem recriado.
 * - O efeito é volátil: a troca normal limpa o Pokémon que sai e a limpeza do parceiro
 *   é feita por `sourceId` (ver `clearJawLockPartner`).
 * - A função não consome sorteio do PRNG.
 */
export function handleJawLock(attacker: Pokemon, defender: Pokemon, logs: LogEntry[]): boolean {
    if (attacker.isFainted || defender.isFainted) return false;

    // Regra Gen 6+: Fantasma não pode ser preso por Trap.
    if (attacker.types.includes('ghost') || defender.types.includes('ghost')) return false;

    // Um aprisionamento mútuo não sobrescreve um `cant-escape` já existente.
    if (attacker.statusEffects['cant-escape'] || defender.statusEffects['cant-escape']) return false;

    attacker.statusEffects['cant-escape'] = {
        turns: -1,
        sourceMoveName: 'jaw-lock',
        sourceId: identityOf(defender),
        isVolatile: true,
    };

    defender.statusEffects['cant-escape'] = {
        turns: -1,
        sourceMoveName: 'jaw-lock',
        sourceId: identityOf(attacker),
        isVolatile: true,
    };

    log(logs, `${attacker.name} e ${defender.name} ficaram presos pela mordida!`, 'text-purple-600 font-bold italic');
    return true;
}

/**
 * Fim do aprisionamento mútuo: quando um dos Pokémon sai de campo, o parceiro que
 * continua em campo não pode manter um `cant-escape` órfão de jaw-lock.
 *
 * A identidade do parceiro foi guardada em `sourceId`; além do outro ativo, a
 * limpeza também alcança o registro da equipe para os caminhos de troca forçada.
 */
export function clearJawLockPartner(state: BattleState, outgoing: Pokemon, logs?: LogEntry[]): void {
    const outgoingId = identityOf(outgoing);
    const candidates: (Pokemon | null)[] = [
        outgoing,
        state.currentPokemon1,
        state.currentPokemon2,
        ...state.team1,
        ...state.team2,
    ];

    for (const pokemon of candidates) {
        if (!pokemon || pokemon === outgoing) continue;
        const effect = pokemon.statusEffects['cant-escape'];
        if (effect?.sourceMoveName === 'jaw-lock' && effect.sourceId === outgoingId) {
            delete pokemon.statusEffects['cant-escape'];
            if (logs) log(logs, `${pokemon.name} se libertou do fechamento de mandíbula!`, 'text-gray-500 italic');
        }
    }
}