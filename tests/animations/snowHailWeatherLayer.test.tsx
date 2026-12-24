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
 * RED — neve e granizo na cena de batalha.
 * Neve: flocos em forma de asterisco caindo devagar com balanço lateral,
 * só por CSS. Granizo: o mesmo conjunto de animações da chuva, mas com
 * mais da metade das partículas como pedras de gelo de formas variadas.
 * Tudo determinístico (PRNG visual local semeado) — sem tocar no motor,
 * na IA, no PRNG da batalha nem no replay.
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
    weather: 'snow',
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

describe('Neve e granizo na cena de batalha', () => {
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

    const layers = () => Array.from(container.querySelectorAll('[data-scene-layer]')).map(el => el.getAttribute('data-scene-layer'));

    it('neve: flocos individuais caindo devagar à frente dos Pokémon, atrás da HUD', () => {
        renderScene();
        expect(layers()).toEqual(['scenery', 'ground', 'pokemon', 'effects', 'hud', 'controls']);

        const effectsLayer = container.querySelector('[data-scene-layer="effects"]')!;
        const foreground = container.querySelector<HTMLElement>('.weather-foreground--snow');
        expect(foreground).toBeTruthy();
        expect(foreground!.getAttribute('data-weather-foreground')).toBe('snow');
        expect(effectsLayer.contains(foreground!)).toBe(true);

        const flakes = Array.from(container.querySelectorAll<HTMLElement>('.weather-foreground--snow .weather-snowflake'));
        expect(flakes.length).toBeGreaterThanOrEqual(24);
        expect(flakes.length).toBeLessThanOrEqual(48);
        expect(new Set(flakes.map(f => f.style.left)).size).toBe(flakes.length);
        expect(new Set(flakes.map(f => f.style.animationDelay)).size).toBe(flakes.length);
        // Queda calma: vários segundos por floco
        expect(flakes.every(f => parseFloat(f.style.animationDuration) >= 4)).toBe(true);
        expect(new Set(flakes.map(f => f.style.animationDuration)).size).toBeGreaterThan(3);
        // Cada floco é um asterisco desenhado (SVG), nunca um quadrado
        expect(flakes.every(f => f.querySelector('svg'))).toBe(true);
        expect(CSS).toMatch(/@keyframes\s+snowflake-drift/);
        expect(CSS).toMatch(/\.weather-snowflake\s*\{[^}]*pointer-events:\s*none/);
        expect(CSS).toMatch(/\.weather-snowflake\s*\{[^}]*animation-name:\s*snowflake-drift/);
    });

    it('neve/granizo: a queda atravessa o palco (top em % do palco, não translate em % da partícula)', () => {
        // `translate` em % é relativo à altura da própria partícula (~12px),
        // por isso 1120% parava no topo. A queda deve usar `top` em % do
        // palco, de -6% (acima) a 106% (abaixo do solo), sem % no translateY.
        const snow = CSS.match(/@keyframes\s+snowflake-drift\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
        const storm = CSS.match(/@keyframes\s+storm-drop-fall\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
        expect(snow).toContain('top: -6%');
        expect(snow).toContain('top: 106%');
        expect(storm).toContain('top: -6%');
        expect(storm).toContain('top: 106%');
        expect(snow).not.toMatch(/translate3d\([^)]*\d+%/);
        expect(storm).not.toMatch(/translate3d\([^)]*\d+%/);
    });

    it('neve: determinística entre renders e sem o campo de pontos da neve antiga', () => {
        renderScene();
        const readFlakes = () => Array.from(container.querySelectorAll<HTMLElement>('.weather-snowflake'));
        const firstSnapshot = readFlakes().map(f => f.getAttribute('style'));
        unmount();
        renderScene();
        expect(readFlakes().map(f => f.getAttribute('style'))).toEqual(firstSnapshot);

        expect(container.querySelector('.weather-snow-field')).toBeNull();
        expect(container.querySelector('.weather-hail-streaks')).toBeNull();
        expect(CSS).not.toMatch(/\.weather-snow-field/);
        expect(CSS).not.toMatch(/\.animate-snow\s*\{/);
        expect(CSS).not.toMatch(/@keyframes\s+snow\s*\{/);
        expect(FOREGROUND_SOURCE).not.toContain('Math.random');
        expect(WEATHER_SOURCE).not.toContain('Math.random');
        expect(FOREGROUND_SOURCE).not.toMatch(/setTimeout|setInterval/);
        expect(WEATHER_SOURCE).not.toMatch(/setTimeout|setInterval/);
    });

    it('neve: nenhum floco vaza para chuva, sol, areia ou tempo limpo', () => {
        for (const weather of ['rain', 'sun', 'sand', 'hail', 'none']) {
            unmount();
            renderScene({ weather });
            expect(container.querySelector('.weather-foreground--snow'), `clima ${weather}`).toBeNull();
            expect(container.querySelector('.weather-snowflake'), `clima ${weather}`).toBeNull();
        }
    });

    it('granizo: usa as animações da chuva com mais da metade das partículas como pedras de gelo', () => {
        renderScene({ weather: 'hail' });
        expect(layers()).toEqual(['scenery', 'ground', 'pokemon', 'effects', 'hud', 'controls']);

        const foreground = container.querySelector<HTMLElement>('.weather-foreground--hail');
        expect(foreground).toBeTruthy();
        expect(foreground!.getAttribute('data-weather-foreground')).toBe('hail');

        const particles = Array.from(container.querySelectorAll<HTMLElement>('.weather-foreground--hail .weather-hail-particle'));
        const stones = particles.filter(p => p.getAttribute('data-hail-kind') === 'stone');
        const drops = particles.filter(p => p.getAttribute('data-hail-kind') === 'drop');
        expect(particles.length).toBeGreaterThanOrEqual(36);
        expect(particles.length).toBeLessThanOrEqual(56);
        expect(stones.length).toBeGreaterThan(particles.length / 2);
        expect(drops.length).toBeGreaterThan(0);
        expect(stones.length + drops.length).toBe(particles.length);

        expect(new Set(particles.map(p => p.style.left)).size).toBe(particles.length);
        expect(new Set(particles.map(p => p.style.animationDelay)).size).toBe(particles.length);
        // Queda rápida, como a chuva (nada de floco lento no granizo)
        expect(particles.every(p => parseFloat(p.style.animationDuration) < 1.8)).toBe(true);
        // Mesmo keyframe de queda das gotas de chuva
        expect(CSS).toMatch(/@keyframes\s+storm-drop-fall/);
        expect(CSS).toMatch(/\.weather-hail-particle\s*\{[^}]*animation-name:\s*storm-drop-fall/);
        expect(CSS).toMatch(/\.weather-hail-particle\s*\{[^}]*pointer-events:\s*none/);
    });

    it('granizo: pedras de gelo têm formas variadas e tamanhos distintos', () => {
        renderScene({ weather: 'hail' });
        const stones = Array.from(container.querySelectorAll<HTMLElement>('[data-hail-kind="stone"]'));
        const shapes = new Set(stones.map(s => `${s.style.clipPath}|${s.style.borderRadius}`));
        expect(shapes.size).toBeGreaterThanOrEqual(3);
        expect(new Set(stones.map(s => s.style.width)).size).toBeGreaterThan(3);
        expect(stones.every(s => parseFloat(s.style.width) > 0 && parseFloat(s.style.height) > 0)).toBe(true);
        // Céu do granizo é mais escuro/tempestuoso que o da neve
        expect(CSS).toMatch(/\.scene-stage\[data-weather="hail"\]\s+\.scene-sky\s*\{[^}]*#334155/);
        // Linhas diagonais estáticas antigas saíram do DOM e do CSS
        expect(container.querySelector('.weather-hail-streaks')).toBeNull();
        expect(container.querySelector('.weather-snow-field')).toBeNull();
        expect(CSS).not.toMatch(/\.weather-hail-streaks/);
    });

    it('granizo: determinístico entre renders', () => {
        renderScene({ weather: 'hail' });
        const readParticles = () => Array.from(container.querySelectorAll<HTMLElement>('.weather-hail-particle'));
        const firstSnapshot = readParticles().map(p => p.getAttribute('style'));
        unmount();
        renderScene({ weather: 'hail' });
        expect(readParticles().map(p => p.getAttribute('style'))).toEqual(firstSnapshot);
    });

    it('granizo: nenhuma pedra vaza para chuva, sol, areia, neve ou tempo limpo', () => {
        for (const weather of ['rain', 'sun', 'sand', 'snow', 'none']) {
            unmount();
            renderScene({ weather });
            expect(container.querySelector('.weather-foreground--hail'), `clima ${weather}`).toBeNull();
            expect(container.querySelector('.weather-hail-particle'), `clima ${weather}`).toBeNull();
        }
    });

    it('movimento reduzido congela flocos e pedras sem criar timers', () => {
        setReducedMotion(true);
        renderScene({ weather: 'snow' });
        expect(vi.getTimerCount()).toBe(0);
        expect(container.querySelector('.weather-foreground--snow')?.className).toContain('weather--static');
        expect(container.querySelector('.weather-snow')?.className).toContain('weather--static');
        expect(CSS).toMatch(/\.scene-stage\[data-motion="reduced"\]\s+\.weather-snowflake/);

        unmount();
        renderScene({ weather: 'hail' });
        expect(vi.getTimerCount()).toBe(0);
        expect(container.querySelector('.weather-foreground--hail')?.className).toContain('weather--static');
        expect(container.querySelector('.weather-hail')?.className).toContain('weather--static');
        expect(CSS).toMatch(/\.scene-stage\[data-motion="reduced"\]\s+\.weather-hail-particle/);
    });
});
