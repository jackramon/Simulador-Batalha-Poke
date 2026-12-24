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
 * RED — Céu Limpo animado na cena de batalha.
 * As nuvens brancas deixam de ser duas formas estáticas e passam a cruzar o
 * céu azul da esquerda para a direita em movimento contínuo e suave (CSS
 * puro, durações de dezenas de segundos), com posição, tamanho, velocidade e
 * opacidade variados por nuvem — mas determinísticos (PRNG visual semeado,
 * nenhum timer nem sorteio em tempo real), para o replay ser idêntico ao
 * vivo. Só apresentação: nenhum toque no motor, na IA ou no PRNG da batalha.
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
    weather: 'none',
    weatherTurns: undefined,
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

describe('Céu Limpo com nuvens em movimento na cena de batalha', () => {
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

    const clouds = () => Array.from(container.querySelectorAll<HTMLElement>('.weather-clear .weather-cloud'));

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

    it('anima várias nuvens cruzando o céu da esquerda para a direita, sem sair da faixa do céu', () => {
        renderScene();
        const list = clouds();
        expect(list.length).toBeGreaterThanOrEqual(5);
        for (const cloud of list) {
            expect(cloud.className).toContain('animate-clear-cloud');
            const from = parseFloat(cloud.style.getPropertyValue('--cloud-from'));
            const mid = parseFloat(cloud.style.getPropertyValue('--cloud-mid'));
            const to = parseFloat(cloud.style.getPropertyValue('--cloud-to'));
            // Começa fora do palco à esquerda e termina fora à direita.
            expect(from).toBeLessThan(0);
            expect(to).toBeGreaterThanOrEqual(100);
            expect(mid).toBeGreaterThan(from);
            expect(mid).toBeLessThan(to);
            const top = parseFloat(cloud.style.top);
            expect(top).toBeGreaterThanOrEqual(0);
            expect(top).toBeLessThanOrEqual(30);
        }
        expect(new Set(list.map(c => c.style.top)).size).toBe(list.length);
        expect(CSS).toMatch(/@keyframes\s+clear-cloud-drift/);
        expect(CSS).toMatch(/\.animate-clear-cloud\s*\{[^}]*animation:\s*clear-cloud-drift[^}]*linear[^}]*infinite/);
        expect(CSS).toMatch(/\.weather-cloud\s*\{[^}]*pointer-events:\s*none/);
        // Semântica antiga das duas nuvens fixas removida do DOM e do CSS.
        expect(container.querySelector('.weather-cloud--a')).toBeNull();
        expect(container.querySelector('.weather-cloud--b')).toBeNull();
        expect(CSS).not.toMatch(/\.weather-cloud--a\s*\{/);
        expect(CSS).not.toMatch(/\.weather-cloud--b\s*\{/);
    });

    it('varia tamanho, velocidade, atraso e opacidade por profundidade, de forma determinística', () => {
        renderScene();
        const list = clouds();
        const durations = list.map(c => parseFloat(c.style.animationDuration));
        // Travessia lenta e contínua: dezenas de segundos por nuvem.
        expect(durations.every(d => d >= 40)).toBe(true);
        expect(new Set(list.map(c => c.style.animationDuration)).size).toBeGreaterThan(3);
        expect(new Set(list.map(c => c.style.animationDelay)).size).toBe(list.length);
        expect(new Set(list.map(c => c.style.width)).size).toBeGreaterThan(3);
        expect(list.every(c => parseFloat(c.style.opacity) > 0 && parseFloat(c.style.opacity) <= 0.95)).toBe(true);
        // Profundidades distintas: nuvens distantes são menores/lentas e as próximas maiores/rápidas.
        const depths = new Set(list.map(c => c.getAttribute('data-cloud-depth')));
        expect(depths).toEqual(new Set(['far', 'mid', 'near']));

        // Nuvens reais de Céu Limpo: corpo branco perceptível no céu azul,
        // não um véu quase invisível (opacity medida já inclui o fade da borda).
        for (const cloud of list) {
            const declared = parseFloat(cloud.style.opacity);
            expect(declared).toBeGreaterThanOrEqual(0.55);
        }
        // Nenhuma nuvem nasce no horizonte: as três faixas ficam no alto do céu
        // (topo <= 24%) e alcançam o centro-direita via deriva/atraso negativo.
        for (const cloud of list) {
            expect(parseFloat(cloud.style.top)).toBeLessThanOrEqual(24);
        }
        // O corpo da nuvem é definido na folha (gradientes radiais brancos),
        // não como um retângulo semitransparente.
        expect(CSS).toMatch(/\.weather-cloud\s*\{[^}]*radial-gradient/);
        // O corpo da nuvem usa branco sólido no centro (não só transparência baixa).
        expect(CSS).toMatch(/rgba\(255,\s*255,\s*255,\s*0\.95\)/);

        const firstSnapshot = list.map(c => c.getAttribute('style'));
        unmount();
        renderScene();
        expect(clouds().map(c => c.getAttribute('style'))).toEqual(firstSnapshot);
        expect(WEATHER_SOURCE).not.toContain('Math.random');
        expect(WEATHER_SOURCE).not.toMatch(/setTimeout|setInterval/);
    });

    it('mantém as nuvens na camada de cenário, atrás dos Pokémon e da HUD', () => {
        renderScene();
        const layers = Array.from(container.querySelectorAll('[data-scene-layer]'))
            .map(el => el.getAttribute('data-scene-layer'));
        expect(layers).toEqual(['scenery', 'ground', 'pokemon', 'effects', 'hud', 'controls']);

        const scenery = container.querySelector('[data-scene-layer="scenery"]')!;
        const pokemonLayer = container.querySelector('[data-scene-layer="pokemon"]')!;
        const hudLayer = container.querySelector('[data-scene-layer="hud"]')!;
        const list = clouds();
        expect(list.length).toBeGreaterThan(0);
        for (const cloud of list) {
            expect(scenery.contains(cloud)).toBe(true);
            expect(pokemonLayer.contains(cloud)).toBe(false);
            expect(hudLayer.contains(cloud)).toBe(false);
        }
        expect(CSS).toMatch(/\.weather-layer\s*\{[^}]*overflow:\s*hidden/);
    });

    it('não depende de turnos restantes do clima (céu limpo não tem contagem)', () => {
        renderScene({ weatherTurns: 5 });
        const first = clouds().map(c => c.getAttribute('style'));
        renderScene({ weatherTurns: 1 });
        expect(clouds().map(c => c.getAttribute('style'))).toEqual(first);
        renderScene({ weatherTurns: undefined });
        expect(clouds().map(c => c.getAttribute('style'))).toEqual(first);
    });

    it('mantém os outros climas sem nuvens de céu limpo', () => {
        for (const weather of ['rain', 'sun', 'snow', 'hail', 'sand']) {
            renderScene({ weather, weatherTurns: 3 });
            expect(clouds(), `clima ${weather}`).toHaveLength(0);
            expect(container.querySelector('.weather-clear'), `clima ${weather}`).toBeNull();
        }
        expect(vi.getTimerCount()).toBe(0);
    });

    it('movimento reduzido mantém as nuvens visíveis e paradas, espalhadas pelo céu', () => {
        setReducedMotion(true);
        renderScene();
        expect(vi.getTimerCount()).toBe(0);
        const layer = container.querySelector('.weather-clear');
        expect(layer?.className).toContain('weather--static');
        const list = clouds();
        expect(list.length).toBeGreaterThanOrEqual(5);
        for (const cloud of list) {
            expect(cloud.className).not.toContain('animate-clear-cloud');
            const touch = parseFloat(cloud.style.getPropertyValue('--cloud-touch'));
            expect(touch).toBeGreaterThanOrEqual(0);
            expect(touch).toBeLessThanOrEqual(90);
        }
        expect(CSS).toMatch(/\.weather--static\s+\.weather-cloud\s*\{[^}]*transform:[^}]*--cloud-touch/);
        expect(CSS).toMatch(/\[data-motion="reduced"\]\s+\.weather-cloud\s*\{[^}]*--cloud-touch/);
        expect(CSS).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    });
});
