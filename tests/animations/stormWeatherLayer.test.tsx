/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BattleScene } from '../../components/BattleScene';
import { createMove, createPokemon, createSideHazards } from '../factories';
import type { BattleAnimationState } from '../../types';

/**
 * RED — chuva de tempestade na cena de batalha.
 * Nuvens escuras no céu, gotas individuais caindo à frente dos Pokémon
 * (atrás da HUD/controles) e relâmpagos aleatórios a partir das nuvens,
 * apenas por CSS — sem timers e sem tocar no PRNG da batalha.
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
    weather: 'rain',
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

describe('Clima de chuva em tempestade na cena de batalha', () => {
    let container: HTMLDivElement;
    let root: Root | undefined;

    const renderScene = (props: Partial<React.ComponentProps<typeof BattleScene>> = {}) => {
        act(() => {
            root = createRoot(container);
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

    it('desenha nuvens escuras de chuva no céu junto à camada de clima existente', () => {
        renderScene();
        const scenery = container.querySelector('[data-scene-layer="scenery"]');
        expect(scenery?.querySelector('.weather-rain')).toBeTruthy();
        const clouds = scenery?.querySelectorAll('.weather-storm-cloud') ?? [];
        expect(clouds.length).toBeGreaterThanOrEqual(4);
        expect(CSS).toMatch(/@keyframes\s+storm-cloud-drift/);
        expect(CSS).toMatch(/\.weather-storm-cloud\s*\{[^}]*rgba\(15,\s*23,\s*42/);
        // As linhas brancas inclinadas da chuva antiga saíram do CSS
        expect(CSS).not.toMatch(/@keyframes\s+rain-fall/);
        expect(CSS).not.toMatch(/\.animate-rain-fast/);
        expect(CSS).not.toMatch(/\.animate-rain-slow/);
    });

    it('posiciona a chuva à frente dos Pokémon e atrás da HUD e dos controles', () => {
        renderScene();
        const layers = Array.from(container.querySelectorAll('[data-scene-layer]')).map(el => el.getAttribute('data-scene-layer'));
        expect(layers).toEqual(['scenery', 'ground', 'pokemon', 'effects', 'hud', 'controls']);

        const scenery = container.querySelector('[data-scene-layer="scenery"]')!;
        const pokemonLayer = container.querySelector('[data-scene-layer="pokemon"]')!;
        const effectsLayer = container.querySelector('[data-scene-layer="effects"]')!;
        const hudLayer = container.querySelector('[data-scene-layer="hud"]')!;
        const foreground = container.querySelector<HTMLElement>('.weather-foreground');

        expect(foreground).toBeTruthy();
        expect(effectsLayer.contains(foreground!)).toBe(true);
        expect(pokemonLayer.contains(foreground!)).toBe(false);
        expect(hudLayer.contains(foreground!)).toBe(false);
        expect(scenery.querySelector('.weather-drop')).toBeNull();
        // DOM: pokémon antes da chuva, chuva antes da HUD
        expect(pokemonLayer.compareDocumentPosition(foreground!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(foreground!.compareDocumentPosition(hudLayer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

        expect(CSS).toMatch(/\.scene-pokemon-layer\s*\{\s*z-index:\s*3;\s*\}/);
        expect(CSS).toMatch(/\.scene-effects-layer\s*\{\s*z-index:\s*5;\s*\}/);
        expect(CSS).toMatch(/\.weather-foreground\s*\{[^}]*pointer-events:\s*none/);
        expect(CSS).toMatch(/\.weather-foreground\s*\{[^}]*overflow:\s*hidden/);
    });

    it('anima gotas individuais com posição, atraso e duração variados e determinísticos', () => {
        renderScene();
        const readDrops = () => Array.from(container.querySelectorAll<HTMLElement>('.weather-foreground .weather-drop'));
        const drops = readDrops();

        expect(drops.length).toBeGreaterThanOrEqual(18);
        expect(drops.length).toBeLessThanOrEqual(40);
        expect(new Set(drops.map(d => d.style.left)).size).toBe(drops.length);
        expect(new Set(drops.map(d => d.style.animationDelay)).size).toBe(drops.length);
        expect(new Set(drops.map(d => d.style.animationDuration)).size).toBeGreaterThan(3);
        expect(drops.every(d => parseFloat(d.style.opacity) > 0 && parseFloat(d.style.opacity) <= 0.75)).toBe(true);
        expect(CSS).toMatch(/@keyframes\s+storm-drop-fall/);

        const firstSnapshot = drops.map(d => d.getAttribute('style'));
        unmount();
        renderScene();
        expect(readDrops().map(d => d.getAttribute('style'))).toEqual(firstSnapshot);

        expect(WEATHER_SOURCE).not.toContain('Math.random');
        expect(FOREGROUND_SOURCE).not.toContain('Math.random');
    });

    it('dispara relâmpagos aleatórios a partir das nuvens, só por CSS e sem timers', () => {
        renderScene();
        const bolts = Array.from(container.querySelectorAll<HTMLElement>('.weather-foreground .weather-lightning'));
        expect(bolts.length).toBeGreaterThanOrEqual(2);
        expect(new Set(bolts.map(b => b.style.animationDuration)).size).toBe(bolts.length);
        expect(new Set(bolts.map(b => b.style.animationDelay)).size).toBe(bolts.length);
        expect(bolts.every(b => b.querySelector('svg polyline'))).toBe(true);
        expect(CSS).toMatch(/@keyframes\s+storm-lightning-flash/);
        expect(CSS).toMatch(/\.weather-lightning\s*\{[^}]*opacity:\s*0/);
        expect(FOREGROUND_SOURCE).not.toMatch(/setTimeout|setInterval/);
        expect(WEATHER_SOURCE).not.toMatch(/setTimeout|setInterval/);
    });

    it('mantém os outros climas sem gotas nem relâmpagos de tempestade', () => {
        for (const weather of ['sun', 'snow', 'hail', 'sand', 'none']) {
            unmount();
            renderScene({ weather });
            expect(container.querySelector('.weather-foreground--rain'), `clima ${weather}`).toBeNull();
            expect(container.querySelector('.weather-drop')).toBeNull();
            expect(container.querySelector('.weather-lightning')).toBeNull();
        }
    });

    it('reduz a chuva durante ataques para não atrapalhar a visão dos Pokémon', () => {
        expect(CSS).toMatch(/\.scene-stage\[data-scene-active="true"\]\s+\.weather-foreground\s*\{[^}]*opacity/);
        expect(CSS).toMatch(/\.weather-drop\s*\{[^}]*pointer-events:\s*none/);
        expect(CSS).toMatch(/\.weather-lightning\s*\{[^}]*pointer-events:\s*none/);
    });

    it('movimento reduzido congela nuvens, gotas e relâmpagos sem criar timers', () => {
        setReducedMotion(true);
        renderScene();
        expect(vi.getTimerCount()).toBe(0);
        expect(container.querySelector('.weather-foreground')?.className).toContain('weather--static');
        expect(container.querySelector('.weather-rain')?.className).toContain('weather--static');
        expect(CSS).toMatch(/\.scene-stage\[data-motion="reduced"\]\s+\.weather-foreground\s+\*/);
        expect(CSS).toMatch(/@media \(prefers-reduced-motion:\s*reduce\)/);
    });
});
