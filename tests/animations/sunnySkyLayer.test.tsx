/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BattleScene } from '../../components/BattleScene';
import { getSunPosition } from '../../components/animations/battleSceneStyles';
import { createMove, createPokemon, createSideHazards } from '../factories';
import type { BattleAnimationState } from '../../types';

/**
 * RED — Sol Forte animado na cena de batalha.
 * O sol começa no canto superior direito no turno em que o clima é invocado
 * (weatherTurns = 5) e atravessa o céu até o canto superior esquerdo no
 * último turno (weatherTurns = 1); os raios finos giram ao redor do próprio
 * disco e o céu azul-claro clareia perto do sol. Só apresentação: nenhum
 * timer, nenhum sorteio e nenhum toque no motor/replay.
 */

const CSS = readFileSync(join(process.cwd(), 'components/animations/battleScene.css'), 'utf-8');
const WEATHER_SOURCE = readFileSync(join(process.cwd(), 'components/animations/WeatherLayer.tsx'), 'utf-8');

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

const p1Base = () => createPokemon({
    id: 1,
    name: 'Pikachu',
    pixelSpriteUrl: '/sprites/p1.png',
    backSpriteUrl: '/back/p1.png',
    selectedMove: createMove({ name: 'tackle', damageClass: 'physical', type: 'normal' }),
});

const p2Base = () => createPokemon({
    id: 2,
    name: 'Charizard',
    pixelSpriteUrl: '/sprites/p2.png',
    backSpriteUrl: '/back/p2.png',
});

const baseProps = () => ({
    p1: p1Base(),
    p2: p2Base(),
    weather: 'sun',
    weatherTurns: 5,
    terrain: 'none',
    animationState: null as BattleAnimationState | null,
    isMaximized: true,
    onToggleMaximize: vi.fn(),
    team1: [p1Base()],
    team2: [p2Base()],
    p1Hazards: createSideHazards(),
    p2Hazards: createSideHazards(),
    critical: false,
});

describe('Sol Forte animado na cena de batalha', () => {
    let container: HTMLDivElement;
    let root: Root | undefined;

    const renderScene = (props: Partial<React.ComponentProps<typeof BattleScene>> = {}) => {
        act(() => {
            if (!root) root = createRoot(container);
            root.render(<BattleScene {...baseProps()} {...props} />);
        });
    };

    const unmount = () => {
        if (root) {
            act(() => root!.unmount());
            root = undefined;
        }
    };

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        setReducedMotion(false);
        document.body.innerHTML = '';
        container = document.createElement('div');
        document.body.appendChild(container);
    });

    afterEach(() => {
        unmount();
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('move o sol do canto direito ao esquerdo conforme os turnos restantes caem de 5 a 1', () => {
        const xs: number[] = [];
        for (const weatherTurns of [5, 4, 3, 2, 1]) {
            renderScene({ weatherTurns });
            const carrier = container.querySelector<HTMLElement>('.weather-sun-carrier');
            expect(carrier, `weatherTurns=${weatherTurns}`).toBeTruthy();
            expect(carrier!.getAttribute('data-sun-remaining')).toBe(String(weatherTurns));
            expect(carrier!.getAttribute('data-sun-stage')).toBe(String(6 - weatherTurns));
            const layer = container.querySelector<HTMLElement>('.weather-sun');
            expect(layer?.style.getPropertyValue('--sun-x')).toBe(`${parseFloat(carrier!.style.left || carrier!.style.getPropertyValue('--sun-x'))}%`);
            xs.push(parseFloat(layer!.style.getPropertyValue('--sun-x')));
            // disco, brilho e raios viajam juntos dentro do mesmo portador
            expect(carrier!.querySelector('.weather-sun-disc')).toBeTruthy();
            expect(carrier!.querySelector('.weather-sun-rays')).toBeTruthy();
            expect(carrier!.querySelector('.weather-sun-glow')).toBeTruthy();
        }
        expect(xs).toHaveLength(5);
        expect(new Set(xs).size).toBe(5);
        for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeLessThan(xs[i - 1]);
        expect(xs[0]).toBeGreaterThanOrEqual(80);
        expect(xs[4]).toBeLessThanOrEqual(30);
        const scenery = container.querySelector('[data-scene-layer="scenery"]');
        expect(scenery?.querySelector('.weather-sun-carrier')).toBeTruthy();
    });

    it('deriva a posição só dos turnos restantes, com fallback no último turno e teto no primeiro', () => {
        expect(getSunPosition(5)).toMatchObject({ remaining: 5, stage: 1 });
        expect(getSunPosition(1)).toMatchObject({ remaining: 1, stage: 5 });
        expect(getSunPosition(1).centerX).toBeLessThan(getSunPosition(5).centerX);
        // Rocha de Calor (8 turnos): fica no canto direito até restarem 5.
        expect(getSunPosition(8)).toMatchObject({ remaining: 5, stage: 1 });
        expect(getSunPosition(8).centerX).toBe(getSunPosition(5).centerX);
        // Sem informação (consumidores antigos): última posição da travessia.
        expect(getSunPosition(undefined)).toMatchObject({ remaining: 1, stage: 5 });
        expect(getSunPosition(0)).toMatchObject({ remaining: 1, stage: 5 });
        expect(getSunPosition(Number.NaN).remaining).toBe(1);
    });

    it('clareia o céu azul perto do sol e escurece ao longe, sem o laranja antigo', () => {
        renderScene();
        expect(container.querySelector('.weather-sun-sky')).toBeTruthy();
        expect(CSS).toMatch(/\.weather-sun-sky\s*\{[^}]*radial-gradient\([^}]*var\(--sun-x/);
        expect(CSS).toMatch(/\.weather-sun-sky\s*\{[^}]*var\(--sun-y/);
        expect(CSS).toMatch(/\.scene-stage\[data-weather="sun"\] \.scene-sky\s*\{[^}]*#7dd3fc/);
        expect(CSS).not.toMatch(/\.scene-stage\[data-weather="sun"\] \.scene-sky\s*\{[^}]*#f97316/);
        expect(CSS).not.toMatch(/repeating-conic-gradient\(from 0deg at 11% 12%/);
    });

    it('desenha raios finos ao redor do próprio disco, girando junto com ele', () => {
        renderScene();
        const rays = container.querySelector('.weather-sun-carrier .weather-sun-rays');
        expect(rays).toBeTruthy();
        expect(rays?.className).toContain('animate-sun-rays');
        expect(CSS).toMatch(/@keyframes\s+sun-rays-spin/);
        expect(CSS).toMatch(/\.weather-sun-rays\s*\{[^}]*repeating-conic-gradient\(from 0deg at 50% 50%,[^}]*0\s*2deg/);
        expect(CSS).toMatch(/\.weather-sun-rays\s*\{[^}]*mask-image:\s*radial-gradient/);
        expect(CSS).toMatch(/\.weather-sun-disc\s*\{[^}]*z-index:\s*2/);
        expect(CSS).toMatch(/\.animate-sun-rays\s*\{[^}]*animation:/);
    });

    it('mantém os outros climas sem sol e não cria timers nem sorteio novo', () => {
        for (const weather of ['rain', 'snow', 'hail', 'sand', 'none']) {
            renderScene({ weather, weatherTurns: 3 });
            expect(container.querySelector('.weather-sun-carrier'), `clima ${weather}`).toBeNull();
            expect(container.querySelector('.weather-sun-sky'), `clima ${weather}`).toBeNull();
        }
        expect(vi.getTimerCount()).toBe(0);
        expect(WEATHER_SOURCE).not.toContain('Math.random');
        expect(WEATHER_SOURCE).not.toMatch(/setTimeout|setInterval/);
    });

    it('movimento reduzido mantém a posição do turno sem girar raios nem transicionar', () => {
        setReducedMotion(true);
        renderScene({ weatherTurns: 3 });
        expect(vi.getTimerCount()).toBe(0);
        const layer = container.querySelector('.weather-sun');
        expect(layer?.className).toContain('weather--static');
        expect(container.querySelector('.weather-sun-rays')?.className).not.toContain('animate-sun-rays');
        expect(container.querySelector<HTMLElement>('.weather-sun-carrier')).toBeTruthy();
        expect(CSS).toMatch(/\.scene-stage\[data-motion="reduced"\] \.weather-sun-carrier\s*\{[^}]*transition:\s*none/);
        expect(CSS).toMatch(/@media \(prefers-reduced-motion:\s*reduce\)/);
    });
});
