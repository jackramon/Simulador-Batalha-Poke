import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, createSwitchAction, runCoordinatorTurn } from './coordinator.helpers';
import type { BattleState, LogEntry, Move, Pokemon } from '../../types';
import { PokemonCard, HIDDEN_STATUSES } from '../../components/PokemonCard';
import {
    appendReplayCheckpoint,
    assertReplayCheckpoint,
    createBattleReplay,
    hashBattleReplayState,
    REPLAY_ENGINE_REVISION,
} from '../../services/replayLogic';

const doomDesire = (overrides: Partial<Move> = {}): Move => createMove({
    name: 'doom-desire',
    displayName: 'Desejo Fatal',
    power: 140,
    type: 'steel',
    accuracy: 100,
    isStatus: false,
    damageClass: 'special',
    effect: { status: 'doom-desire', chance: 100 },
    uses: 5,
    maxUses: 5,
    ...overrides,
});

const futureSight = (overrides: Partial<Move> = {}): Move => createMove({
    name: 'future-sight',
    displayName: 'Visão do Futuro',
    power: 120,
    type: 'psychic',
    accuracy: 100,
    isStatus: false,
    damageClass: 'special',
    effect: { status: 'future-sight', chance: 100 },
    uses: 10,
    maxUses: 10,
    ...overrides,
});

const splash = () => createMove({
    name: 'splash',
    displayName: 'Chafariz',
    power: 0,
    type: 'normal',
    isStatus: true,
    damageClass: 'status',
    uses: 40,
    maxUses: 40,
});

const tackle = () => createMove({
    name: 'tackle',
    displayName: 'Tackle',
    power: 40,
    type: 'normal',
    accuracy: 100,
    isStatus: false,
    damageClass: 'physical',
    uses: 35,
    maxUses: 35,
});

const protect = () => createMove({
    name: 'protect',
    displayName: 'Proteger',
    power: 0,
    type: 'normal',
    accuracy: 100,
    isStatus: true,
    damageClass: 'status',
    effect: { status: 'protect', chance: 100 },
    uses: 10,
    maxUses: 10,
    priority: 4,
});

interface Fixture {
    jirachi: Pokemon;
    skeledirge: Pokemon;
    substitute: Pokemon;
    state: BattleState;
}

const baseFixture = (mutate?: (f: Fixture) => void): Fixture => {
    const jirachi = createPokemon({
        id: 385,
        name: 'Jirachi',
        hp: 300,
        maxHP: 300,
        types: ['steel', 'psychic'],
        spAttackStat: 150,
        speedStat: 200,
        moves: [doomDesire(), futureSight(), splash(), tackle()],
    });
    const skeledirge = createPokemon({
        id: 967,
        name: 'Skeledirge',
        hp: 300,
        maxHP: 300,
        types: ['fire', 'ghost'],
        spDefenseStat: 60,
        speedStat: 100,
        moves: [splash(), tackle(), protect()],
    });
    const substitute = createPokemon({
        id: 999,
        name: 'Substituto',
        hp: 300,
        maxHP: 300,
        types: ['normal'],
        spDefenseStat: 300,
        speedStat: 90,
        moves: [splash(), tackle()],
    });
    const state = createBattleState([jirachi], [skeledirge, substitute]);
    const fixture: Fixture = { jirachi, skeledirge, substitute, state };
    mutate?.(fixture);
    return fixture;
};

const CONFIG = createBattleConfig({ forceAccuracyOutcome: 'hit' });

const messages = (logs: LogEntry[]) => logs.map(l => l.message);
const allMessages = (turnResults: Array<{ steps: Array<{ logs: LogEntry[] }> }>) =>
    turnResults.flatMap(t => t.steps.flatMap(s => s.logs.map(l => l.message)));

/** Executa um turno pelo coordenador público e devolve logs + estado final. */
const runTurn = (state: BattleState, p1: any, p2: any, seed = 7001) =>
    runCoordinatorTurn({
        seed,
        initialState: state,
        p1Action: p1,
        p2Action: p2,
        config: CONFIG,
    });

describe('Desejo Fatal / Visão do Futuro — ataque adiado (Gen V+)', () => {
    it('não causa dano no turno do uso, só agenda e registra o log pt-BR', () => {
        const { jirachi, skeledirge, state } = baseFixture();
        const hpBefore = skeledirge.hp;

        const result = runTurn(
            state,
            createMoveAction(jirachi, jirachi.moves[0], 1),
            createMoveAction(skeledirge, skeledirge.moves[0], 2),
        );

        const msgs = messages(result.steps.flatMap(s => s.logs));
        expect(result.finalState.currentPokemon2?.hp).toBe(hpBefore);
        expect(msgs.some(m => m.includes('escolheu o Desejo Fatal como seu destino'))).toBe(true);
        expect(msgs.some(m => m.includes('STAB'))).toBe(false);
        expect(msgs.some(m => m.includes('Não é muito efetivo'))).toBe(false);
        expect(result.steps.filter(s => s.phase === 'after-action').map(s => s.damageDealt)).toEqual([false, false]);
        // Nenhum texto cru nem status no card/estado do oponente.
        expect(result.finalState.currentPokemon2?.statusEffects['doom-desire']).toBeUndefined();
        expect(result.finalState.currentPokemon2?.statusEffects['future-sight']).toBeUndefined();
        expect(HIDDEN_STATUSES).toContain('doom-desire');
        expect(HIDDEN_STATUSES).toContain('future-sight');
        const html = renderToStaticMarkup(React.createElement(PokemonCard, {
            pokemon: result.finalState.currentPokemon2!,
            isPlayer: false,
            weather: 'none',
            team: result.finalState.team2,
        }));
        expect(html).not.toContain('doom-desire');
        expect(html).not.toContain('Desejo Fatal');
    });

    it('sem dano no turno seguinte; dano no fim do segundo turno depois (turno 3)', () => {
        const { jirachi, skeledirge, state } = baseFixture();

        const t1 = runTurn(state,
            createMoveAction(jirachi, jirachi.moves[0], 1),
            createMoveAction(skeledirge, skeledirge.moves[0], 2), 7001);
        expect(t1.finalState.currentPokemon2?.hp).toBe(300);

        const s2 = t1.finalState;
        const jirachi2 = s2.currentPokemon1!;
        const skeledirge2 = s2.currentPokemon2!;
        const t2 = runTurn(s2,
            createMoveAction(jirachi2, jirachi2.moves[2], 1),
            createMoveAction(skeledirge2, skeledirge2.moves[0], 2), 7002);
        expect(t2.finalState.currentPokemon2?.hp).toBe(300);
        expect(allMessages([t2]).some(m => m.includes('STAB'))).toBe(false);

        const s3 = t2.finalState;
        const jirachi3 = s3.currentPokemon1!;
        const skeledirge3 = s3.currentPokemon2!;
        const t3 = runTurn(s3,
            createMoveAction(jirachi3, jirachi3.moves[2], 1),
            createMoveAction(skeledirge3, skeledirge3.moves[0], 2), 7003);

        const msgs3 = allMessages([t3]);
        expect(t3.finalState.currentPokemon2?.hp).toBeLessThan(300);
        expect(msgs3.some(m => m.includes('atingiu') || m.includes('O ataque previsto'))).toBe(true);
        expect(msgs3.some(m => m.includes('STAB'))).toBe(true);
        expect(msgs3.some(m => m.includes('Não é muito efetivo'))).toBe(true);
    });

    it('troca do alvo: o substituto apanha (efeito pertence à posição)', () => {
        const { jirachi, skeledirge, substitute, state } = baseFixture();

        const t1 = runTurn(state,
            createMoveAction(jirachi, jirachi.moves[0], 1),
            createMoveAction(skeledirge, skeledirge.moves[0], 2), 7101);
        expect(t1.finalState.currentPokemon2?.hp).toBe(300);

        const s2 = t1.finalState;
        const jirachi2 = s2.currentPokemon1!;
        const skel2 = s2.currentPokemon2!;
        const sub2 = s2.team2.find(p => p.instanceId === substitute.instanceId)!;
        const t2 = runTurn(s2,
            createMoveAction(jirachi2, jirachi2.moves[2], 1),
            createSwitchAction(skel2, sub2, 2), 7102);
        expect(t2.finalState.currentPokemon2?.name).toBe('Substituto');
        expect(t2.finalState.currentPokemon2?.hp).toBe(300);
        // Quem saiu não carrega o pendente para a reserva.
        expect(t2.finalState.team2.find(p => p.instanceId === skeledirge.instanceId)?.statusEffects['doom-desire']).toBeUndefined();

        const s3 = t2.finalState;
        const jirachi3 = s3.currentPokemon1!;
        const sub3 = s3.currentPokemon2!;
        const t3 = runTurn(s3,
            createMoveAction(jirachi3, jirachi3.moves[2], 1),
            createMoveAction(sub3, sub3.moves[0], 2), 7103);

        expect(t3.finalState.team2.find(p => p.instanceId === substitute.instanceId)?.hp).toBeLessThan(300);
        expect(t3.finalState.team2.find(p => p.instanceId === skeledirge.instanceId)?.hp).toBe(300);
        expect(allMessages([t3]).some(m => m.includes('atingiu Substituto'))).toBe(true);
    });

    it('usuário trocado antes da queda ainda acerta, com SpA natural (sem item)', () => {
        const { jirachi, skeledirge, state } = baseFixture(f => {
            f.jirachi.heldItem = 'choice-specs';
            f.jirachi.statStages.spAttack = 3;
        });
        // reconstrói estado com banco no time1
        const bench2 = createPokemon({ id: 556, name: 'Banco2', hp: 300, maxHP: 300, moves: [splash()] });
        const s0 = createBattleState([jirachi, bench2], [skeledirge]);
        // garante o item/estágios no Jirachi do novo estado
        const j0 = s0.currentPokemon1!;
        j0.heldItem = 'choice-specs';
        j0.statStages.spAttack = 3;

        const t1 = runTurn(s0,
            createMoveAction(j0, j0.moves[0], 1),
            createMoveAction(skeledirge, skeledirge.moves[0], 2), 7201);
        expect(t1.finalState.currentPokemon2?.hp).toBe(300);

        const s2 = t1.finalState;
        const j2 = s2.currentPokemon1!;
        const benchActive = s2.team1.find(p => p.instanceId === bench2.instanceId)!;
        const skel2 = s2.currentPokemon2!;
        const t2 = runTurn(s2,
            createSwitchAction(j2, benchActive, 1),
            createMoveAction(skel2, skel2.moves[0], 2), 7202);
        expect(t2.finalState.currentPokemon1?.name).toBe('Banco2');

        const s3 = t2.finalState;
        const b3 = s3.currentPokemon1!;
        const skel3 = s3.currentPokemon2!;
        const t3 = runTurn(s3,
            createMoveAction(b3, b3.moves[0], 1),
            createMoveAction(skel3, skel3.moves[0], 2), 7203);

        const dmgAfterSwitch = 300 - (t3.finalState.currentPokemon2?.hp ?? 300);
        expect(dmgAfterSwitch).toBeGreaterThan(0);

        // Controle: mesmo cenário sem item nem estágios deve dar o MESMO dano
        // (o cálculo da queda ignora Choice Specs/estágios do usuário ausente).
        const { jirachi: cj, skeledirge: cs } = baseFixture();
        const cBench = createPokemon({ id: 557, name: 'BancoC', hp: 300, maxHP: 300, moves: [splash()] });
        const cs0 = createBattleState([cj, cBench], [cs]);
        const cj0 = cs0.currentPokemon1!;
        const ct1 = runTurn(cs0,
            createMoveAction(cj0, cj0.moves[0], 1),
            createMoveAction(cs, cs.moves[0], 2), 7201);
        const cs2 = ct1.finalState;
        const cj2 = cs2.currentPokemon1!;
        const cBenchA = cs2.team1.find(p => p.instanceId === cBench.instanceId)!;
        const cskel2 = cs2.currentPokemon2!;
        const ct2 = runTurn(cs2,
            createSwitchAction(cj2, cBenchA, 1),
            createMoveAction(cskel2, cskel2.moves[0], 2), 7202);
        const cs3 = ct2.finalState;
        const cb3 = cs3.currentPokemon1!;
        const cskel3 = cs3.currentPokemon2!;
        const ct3 = runTurn(cs3,
            createMoveAction(cb3, cb3.moves[0], 1),
            createMoveAction(cskel3, cskel3.moves[0], 2), 7203);
        const dmgControl = 300 - (ct3.finalState.currentPokemon2?.hp ?? 300);
        expect(dmgAfterSwitch).toBe(dmgControl);
    });

    it('usuário desmaiado antes da queda ainda acerta', () => {
        const { jirachi, skeledirge, substitute, state } = baseFixture();

        const t1 = runTurn(state,
            createMoveAction(jirachi, jirachi.moves[3], 1), // tackle fraco/moderado
            createMoveAction(skeledirge, skeledirge.moves[1], 2), 7301);
        void substitute;
        // Ajusta: usa Desejo Fatal no turno 1 de uma batalha nova para o cenário de KO
        const f2 = baseFixture(g => {
            g.jirachi.hp = 40;
            g.jirachi.maxHP = 300;
            g.skeledirge.moves = [createMove({ name: 'crunch', displayName: 'Triturar', power: 500, type: 'dark', accuracy: 100, isStatus: false, damageClass: 'physical', uses: 5, maxUses: 5 }), ...g.skeledirge.moves];
        });
        const j = f2.jirachi;
        const s = f2.skeledirge;
        const st = f2.state;
        const a1 = runTurn(st,
            createMoveAction(j, j.moves[0], 1),
            createMoveAction(s, s.moves[0], 2), 7302);
        // Jirachi pode ter desmaiado no turno 1 (ou desmaia no 2); se desmaiou,
        // o coordenador emite faint-switch e precisamos do substituto.
        let cur = a1.finalState;
        let guard = 0;
        while (cur.currentPokemon1?.isFainted && guard < 3) {
            const sub = cur.team1.find(p => !p.isFainted);
            if (!sub) break;
            // força troca pós-desmaio via switch no turno seguinte
            const sk = cur.currentPokemon2!;
            const next = runTurn(cur,
                createSwitchAction(cur.currentPokemon1!, sub, 1),
                createMoveAction(sk, sk.moves[1], 2), 7303 + guard);
            cur = next.finalState;
            guard++;
        }
        // Avança até a queda (no máximo 2 turnos após o uso)
        for (let i = 0; i < 2; i++) {
            const p1cur = cur.currentPokemon1!;
            const p2cur = cur.currentPokemon2!;
            if (!p1cur || !p2cur) break;
            const res = runTurn(cur,
                createMoveAction(p1cur, p1cur.moves[p1cur.moves.length - 1], 1),
                createMoveAction(p2cur, p2cur.moves[p2cur.moves.length - 1], 2), 7310 + i);
            cur = res.finalState;
            if ((cur.currentPokemon2?.hp ?? 300) < 300) break;
            // se o ativo do P1 desmaiou, troca para o próximo vivo
            if (cur.currentPokemon1?.isFainted) {
                const sub = cur.team1.find(p => !p.isFainted);
                if (sub) {
                    const sk = cur.currentPokemon2!;
                    const sw = runTurn(cur,
                        createSwitchAction(cur.currentPokemon1!, sub, 1),
                        createMoveAction(sk, sk.moves[sk.moves.length - 1], 2), 7320 + i);
                    cur = sw.finalState;
                }
            }
        }
        expect(cur.currentPokemon2?.hp).toBeLessThan(300);
    });

    it('segundo uso com Desejo Fatal pendente falha (e com Visão do Futuro pendente também)', () => {
        const { jirachi, skeledirge, state } = baseFixture();

        const t1 = runTurn(state,
            createMoveAction(jirachi, jirachi.moves[0], 1),
            createMoveAction(skeledirge, skeledirge.moves[0], 2), 7401);

        const s2 = t1.finalState;
        const j2 = s2.currentPokemon1!;
        const sk2 = s2.currentPokemon2!;
        const t2 = runTurn(s2,
            createMoveAction(j2, j2.moves[0], 1), // Desejo Fatal de novo
            createMoveAction(sk2, sk2.moves[0], 2), 7402);
        const msgs2 = allMessages([t2]);
        expect(msgs2.some(m => m.includes('falhou'))).toBe(true);
        expect(t2.finalState.currentPokemon2?.hp).toBe(300);

        // Visão do Futuro pendente bloqueia Desejo Fatal
        const f2 = baseFixture();
        const j = f2.jirachi;
        const s = f2.skeledirge;
        const st = f2.state;
        const b1 = runTurn(st,
            createMoveAction(j, j.moves[1], 1), // Visão do Futuro
            createMoveAction(s, s.moves[0], 2), 7403);
        expect(b1.finalState.currentPokemon2?.hp).toBe(300);
        const bs2 = b1.finalState;
        const bj2 = bs2.currentPokemon1!;
        const bsk2 = bs2.currentPokemon2!;
        const b2 = runTurn(bs2,
            createMoveAction(bj2, bj2.moves[0], 1), // Desejo Fatal
            createMoveAction(bsk2, bsk2.moves[0], 2), 7404);
        expect(allMessages([b2]).some(m => m.includes('falhou'))).toBe(true);
    });

    it('Visão do Futuro também não causa dano imediato e cai no fim do segundo turno depois', () => {
        const { jirachi, skeledirge, state } = baseFixture();

        const t1 = runTurn(state,
            createMoveAction(jirachi, jirachi.moves[1], 1),
            createMoveAction(skeledirge, skeledirge.moves[0], 2), 7501);
        expect(t1.finalState.currentPokemon2?.hp).toBe(300);
        expect(allMessages([t1]).some(m => m.includes('STAB'))).toBe(false);

        const s2 = t1.finalState;
        const j2 = s2.currentPokemon1!;
        const sk2 = s2.currentPokemon2!;
        const t2 = runTurn(s2,
            createMoveAction(j2, j2.moves[2], 1),
            createMoveAction(sk2, sk2.moves[0], 2), 7502);
        expect(t2.finalState.currentPokemon2?.hp).toBe(300);

        const s3 = t2.finalState;
        const j3 = s3.currentPokemon1!;
        const sk3 = s3.currentPokemon2!;
        const t3 = runTurn(s3,
            createMoveAction(j3, j3.moves[2], 1),
            createMoveAction(sk3, sk3.moves[0], 2), 7503);
        expect(t3.finalState.currentPokemon2?.hp).toBeLessThan(300);
    });

    it('Protect no turno da queda não bloqueia o ataque previsto', () => {
        const { jirachi, skeledirge, state } = baseFixture();

        const t1 = runTurn(state,
            createMoveAction(jirachi, jirachi.moves[0], 1),
            createMoveAction(skeledirge, skeledirge.moves[0], 2), 7601);
        const s2 = t1.finalState;
        const j2 = s2.currentPokemon1!;
        const sk2 = s2.currentPokemon2!;
        const t2 = runTurn(s2,
            createMoveAction(j2, j2.moves[2], 1),
            createMoveAction(sk2, sk2.moves[0], 2), 7602);

        const s3 = t2.finalState;
        const j3 = s3.currentPokemon1!;
        const sk3 = s3.currentPokemon2!;
        const protectMove = sk3.moves.find(m => m.name === 'protect')!;
        const t3 = runTurn(s3,
            createMoveAction(j3, j3.moves[2], 1),
            createMoveAction(sk3, protectMove, 2), 7603);
        expect(t3.finalState.currentPokemon2?.hp).toBeLessThan(300);
    });

    it('estado pendente sobrevive a salvar/carregar (JSON) e ao replay sem quebrar o formato', () => {
        const { jirachi, skeledirge, state } = baseFixture();
        const seed = 7701;

        const t1 = runTurn(state,
            createMoveAction(jirachi, jirachi.moves[0], 1),
            createMoveAction(skeledirge, skeledirge.moves[0], 2), seed);
        const saved = JSON.parse(JSON.stringify(t1.finalState)) as BattleState;
        // O pendente precisa estar em algum lugar do estado serializado
        const serialized = JSON.stringify(saved);
        expect(serialized).toContain('doom-desire');

        // replay: grava checkpoints ao vivo e reproduz os mesmos turnos
        const config = CONFIG;
        let replay = createBattleReplay(state, config, seed);
        replay = appendReplayCheckpoint(replay, 1, t1.finalState);

        const s2 = t1.finalState;
        const j2 = s2.currentPokemon1!;
        const sk2 = s2.currentPokemon2!;
        const t2 = runTurn(s2,
            createMoveAction(j2, j2.moves[2], 1),
            createMoveAction(sk2, sk2.moves[0], 2), seed + 1);
        replay = appendReplayCheckpoint(replay, 2, t2.finalState);

        const s3 = t2.finalState;
        const j3 = s3.currentPokemon1!;
        const sk3 = s3.currentPokemon2!;
        const t3 = runTurn(s3,
            createMoveAction(j3, j3.moves[2], 1),
            createMoveAction(sk3, sk3.moves[0], 2), seed + 2);
        replay = appendReplayCheckpoint(replay, 3, t3.finalState);

        expect(replay.formatVersion).toBe(1);
        expect(REPLAY_ENGINE_REVISION).toBe('4.6.18');
        expect(() => assertReplayCheckpoint(replay, 1, t1.finalState)).not.toThrow();
        expect(() => assertReplayCheckpoint(replay, 2, t2.finalState)).not.toThrow();
        expect(() => assertReplayCheckpoint(replay, 3, t3.finalState)).not.toThrow();
        expect(hashBattleReplayState(t3.finalState)).toBe(
            replay.checkpoints!.find(c => c.turn === 3)!.stateHash,
        );

        // Reprodução determinística a partir do estado inicial com as mesmas ações
        const f2 = baseFixture();
        const r1 = runTurn(f2.state,
            createMoveAction(f2.jirachi, f2.jirachi.moves[0], 1),
            createMoveAction(f2.skeledirge, f2.skeledirge.moves[0], 2), seed + 100);
        expect(r1.finalState.currentPokemon2?.hp).toBe(300);
    });
});
