import { afterEach, describe, expect, it, vi } from 'vitest';
import { TurnAnimator } from '../../services/animation/turnAnimator';
import { createRechargeActionData } from '../../services/engine/temporaryActions';
import type { TurnStepResult } from '../../services/engine/coordinator';
import type { BattleAnimationState, Move } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';

/** RED: o turno de descanso/recarga não pode disparar animação de ataque no Pokémon que descansou. */
describe('TurnAnimator — turno de recarga sem animação de ataque', () => {
    afterEach(() => {
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    const buildStep = (selectedMove: Move, extra: Partial<TurnStepResult> = {}): TurnStepResult => {
        const p1 = createPokemon({
            id: 1,
            name: 'Durant',
            hp: 155,
            maxHP: 230,
            speedStat: 100,
            mustRecharge: true,
            selectedMove,
        });
        const p2 = createPokemon({ id: 2, name: 'Luxio', hp: 227, maxHP: 227, speedStat: 90 });
        return {
            state: createBattleState([p1], [p2]),
            logs: [],
            phase: 'before-action',
            activeActorId: p1.id,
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

    it('não anima ataque nem dano quando o Pokémon está recarregando', async () => {
        const recharge = createRechargeActionData() as Move;
        const before = await run(buildStep(recharge, { phase: 'before-action' }));
        expect(before.filter(state => state.type === 'attack')).toEqual([]);
        expect(before).toEqual([]);

        const after = await run(buildStep(recharge, { phase: 'after-action' }));
        expect(after.filter(state => state.type === 'damage')).toEqual([]);
        expect(after).toEqual([]);
    });

    it('mantém a animação de ataque para golpes normais', async () => {
        const calls = await run(buildStep(createMove({ name: 'hyper-beam', damageClass: 'special', type: 'normal' })));
        expect(calls).toContainEqual(expect.objectContaining({ id: 1, type: 'attack', moveName: 'hyper-beam' }));
    });
});
