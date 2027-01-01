import { BattlePRNG } from '../../../../utils/prng';
import { Pokemon, BattleState as BS, Move, LogEntry, PendingDelayedAttack } from '../../../../types';
import { log } from '../../utils';
import { logDirectDamage, logFaint } from '../../../../utils/battleLogEvents';
import { BATTLE_MESSAGES } from '../../../../data/battleMessages';
import { calculateDamage } from '../damageUtils';
import { calculateTypeEffectiveness } from '../../mechanics/effectiveness';
import * as FocusSash from '../items/focusSash';
import * as Endure from './endure';

/**
 * Ataques adiados (Desejo Fatal / Visão do Futuro) — mecânica Gen V+.
 *
 * O efeito pendente pertence à POSIÇÃO/lado do campo alvo, nunca ao Pokémon:
 * fica em `BattleState.p1/PendingDelayedAttack`/`p2PendingDelayedAttack`, não
 * aparece em `statusEffects` (sem selo/texto cru no card), não acompanha o
 * Pokémon na troca e não some quando ele sai. Quem estiver na posição alvo
 * na queda é quem apanha.
 *
 * Cronologia: no turno do uso não há dano — só o agendamento. O tick de fim
 * de turno decrementa `turnsLeft` (3 → 2 no uso, 1 no seguinte, 0 no fim do
 * segundo turno depois) e o dano cai nessa hora, calculado com o Ataque
 * Especial natural do usuário e a Defesa Especial de quem estiver na posição.
 * Se o usuário saiu/desmaiou, usa o snapshot natural guardado no agendamento
 * (sem item, sem habilidade, sem estágios). Protect no turno da queda não
 * bloqueia (o golpe previsto não passa pelo pipeline de proteção).
 */

export type DelayedAttackKind = PendingDelayedAttack['kind'];

const DELAYED_MOVES: Record<string, { kind: DelayedAttackKind; type: string; power: number; displayName: string }> = {
    'doom-desire': { kind: 'doom-desire', type: 'steel', power: 140, displayName: 'Desejo Fatal' },
    'future-sight': { kind: 'future-sight', type: 'psychic', power: 120, displayName: 'Visão do Futuro' },
};

const pendingKey = (side: 1 | 2): 'p1PendingDelayedAttack' | 'p2PendingDelayedAttack' =>
    side === 1 ? 'p1PendingDelayedAttack' : 'p2PendingDelayedAttack';

/** Lado do usuário: identifica pelo ativo do P1 (instância; espécie+nome é só fallback). */
const userSideOf = (attacker: Pokemon, state: BS): 1 | 2 => {
    const p1 = state.currentPokemon1;
    const same = attacker.instanceId
        ? p1?.instanceId === attacker.instanceId
        : p1?.id === attacker.id && p1?.name === attacker.name;
    return same ? 1 : 2;
};

export function getPendingDelayedAttack(state: BS, side: 1 | 2): PendingDelayedAttack | null {
    return state[pendingKey(side)] ?? null;
}

/**
 * Agenda o ataque adiado. Falha (sem dano) se já houver Desejo Fatal OU
 * Visão do Futuro pendente para a mesma posição alvo.
 * Retorna true se agendou.
 */
export function handleDelayedAttackStart(
    attacker: Pokemon,
    defender: Pokemon,
    move: Move,
    logs: LogEntry[],
    state?: BS,
): boolean {
    const spec = DELAYED_MOVES[move.name];
    if (!spec || !state) return false;
    void defender;

    const userSide = userSideOf(attacker, state);
    const targetSide: 1 | 2 = userSide === 1 ? 2 : 1;

    if (getPendingDelayedAttack(state, targetSide)) {
        log(logs, 'Mas falhou! Já existe um ataque previsto para este alvo.', 'text-gray-500 italic');
        attacker.lastMoveFailed = true;
        return false;
    }

    const pending: PendingDelayedAttack = {
        kind: spec.kind,
        turnsLeft: 3,
        userSide,
        userInstanceId: attacker.instanceId,
        spAttackStat: attacker.spAttackStat,
        types: [...attacker.types],
        level: attacker.level || 50,
    };
    state[pendingKey(targetSide)] = pending;

    log(logs, spec.kind === 'doom-desire'
        ? BATTLE_MESSAGES.DOOM_DESIRE_START(attacker.name)
        : BATTLE_MESSAGES.FUTURE_SIGHT_START(attacker.name), 'text-indigo-600 font-bold italic');
    attacker.lastMoveFailed = false;
    return true;
}

const findUserPokemon = (state: BS, pending: PendingDelayedAttack): Pokemon | null => {
    const team = pending.userSide === 1 ? state.team1 : state.team2;
    if (pending.userInstanceId) {
        return team.find(p => p.instanceId === pending.userInstanceId) ?? null;
    }
    const active = pending.userSide === 1 ? state.currentPokemon1 : state.currentPokemon2;
    return active && !active.isFainted ? active : null;
};



/**
 * Tick de fim de turno de um lado: decrementa e, ao zerar, aplica o dano em
 * quem estiver na posição daquele lado. Chamado uma única vez por turno pelo
 * `processTurnEnd` canônico.
 */
export function handleDelayedAttackTurnEnd(
    side: 1 | 2,
    state: BS,
    logs: LogEntry[],
    prng?: BattlePRNG,
): void {
    const key = pendingKey(side);
    const pending = state[key];
    if (!pending) return;

    const target = side === 1 ? state.currentPokemon1 : state.currentPokemon2;
    if (!target || target.isFainted) {
        // Posição vazia/desmaiada: o pendente pertence à posição e NÃO some
        // com a troca/desmaio — só cai quando houver alvo vivo na posição.
        // Ainda assim o relógio anda (o ataque foi previsto para aquele instante).
        pending.turnsLeft--;
        if (pending.turnsLeft <= 0) state[key] = null;
        return;
    }

    pending.turnsLeft--;
    if (pending.turnsLeft > 0) return;
    state[key] = null;

    const spec = DELAYED_MOVES[pending.kind === 'doom-desire' ? 'doom-desire' : 'future-sight'];
    log(logs, BATTLE_MESSAGES.DOOM_DESIRE_HIT(target.name), 'text-gray-700 font-black text-lg');

    const user = findUserPokemon(state, pending);

    // Snapshot natural: cópia rasa do usuário (ou construção mínima quando ele
    // saiu/desmaiou) com estágios zerados, sem item e sem habilidade — o
    // cálculo usa só Ataque Especial natural, tipos e nível.
    const snapshotAttacker: Pokemon = user
        ? {
            ...user,
            heldItem: null,
            ability: 'none',
            statStages: { accuracy: 0, evasion: 0, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0 },
            statusEffects: {},
            isTerastallized: false,
            teraType: undefined,
            isMega: false,
            megaProfile: undefined,
            isFainted: false,
        }
        : {
            ...target,
            name: 'Usuário',
            id: -1,
            instanceId: pending.userInstanceId,
            hp: 1,
            maxHP: 1,
            types: [...pending.types],
            spAttackStat: pending.spAttackStat,
            level: pending.level,
            ability: 'none',
            heldItem: null,
            statStages: { accuracy: 0, evasion: 0, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0 },
            statusEffects: {},
            isFainted: false,
        };

    // O cálculo usa o SpA natural do snapshot — nunca item, habilidade ou
    // estágios do usuário (zerados/removidos acima), em campo ou fora dele.
    const move: Move = {
        name: pending.kind,
        displayName: spec.displayName,
        type: spec.type,
        power: spec.power,
        accuracy: 100,
        isStatus: false,
        damageClass: 'special',
        uses: 0, maxUses: 0, description: '',
    };

    const defenderTypes = target.isTerastallized && target.teraType !== 'stellar'
        ? [target.teraType || 'normal']
        : target.types;
    const eff = calculateTypeEffectiveness(
        move.type,
        defenderTypes,
        target.ability,
        snapshotAttacker.ability,
        move.name,
        { ...target.statusEffects, isTerastallized: target.isTerastallized },
    );

    if (eff.multiplier === 0) {
        log(logs, eff.message, eff.color);
        return;
    }
    if (eff.multiplier !== 1) {
        log(logs, eff.message, eff.color);
    }

    const damage0 = calculateDamage(
        snapshotAttacker,
        target,
        move,
        state.weather,
        false,
        eff.multiplier,
        0,
        logs,
        state,
        undefined,
        undefined,
        prng,
    );
    if (damage0 <= 0) return;

    // Itens que dependem de "atingir o Pokémon" (Faixa de Foco) valem para o
    // ataque previsto, como para qualquer golpe de dano direto.
    let damage = FocusSash.applyFocusSash(target, damage0, logs, state);
    damage = Endure.applyEndure(target, damage, logs);
    if (damage <= 0) return;

    const hpBefore = target.hp;
    target.hp = Math.max(0, target.hp - damage);
    const applied = hpBefore - target.hp;
    if (applied > 0) logDirectDamage(logs, target, applied);

    if (target.hp === 0) {
        target.isFainted = true;
        logFaint(logs, target);
    }
}

/** Compatibilidade: handlers antigos delegam para a implementação única. */
export function handleDoomDesireStart(attacker: Pokemon, defender: Pokemon, logs: LogEntry[], state?: BS) {
    return handleDelayedAttackStart(attacker, defender, { name: 'doom-desire' } as Move, logs, state);
}

export function handleFutureSightStart(attacker: Pokemon, defender: Pokemon, logs: LogEntry[], state?: BS) {
    return handleDelayedAttackStart(attacker, defender, { name: 'future-sight' } as Move, logs, state);
}
