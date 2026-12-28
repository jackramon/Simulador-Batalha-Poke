import { afterEach, describe, expect, it, vi } from 'vitest';
import { TurnAnimator } from '../../services/animation/turnAnimator';
import type { TurnStepResult } from '../../services/engine/coordinator';
import type { BattleAnimationState, LogEntry, Move } from '../../types';
import { logStatusBlock } from '../../utils/battleLogEvents';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from '../integration/coordinator.helpers';

/**
 * RED: Pokémon sob recuo (flinch) não ataca — a animação de ataque não pode
 * acontecer; apenas a animação de recuo deve tocar.
 */
describe('TurnAnimator — recuo (flinch) sem animação de ataque', () => {
    afterEach(() => {
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    const tackle = () => createMove({ name: 'tackle', damageClass: 'physical', type: 'normal' });

    const buildStep = (
        actorSide: 1 | 2,
        selectedMove: Move,
        extra: Partial<TurnStepResult> = {},
        flinchedSide?: 1 | 2,
    ): TurnStepResult => {
        const p1 = createPokemon({
            id: 1,
            name: 'Durant',
            hp: 155,
            maxHP: 230,
            speedStat: 100,
            isFlinched: flinchedSide === 1,
            selectedMove: actorSide === 1 ? selectedMove : undefined,
        });
        const p2 = createPokemon({
            id: 2,
            name: 'Luxio',
            hp: 227,
            maxHP: 227,
            speedStat: 90,
            isFlinched: flinchedSide === 2,
            selectedMove: actorSide === 2 ? selectedMove : undefined,
        });
        return {
            state: createBattleState([p1], [p2]),
            logs: [],
            phase: 'before-action',
            activeActorId: actorSide === 1 ? p1.id : p2.id,
            actionType: 'move',
            ...extra,
        };
    };

    const run = async (step: TurnStepResult): Promise<BattleAnimationState[]> => {
        vi.useFakeTimers();
        const calls: BattleAnimationState[] = [];
        const promise = TurnAnimator.processStep(step, {
            setAnimationState: state => { if (state) calls.push(state); },
        }, 1);
        await vi.runAllTimersAsync();
        await promise;
        return calls;
    };

    it('não anima ataque no before-action do P1 sob recuo (passo vazio do coordenador)', async () => {
        const calls = await run(buildStep(1, tackle(), {}, 1));
        expect(calls.filter(state => state.type === 'attack')).toEqual([]);
        expect(calls).toEqual([]);
    });

    it('não anima ataque no before-action do P2 sob recuo', async () => {
        const calls = await run(buildStep(2, tackle(), {}, 2));
        expect(calls.filter(state => state.type === 'attack')).toEqual([]);
        expect(calls).toEqual([]);
    });

    it('toca apenas a animação de recuo no after-action com o bloqueio estruturado', async () => {
        const step = buildStep(1, tackle(), { phase: 'after-action' }, 1);
        const logs: LogEntry[] = [];
        const victim = step.state.currentPokemon1!;
        logStatusBlock(logs, victim, 'flinch', `${victim.name} recuou e não atacou!`, 'text-yellow-600');
        step.logs = logs;

        const calls = await run(step);
        expect(calls).toEqual([{ id: victim.id, type: 'flinch' }]);
    });

    it('sem ataque mesmo quando o bloqueio de recuo já vem no passo before-action', async () => {
        const step = buildStep(1, tackle(), {}, 1);
        const logs: LogEntry[] = [];
        const victim = step.state.currentPokemon1!;
        logStatusBlock(logs, victim, 'flinch', `${victim.name} recuou e não atacou!`, 'text-yellow-600');
        step.logs = logs;

        const calls = await run(step);
        expect(calls.filter(state => state.type === 'attack')).toEqual([]);
        expect(calls).toEqual([{ id: victim.id, type: 'flinch' }]);
    });

    it('mantém a animação de ataque para quem não está sob recuo', async () => {
        const calls = await run(buildStep(1, tackle()));
        expect(calls).toContainEqual(expect.objectContaining({ id: 1, type: 'attack', moveName: 'tackle' }));
    });

    it('pelo turno real do coordenador: quem recua não anima ataque, só recuo', async () => {
        vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Rede proibida neste teste'); }));
        try {
            const p1 = createPokemon({
                id: 11,
                name: 'Rápido Recuado',
                hp: 400,
                maxHP: 400,
                speedStat: 140,
                isFlinched: true,
                moves: [createMove({ name: 'tackle', damageClass: 'physical', type: 'normal', power: 40, uses: 10, maxUses: 10 })],
            });
            const p2 = createPokemon({
                id: 22,
                name: 'Lento Calmo',
                hp: 400,
                maxHP: 400,
                speedStat: 90,
                moves: [createMove({ name: 'scratch', damageClass: 'physical', type: 'normal', power: 40, uses: 10, maxUses: 10 })],
            });
            const initialState = createBattleState([p1], [p2]);
            const result = runCoordinatorTurn({
                seed: 4242,
                initialState,
                p1Action: createMoveAction(p1, p1.moves[0], 1),
                p2Action: createMoveAction(p2, p2.moves[0], 2),
                config: createBattleConfig(),
            });
            expect(result.completed).toBe(true);
            // O motor bloqueou o golpe do P1 sob recuo e consumiu o flag.
            expect(result.steps.some(step => step.logs.some(log => log.event?.kind === 'status-block' && log.event.status === 'flinch' && log.event.targetId === 11))).toBe(true);
            expect(result.finalState.currentPokemon1?.isFlinched).toBe(false);

            const animated: BattleAnimationState[] = [];
            for (const step of result.steps) {
                animated.push(...await run(step));
            }
            // Sem ataque do Pokémon que recuou; com o recuo dele e o ataque do oponente.
            expect(animated.filter(state => state.type === 'attack' && state.id === 11)).toEqual([]);
            expect(animated).toContainEqual({ id: 11, type: 'flinch' });
            expect(animated).toContainEqual(expect.objectContaining({ id: 22, type: 'attack', moveName: 'scratch' }));
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('recuo registrado em outro Pokémon não suprime o ataque do ator', async () => {
        const step = buildStep(1, tackle());
        const logs: LogEntry[] = [];
        const other = step.state.currentPokemon2!;
        logStatusBlock(logs, other, 'flinch', `${other.name} recuou e não atacou!`, 'text-yellow-600');
        step.logs = logs;

        const calls = await run(step);
        expect(calls.filter(state => state.type === 'attack')).toEqual([
            expect.objectContaining({ id: 1, type: 'attack', moveName: 'tackle' }),
        ]);
    });
});
