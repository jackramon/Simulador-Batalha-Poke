/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleScene } from '../../components/BattleScene';
import { getMoveAnimation } from '../../components/animations/moveAnimations';
import { getSolarBeamAnimation } from '../../components/animations/moves/solarBeam';
import { SWITCH_ENTER_MS, SWITCH_THROW_MS } from '../../components/animations/animationTimeline';
import type { BattleAnimationState } from '../../types';
import { createMove, createPokemon, createSideHazards } from '../factories';

/**
 * RED — UX-15: movimentos de dois turnos (carga × liberação).
 * O turno de armação nunca mostra dano/efeito de impacto: apenas o
 * deslocamento do golpe (subir, cavar, mergulhar, saltar) ou o brilho de carga.
 * O estado contínuo (sprite oculto) fica aplicado enquanto `chargingMove` estiver armado.
 */

const twoTurn = (name: string, extra: Record<string, unknown> = {}) => createPokemon({
    id: 1,
    name: 'Pidgeot',
    hp: 100,
    maxHP: 100,
    pixelSpriteUrl: '/sprites/p2.png',
    backSpriteUrl: '/back/p1.png',
    selectedMove: createMove({ name, damageClass: 'physical', type: 'flying' }),
    ...extra,
});

describe('getMoveAnimation — fase de dois turnos', () => {
    it('arma sem dano no turno de carga e libera o movimento no turno seguinte', () => {
        const cases: Array<{ move: string; charge: string; release: string; hiddenKey: 'opacity' | 'filter' }> = [
            { move: 'fly', charge: 'animate-fly-up', release: 'animate-fly-crash-right', hiddenKey: 'opacity' },
            { move: 'dig', charge: 'animate-dig-down', release: 'animate-dig-up', hiddenKey: 'opacity' },
            { move: 'dive', charge: 'animate-dive-down', release: 'animate-dive-up', hiddenKey: 'filter' },
            { move: 'bounce', charge: 'animate-bounce-up', release: 'animate-bounce-crash-right', hiddenKey: 'opacity' },
        ];
        for (const c of cases) {
            const armed = twoTurn(c.move);
            expect(getMoveAnimation(armed, 'attack', true, 'charge').className, c.move).toBe(c.charge);
            expect(getMoveAnimation(armed, 'attack', true, 'release').className, c.move).toBe(c.release);

            // Entre os turnos: estado contínuo do golpe (sprite fora de cena).
            const armedAfterStep = twoTurn(c.move, { chargingMove: c.move });
            const persistent = getMoveAnimation(armedAfterStep, null, true, 'charge');
            expect(persistent.className, c.move).toBeUndefined();
            expect(persistent.style?.[c.hiddenKey], c.move).toBeDefined();

            // Turno de liberação concluído: volta ao estado normal.
            const released = twoTurn(c.move);
            expect(getMoveAnimation(released, null, true, null).style, c.move).toBeUndefined();
        }
    });

    it('lê a fase do estado armado quando não há chargePhase (compatibilidade)', () => {
        expect(getMoveAnimation(twoTurn('fly'), 'attack', true)).toEqual({ className: 'animate-fly-up' });
        expect(getMoveAnimation(twoTurn('fly', { chargingMove: 'fly' }), 'attack', true))
            .toEqual({ className: 'animate-fly-crash-right' });
    });

    it('Phantom Force some no turno de carga e permanece translúcido enquanto armado', () => {
        const phantom = twoTurn('phantom-force');
        expect(getMoveAnimation(phantom, 'attack', true, 'charge').className).toBe('animate-phantom-fade');
        const armed = getMoveAnimation(twoTurn('phantom-force', { chargingMove: 'phantom-force' }), null, true, 'charge');
        expect(armed.style?.opacity ?? 0).toBeLessThan(1);
        expect(armed.style?.transition).toBeDefined();
    });

    it('Solar Beam brilha na carga e só dispara na liberação', () => {
        const solar = twoTurn('solar-beam');
        expect(getMoveAnimation(solar, 'attack', true, 'charge').className).toBe('animate-solar-charge');
        expect(getMoveAnimation(solar, 'attack', true, 'release').className).toBe('animate-solar-shoot-right');
        // Mesmo com o movimento já armado, o raio nunca sai durante a armação.
        expect(getSolarBeamAnimation(true, true, true).className).toBe('animate-solar-charge');
    });
});

describe('BattleScene — armação de dois turnos não mostra impacto', () => {
    let container: HTMLDivElement;
    let root: Root | undefined;

    const setReducedMotion = (matches: boolean) => {
        vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
            matches: query.includes('prefers-reduced-motion') ? matches : false,
            media: query,
            onchange: null,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            addListener: vi.fn(),
            removeListener: vi.fn(),
            dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList);
    };

    const p1 = (extra: Record<string, unknown> = {}) => createPokemon({
        id: 1,
        name: 'Pikachu',
        hp: 100,
        maxHP: 100,
        speedStat: 90,
        pixelSpriteUrl: '/sprites/p1.png',
        backSpriteUrl: '/back/p1.png',
        selectedMove: createMove({ name: 'solar-beam', damageClass: 'special', type: 'grass' }),
        ...extra,
    });

    const p2 = (extra: Record<string, unknown> = {}) => createPokemon({
        id: 2,
        name: 'Charizard',
        hp: 150,
        maxHP: 200,
        speedStat: 100,
        pixelSpriteUrl: '/sprites/p2.png',
        backSpriteUrl: '/back/p2.png',
        ...extra,
    });

    const advance = async (ms: number) => {
        await act(async () => {
            await vi.advanceTimersByTimeAsync(ms);
        });
    };

    const renderScene = (
        animationState: BattleAnimationState | null,
        extras: { p1?: Record<string, unknown>; p2?: Record<string, unknown> } = {},
    ) => {
        const mon1 = p1(extras.p1);
        const mon2 = p2(extras.p2);
        act(() => {
            root = createRoot(container);
            root.render(
                <BattleScene
                    p1={mon1}
                    p2={mon2}
                    weather="none"
                    terrain="none"
                    animationState={animationState}
                    isMaximized={false}
                    onToggleMaximize={vi.fn()}
                    team1={[mon1]}
                    team2={[mon2]}
                    p1Hazards={createSideHazards()}
                    p2Hazards={createSideHazards()}
                    critical={false}
                />,
            );
        });
    };

    beforeEach(async () => {
        vi.useFakeTimers();
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        setReducedMotion(false);
        document.body.innerHTML = '';
        container = document.createElement('div');
        document.body.appendChild(container);
    });

    afterEach(async () => {
        if (root) await act(async () => root!.unmount());
        root = undefined;
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    const settle = async () => {
        await advance(SWITCH_THROW_MS + 10);
        await advance(SWITCH_ENTER_MS + 10);
        await advance(20);
    };

    it('carga de golpe especial não renderiza projétil/feixe nem faísca de contato', async () => {
        renderScene({ id: 1, type: 'attack', moveName: 'solar-beam', moveClass: 'special', moveType: 'grass', chargePhase: 'charge' });
        await settle();

        expect(container.querySelector('[data-attack-effect]')).toBeNull();
        expect(container.querySelector('[data-attack-contact]')).toBeNull();
        expect(container.querySelector('[data-sprite="p1"]')?.className).toContain('animate-solar-charge');
    });

    it('liberação renderiza o efeito de ataque normalmente', async () => {
        renderScene({ id: 1, type: 'attack', moveName: 'solar-beam', moveClass: 'special', moveType: 'grass', chargePhase: 'release' });
        await settle();

        expect(container.querySelector('[data-attack-effect]')).not.toBeNull();
    });

    it('carga física de dois turnos sem animação específica não usa ataque genérico', async () => {
        // skull-bash é de dois turnos, mas não tem módulo de animação próprio.
        const skull = p1({
            selectedMove: createMove({ name: 'skull-bash', damageClass: 'physical', type: 'normal' }),
        });
        const mon2 = p2();
        act(() => {
            root = createRoot(container);
            root.render(
                <BattleScene
                    p1={skull}
                    p2={mon2}
                    weather="none"
                    terrain="none"
                    animationState={{ id: 1, type: 'attack', moveName: 'skull-bash', moveClass: 'physical', moveType: 'normal', chargePhase: 'charge' }}
                    isMaximized={false}
                    onToggleMaximize={vi.fn()}
                    team1={[skull]}
                    team2={[mon2]}
                    p1Hazards={createSideHazards()}
                    p2Hazards={createSideHazards()}
                    critical={false}
                />,
            );
        });
        await settle();

        const sprite = container.querySelector('[data-sprite="p1"]');
        expect(sprite?.className).not.toContain('animate-physical-attack');
        expect(container.querySelector('[data-attack-contact]')).toBeNull();
        expect(container.querySelector('[data-attack-effect]')).toBeNull();
    });

    it('Fly armado permanece oculto entre os turnos (estado contínuo do golpe)', async () => {
        renderScene(null, {
            p1: {
                chargingMove: 'fly',
                selectedMove: createMove({ name: 'fly', damageClass: 'physical', type: 'flying' }),
            },
        });
        await settle();

        const sprite = container.querySelector('[data-sprite="p1"]') as HTMLElement | null;
        expect(sprite).not.toBeNull();
        expect(sprite!.style.opacity).toBe('0');
        expect(sprite!.style.transform).toContain('translateY(-150%)');
        expect(sprite!.className).toContain('scene-sprite--airborne');
    });

    it('golpe armado que mantém o sprite em cena preserva a sombra (ex.: Solar Beam)', async () => {
        renderScene(null, {
            p1: {
                chargingMove: 'solar-beam',
                selectedMove: createMove({ name: 'solar-beam', damageClass: 'special', type: 'grass' }),
            },
        });
        await settle();

        const sprite = container.querySelector('[data-sprite="p1"]');
        expect(sprite?.className).toContain('animate-solar-charge');
        expect(sprite?.className).not.toContain('scene-sprite--airborne');
        expect(sprite?.className).toContain('scene-sprite--grounded');
    });
});
