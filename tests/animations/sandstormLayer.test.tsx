/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BattleScene } from '../../components/BattleScene';
import { getSandWhirlPosition } from '../../components/animations/battleSceneStyles';
import { createMove, createPokemon, createSideHazards } from '../factories';
import type { BattleAnimationState } from '../../types';

/**
 * RED — Tempestade de Areia animada na cena de batalha.
 * Um redemoinho de areia ao longe gira no próprio eixo e atravessa a tela da
 * esquerda para a direita conforme os turnos restantes do clima caem (5 a 1),
 * no mesmo sentido dos grãos de areia que cruzam a cena à frente dos Pokémon
 * (atrás da HUD/controles). O céu fica em tom ocre empoeirado, sem o laranja
 * saturado antigo. Só apresentação: CSS puro, nenhum timer, nenhum sorteio
 * em tempo real e nenhum toque no motor/replay.
 */

const CSS = readFileSync(join(process.cwd(), 'components/animations/battleScene.css'), 'utf-8');
const WEATHER_SOURCE = readFileSync(join(process.cwd(), 'components/animations/WeatherLayer.tsx'), 'utf-8');
const FOREGROUND_SOURCE = readFileSync(join(process.cwd(), 'components/animations/WeatherForeground.tsx'), 'utf-8');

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
    weather: 'sand',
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

describe('Tempestade de Areia animada na cena de batalha', () => {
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

    it('move o redemoinho da esquerda para a direita conforme os turnos restantes caem de 5 a 1', () => {
        const xs: number[] = [];
        const tops: number[] = [];
        for (const weatherTurns of [5, 4, 3, 2, 1]) {
            renderScene({ weatherTurns });
            const carrier = container.querySelector<HTMLElement>('.weather-sand-whirl-carrier');
            expect(carrier, `weatherTurns=${weatherTurns}`).toBeTruthy();
            expect(carrier!.getAttribute('data-sand-whirl-remaining')).toBe(String(weatherTurns));
            expect(carrier!.getAttribute('data-sand-whirl-stage')).toBe(String(6 - weatherTurns));
            xs.push(parseFloat(carrier!.style.left));
            tops.push(parseFloat(carrier!.style.top));
            // funil e poeira da base viajam juntos dentro do mesmo portador
            expect(carrier!.querySelector('.weather-sand-whirl-funnel')).toBeTruthy();
            expect(carrier!.querySelector('.weather-sand-whirl-base')).toBeTruthy();
        }
        expect(xs).toHaveLength(5);
        expect(new Set(xs).size).toBe(5);
        for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1]);
        expect(xs[0]).toBeLessThanOrEqual(25);
        expect(xs[4]).toBeGreaterThanOrEqual(75);
        // Base do funil mais baixa: sobe levemente conforme avança, mas sempre
        // na metade inferior do céu (nunca encosta no topo do palco).
        expect(tops).toHaveLength(5);
        for (let i = 1; i < tops.length; i++) expect(tops[i]).toBeLessThan(tops[i - 1]);
        expect(tops[0]).toBeGreaterThanOrEqual(52);
        expect(tops[4]).toBeGreaterThanOrEqual(44);
        const scenery = container.querySelector('[data-scene-layer="scenery"]');
        expect(scenery?.querySelector('.weather-sand-whirl-carrier')).toBeTruthy();
    });

    it('deriva a posição só dos turnos restantes, com fallback no último turno e teto no primeiro', () => {
        expect(getSandWhirlPosition(5)).toMatchObject({ remaining: 5, stage: 1, centerY: 54 });
        expect(getSandWhirlPosition(1)).toMatchObject({ remaining: 1, stage: 5, centerY: 46 });
        expect(getSandWhirlPosition(1).centerX).toBeGreaterThan(getSandWhirlPosition(5).centerX);
        // Rocha Suave de Areia (8 turnos): fica à esquerda até restarem 5.
        expect(getSandWhirlPosition(8)).toMatchObject({ remaining: 5, stage: 1 });
        expect(getSandWhirlPosition(8).centerX).toBe(getSandWhirlPosition(5).centerX);
        // Sem informação (consumidores antigos): última posição da travessia.
        expect(getSandWhirlPosition(undefined)).toMatchObject({ remaining: 1, stage: 5 });
        expect(getSandWhirlPosition(0)).toMatchObject({ remaining: 1, stage: 5 });
        expect(getSandWhirlPosition(Number.NaN).remaining).toBe(1);
    });

    it('usa céu ocre empoeirado sem o laranja saturado antigo nem as linhas brancas inclinadas', () => {
        renderScene();
        expect(container.querySelector('.weather-sand-sky')).toBeTruthy();
        expect(CSS).toMatch(/\.scene-stage\[data-weather="sand"\] \.scene-sky\s*\{[^}]*#97753f/);
        expect(CSS).not.toMatch(/\.scene-stage\[data-weather="sand"\] \.scene-sky\s*\{[^}]*#fbbf24/);
        expect(CSS).not.toMatch(/\.weather-sand-streaks/);
        expect(container.querySelector('.weather-sand-streaks')).toBeNull();
    });

    it('desenha um funil ao longe girando no próprio eixo, com faixas descendo e poeira na base', () => {
        renderScene();
        const funnel = container.querySelector('.weather-sand-whirl-carrier .weather-sand-whirl-funnel');
        expect(funnel).toBeTruthy();
        expect(funnel?.querySelector('.weather-sand-whirl-bands')).toBeTruthy();
        expect(funnel?.className).toContain('animate-sand-whirl');
        expect(CSS).toMatch(/@keyframes\s+sand-whirl-axis-spin/);
        expect(CSS).toMatch(/@keyframes\s+sand-whirl-bands/);
        expect(CSS).toMatch(/\.weather-sand-whirl-funnel\s*\{[^}]*clip-path:\s*polygon\(/);
        expect(CSS).toMatch(/\.animate-sand-whirl\s*\{[^}]*animation:/);
    });

    it('posiciona os grãos de areia à frente dos Pokémon e atrás da HUD e dos controles', () => {
        renderScene();
        const layers = Array.from(container.querySelectorAll('[data-scene-layer]')).map(el => el.getAttribute('data-scene-layer'));
        expect(layers).toEqual(['scenery', 'ground', 'pokemon', 'effects', 'hud', 'controls']);

        const scenery = container.querySelector('[data-scene-layer="scenery"]')!;
        const pokemonLayer = container.querySelector('[data-scene-layer="pokemon"]')!;
        const effectsLayer = container.querySelector('[data-scene-layer="effects"]')!;
        const hudLayer = container.querySelector('[data-scene-layer="hud"]')!;
        const foreground = container.querySelector<HTMLElement>('.weather-foreground--sand');

        expect(foreground).toBeTruthy();
        expect(foreground!.getAttribute('data-weather-foreground')).toBe('sand');
        expect(effectsLayer.contains(foreground!)).toBe(true);
        expect(pokemonLayer.contains(foreground!)).toBe(false);
        expect(hudLayer.contains(foreground!)).toBe(false);
        expect(scenery.querySelector('.weather-sand-grain')).toBeNull();
        expect(pokemonLayer.compareDocumentPosition(foreground!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(foreground!.compareDocumentPosition(hudLayer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

        expect(CSS).toMatch(/\.scene-stage\[data-scene-active="true"\]\s+\.weather-foreground\s*\{[^}]*opacity/);
        expect(CSS).toMatch(/\.weather-sand-grain\s*\{[^}]*pointer-events:\s*none/);
        expect(CSS).toMatch(/\.weather-foreground\s*\{[^}]*overflow:\s*hidden/);
    });

    it('anima grãos individuais com posição, atraso e duração variados e determinísticos', () => {
        renderScene();
        const grains = Array.from(container.querySelectorAll<HTMLElement>('.weather-foreground--sand .weather-sand-grain'));

        // Dobro de grãos em relação à versão inicial (36 → 72).
        expect(grains.length).toBe(72);
        expect(new Set(grains.map(g => g.style.left)).size).toBe(grains.length);
        expect(new Set(grains.map(g => g.style.top)).size).toBe(grains.length);
        expect(new Set(grains.map(g => g.style.animationDelay)).size).toBe(grains.length);
        expect(new Set(grains.map(g => g.style.animationDuration)).size).toBeGreaterThan(3);
        expect(grains.every(g => parseFloat(g.style.opacity) > 0 && parseFloat(g.style.opacity) <= 0.75)).toBe(true);
        expect(CSS).toMatch(/@keyframes\s+sand-grain-blow/);

        const firstSnapshot = grains.map(g => g.getAttribute('style'));
        unmount();
        renderScene();
        expect(Array.from(container.querySelectorAll<HTMLElement>('.weather-foreground--sand .weather-sand-grain')).map(g => g.getAttribute('style'))).toEqual(firstSnapshot);

        expect(WEATHER_SOURCE).not.toContain('Math.random');
        expect(FOREGROUND_SOURCE).not.toContain('Math.random');
        expect(FOREGROUND_SOURCE).not.toMatch(/setTimeout|setInterval/);
    });

    it('mantém os outros climas sem redemoinho nem grãos de areia', () => {
        for (const weather of ['rain', 'sun', 'snow', 'hail', 'none']) {
            renderScene({ weather, weatherTurns: 3 });
            expect(container.querySelector('.weather-sand-whirl-carrier'), `clima ${weather}`).toBeNull();
            expect(container.querySelector('.weather-sand-grain'), `clima ${weather}`).toBeNull();
            expect(container.querySelector('.weather-foreground--sand'), `clima ${weather}`).toBeNull();
        }
        expect(vi.getTimerCount()).toBe(0);
        expect(WEATHER_SOURCE).not.toMatch(/setTimeout|setInterval/);
    });

    it('movimento reduzido mantém a posição do turno sem girar o funil nem mover os grãos', () => {
        setReducedMotion(true);
        renderScene({ weatherTurns: 3 });
        expect(vi.getTimerCount()).toBe(0);
        const layer = container.querySelector('.weather-sand');
        expect(layer?.className).toContain('weather--static');
        expect(container.querySelector('.weather-foreground--sand')?.className).toContain('weather--static');
        expect(container.querySelector('.weather-sand-whirl-funnel')?.className).not.toContain('animate-sand-whirl');
        expect(container.querySelector<HTMLElement>('.weather-sand-whirl-carrier')).toBeTruthy();
        expect(CSS).toMatch(/\.scene-stage\[data-motion="reduced"\] \.weather-sand-whirl-carrier\s*\{[^}]*transition:\s*none/);
        expect(CSS).toMatch(/\.scene-stage\[data-motion="reduced"\] \.weather-sand-grain\s*\{[^}]*opacity/);
        expect(CSS).toMatch(/@media \(prefers-reduced-motion:\s*reduce\)/);
    });
});
