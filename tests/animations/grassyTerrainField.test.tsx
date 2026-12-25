/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { BattleScene } from '../../components/BattleScene';
import { createMove, createPokemon, createSideHazards } from '../factories';
import type { BattleAnimationState } from '../../types';

/**
 * Campo Gramado animado na cena de batalha.
 * O chão verde permanece como base, mas os círculos brancos estáticos
 * (radial-gradient repetido no fundo do chão) saem: mudas de grama e
 * flores em SVG crescem e desaparecem aleatoriamente (specs
 * determinísticas, CSS puro) pelo chão durante toda a duração do
 * terreno, na camada `ground` — atrás dos Pokémon, como os demais
 * terrenos. Só apresentação: nenhum toque no motor, na IA, no PRNG da
 * batalha, nos logs ou no replay.
 */

const CSS = readFileSync(join(process.cwd(), 'components/animations/battleScene.css'), 'utf-8');
const TERRAIN_SOURCE_PATH = join(process.cwd(), 'components/animations/GrassyTerrainField.tsx');
const TERRAIN_SOURCE = existsSync(TERRAIN_SOURCE_PATH) ? readFileSync(TERRAIN_SOURCE_PATH, 'utf-8') : '';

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
    name: 'Tangrowth',
    types: ['grass'],
    pixelSpriteUrl: '/sprites/p1.png',
    backSpriteUrl: '/back/p1.png',
    selectedMove: createMove({ name: 'tackle', damageClass: 'physical', type: 'normal' }),
});

const p2Base = () => createPokemon({
    id: 2,
    name: 'Hitmontop',
    types: ['fighting'],
    pixelSpriteUrl: '/sprites/p2.png',
    backSpriteUrl: '/back/p2.png',
});

const baseProps = () => ({
    p1: p1Base(),
    p2: p2Base(),
    weather: 'none',
    weatherTurns: undefined,
    terrain: 'grassy',
    animationState: null as BattleAnimationState | null,
    isMaximized: true,
    onToggleMaximize: vi.fn(),
    team1: [p1Base()],
    team2: [p2Base()],
    p1Hazards: createSideHazards(),
    p2Hazards: createSideHazards(),
    critical: false,
});

describe('Campo Gramado animado na cena de batalha', () => {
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

    const field = () => container.querySelector<HTMLElement>('[data-grassy-terrain-field]');
    const sprouts = () => Array.from(container.querySelectorAll<HTMLElement>('.grassy-terrain-sprout'));
    const flowers = () => Array.from(container.querySelectorAll<HTMLElement>('.grassy-terrain-flower'));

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

    it('mantém o chão verde sem os círculos brancos estáticos e monta mudas e flores na camada ground', () => {
        renderScene();
        expect(field()).not.toBeNull();
        expect(field()?.className).toContain('grassy-terrain-field');
        expect(field()?.className).not.toContain('grassy-terrain-field--static');

        // Chão verde continua como base do terreno...
        expect(CSS).toMatch(/\.scene-stage\[data-terrain="grassy"\]\s+\.scene-ground-surface\s*\{[^}]*#86efac[^}]*#22c55e[^}]*#15803d/);
        // ...mas os círculos brancos repetidos saíram do fundo do chão.
        const groundBlock = CSS.match(/\.scene-stage\[data-terrain="grassy"\]\s+\.scene-ground-surface\s*\{[^}]*\}/);
        expect(groundBlock).not.toBeNull();
        expect(groundBlock![0]).not.toContain('radial-gradient(circle at 20% 40%');
        expect(groundBlock![0]).not.toContain('rgba(255, 255, 255, 0.16)');
        expect(CSS).not.toMatch(/\.scene-stage\[data-terrain="grassy"\]\s+\.scene-ground-surface\s*\{[^}]*255, 255, 255/);

        expect(sprouts().length).toBeGreaterThanOrEqual(16);
        expect(flowers().length).toBeGreaterThanOrEqual(8);

        const groundLayer = container.querySelector('[data-scene-layer="ground"]')!;
        const pokemonLayer = container.querySelector('[data-scene-layer="pokemon"]')!;
        const effectsLayer = container.querySelector('[data-scene-layer="effects"]')!;
        const hudLayer = container.querySelector('[data-scene-layer="hud"]')!;
        const controlsLayer = container.querySelector('[data-scene-layer="controls"]')!;

        expect(groundLayer.contains(field())).toBe(true);
        for (const el of [...sprouts(), ...flowers()]) {
            expect(groundLayer.contains(el)).toBe(true);
            expect(pokemonLayer.contains(el)).toBe(false);
            expect(effectsLayer.contains(el)).toBe(false);
            expect(hudLayer.contains(el)).toBe(false);
            expect(controlsLayer.contains(el)).toBe(false);
            // Arte em SVG inline (muda/flor desenhadas), sem dependência de rede.
            expect(el.querySelector('svg')).not.toBeNull();
        }
        const layers = Array.from(container.querySelectorAll('[data-scene-layer]'))
            .map(el => el.getAttribute('data-scene-layer'));
        expect(layers).toEqual(['scenery', 'ground', 'pokemon', 'effects', 'hud', 'controls']);
    });

    it('mudas crescem e desaparecem pelo chão em CSS puro, com specs variados e únicos por construção', () => {
        renderScene();
        const list = sprouts();
        expect(list.length).toBeGreaterThanOrEqual(16);

        const tops: number[] = [];
        for (const sprout of list) {
            expect(sprout.className).toContain('animate-grassy-grow');
            const left = parseFloat(sprout.style.left);
            const top = parseFloat(sprout.style.top);
            tops.push(top);
            expect(left).toBeGreaterThanOrEqual(0);
            expect(left).toBeLessThanOrEqual(100);
            // Sobre a faixa do chão (o chão começa em 55% do palco).
            expect(top).toBeGreaterThanOrEqual(55);
            expect(top).toBeLessThanOrEqual(96);
            const width = parseFloat(sprout.style.width);
            expect(Number.isFinite(width)).toBe(true);
            expect(width).toBeGreaterThanOrEqual(2);
            expect(width).toBeLessThanOrEqual(7);
            const duration = parseFloat(sprout.style.animationDuration);
            expect(duration).toBeGreaterThanOrEqual(3);
            expect(duration).toBeLessThanOrEqual(14);
            // Arte da muda: folhas em SVG sobre o caule.
            expect(sprout.querySelector('svg path, svg polyline, svg line')).not.toBeNull();
        }
        expect(Math.min(...tops)).toBeLessThanOrEqual(65);
        expect(Math.max(...tops)).toBeGreaterThanOrEqual(85);
        expect(new Set(list.map(s => s.style.animationDelay)).size).toBe(list.length);
        expect(new Set(list.map(s => s.style.left + '|' + s.style.top)).size).toBe(list.length);

        expect(CSS).toMatch(/\.grassy-terrain-sprout[^{]*\{[^}]*pointer-events:\s*none/);
        expect(CSS).toMatch(/\.animate-grassy-grow\s*\{[^}]*animation:[^}]*grassy-grow[^}]*infinite/);
        expect(CSS).toMatch(/@keyframes\s+grassy-grow/);
        const keyframes = CSS.match(/@keyframes\s+grassy-grow\s*\{([\s\S]*?)\n\}/);
        expect(keyframes).not.toBeNull();
        const body = keyframes![1];
        // Cresce (escala sobe de pequena a plena) e desaparece (opacidade volta a 0).
        expect((body.match(/opacity:/g) || []).length).toBeGreaterThanOrEqual(3);
        expect(body).toContain('scale(');
        expect(body).toMatch(/0%\s*\{[^}]*opacity:\s*0/);
        expect(body).toMatch(/100%\s*\{[^}]*opacity:\s*0/);
        // Origem de crescimento na base: a muda nasce do chão, não flutua.
        expect(CSS).toMatch(/\.grassy-terrain-sprout[^{]*\{[^}]*transform-origin:[^}]*bottom/);
    });

    it('flores também crescem e desaparecem, com cores variadas determinísticas', () => {
        renderScene();
        const list = flowers();
        expect(list.length).toBeGreaterThanOrEqual(8);

        const colors = new Set<string>();
        for (const flower of list) {
            expect(flower.className).toContain('animate-grassy-bloom');
            const left = parseFloat(flower.style.left);
            const top = parseFloat(flower.style.top);
            expect(left).toBeGreaterThanOrEqual(0);
            expect(left).toBeLessThanOrEqual(100);
            expect(top).toBeGreaterThanOrEqual(55);
            expect(top).toBeLessThanOrEqual(96);
            const width = parseFloat(flower.style.width);
            expect(Number.isFinite(width)).toBe(true);
            expect(width).toBeGreaterThanOrEqual(1.5);
            expect(width).toBeLessThanOrEqual(6);
            const duration = parseFloat(flower.style.animationDuration);
            expect(duration).toBeGreaterThanOrEqual(4);
            expect(duration).toBeLessThanOrEqual(16);
            const color = flower.style.getPropertyValue('--grassy-flower-color').trim();
            expect(color).not.toBe('');
            colors.add(color);
            // Flor desenhada: caule + pétalas em SVG.
            expect(flower.querySelector('svg')).not.toBeNull();
            expect(flower.querySelectorAll('svg circle, svg ellipse').length).toBeGreaterThanOrEqual(3);
        }
        // Paleta variada entre as flores, sem sorteio em tempo real.
        expect(colors.size).toBeGreaterThanOrEqual(3);
        expect(new Set(list.map(f => f.style.animationDelay)).size).toBe(list.length);
        expect(new Set(list.map(f => f.style.left + '|' + f.style.top)).size).toBe(list.length);

        expect(CSS).toMatch(/\.grassy-terrain-flower[^{]*\{[^}]*pointer-events:\s*none/);
        expect(CSS).toMatch(/\.animate-grassy-bloom\s*\{[^}]*animation:[^}]*grassy-bloom[^}]*infinite/);
        expect(CSS).toMatch(/@keyframes\s+grassy-bloom/);
        const keyframes = CSS.match(/@keyframes\s+grassy-bloom\s*\{([\s\S]*?)\n\}/);
        expect(keyframes).not.toBeNull();
        const body = keyframes![1];
        expect((body.match(/opacity:/g) || []).length).toBeGreaterThanOrEqual(3);
        expect(body).toContain('scale(');
        expect(body).toMatch(/0%\s*\{[^}]*opacity:\s*0/);
        expect(body).toMatch(/100%\s*\{[^}]*opacity:\s*0/);
        expect(CSS).toMatch(/\.grassy-terrain-flower[^{]*\{[^}]*transform-origin:[^}]*bottom/);
        // Pétalas pintadas pela cor determinística da flor.
        expect(CSS).toMatch(/--grassy-flower-color/);
    });

    it('é determinístico: duas renderizações produzem o mesmo DOM, sem timers nem sorteio em tempo real', () => {
        renderScene();
        const firstSprouts = sprouts().map(s => s.getAttribute('style'));
        const firstFlowers = flowers().map(f => f.getAttribute('style'));
        unmount();
        renderScene();
        expect(sprouts().map(s => s.getAttribute('style'))).toEqual(firstSprouts);
        expect(flowers().map(f => f.getAttribute('style'))).toEqual(firstFlowers);
        expect(vi.getTimerCount()).toBe(0);

        expect(TERRAIN_SOURCE).not.toBe('');
        expect(TERRAIN_SOURCE).not.toContain('Math.random');
        expect(TERRAIN_SOURCE).not.toMatch(/setTimeout|setInterval/);
    });

    it('não aparece em nenhum outro terreno nem sem terreno', () => {
        for (const terrain of ['none', 'electric', 'misty', 'psychic']) {
            renderScene({ terrain });
            expect(field(), `terreno ${terrain}`).toBeNull();
            expect(sprouts(), `terreno ${terrain}`).toHaveLength(0);
            expect(flowers(), `terreno ${terrain}`).toHaveLength(0);
        }
        expect(vi.getTimerCount()).toBe(0);
    });

    it('não depende de turnos restantes, do clima nem da animação em curso', () => {
        renderScene({ weather: 'rain' });
        const firstSprouts = sprouts().map(s => s.getAttribute('style'));
        const firstFlowers = flowers().map(f => f.getAttribute('style'));
        renderScene({ weather: 'sun', weatherTurns: 2 });
        expect(sprouts().map(s => s.getAttribute('style'))).toEqual(firstSprouts);
        expect(flowers().map(f => f.getAttribute('style'))).toEqual(firstFlowers);
        // Mesmo com ataque em curso, o campo continua (é do terreno, não do golpe).
        renderScene({ animationState: { id: 1, type: 'attack' } as BattleAnimationState });
        expect(sprouts().map(s => s.getAttribute('style'))).toEqual(firstSprouts);
        expect(flowers().map(f => f.getAttribute('style'))).toEqual(firstFlowers);
        expect(sprouts().length).toBeGreaterThanOrEqual(16);
        expect(flowers().length).toBeGreaterThanOrEqual(8);
    });

    it('movimento reduzido mantém mudas e flores visíveis e paradas, sem animação nova', () => {
        setReducedMotion(true);
        renderScene();
        expect(vi.getTimerCount()).toBe(0);
        const f = field();
        expect(f).not.toBeNull();
        expect(f?.className).toContain('grassy-terrain-field--static');
        expect(f?.className).toContain('weather--static');
        const list = sprouts();
        expect(list.length).toBeGreaterThanOrEqual(16);
        for (const sprout of list) {
            expect(sprout.className).not.toContain('animate-grassy-grow');
        }
        const listFlowers = flowers();
        expect(listFlowers.length).toBeGreaterThanOrEqual(8);
        for (const flower of listFlowers) {
            expect(flower.className).not.toContain('animate-grassy-bloom');
        }
        expect(CSS).toMatch(/\[data-motion="reduced"\]\s+\.grassy-terrain-field\s+\.grassy-terrain-sprout\s*\{[^}]*animation:\s*none/);
        expect(CSS).toMatch(/\[data-motion="reduced"\]\s+\.grassy-terrain-field\s+\.grassy-terrain-flower\s*\{[^}]*animation:\s*none/);
        expect(CSS).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    });

    it('permanece apenas com apresentação: não toca motor, PRNG, logs ou replay', () => {
        renderScene();
        expect(TERRAIN_SOURCE).not.toMatch(/REPLAY_ENGINE_REVISION|nextBattleRandom|BattleCoordinator|structuredClone|hashBattleReplayState/);
        expect(container.querySelector('[data-battle-scene]')?.getAttribute('data-terrain')).toBe('grassy');
        expect(vi.getTimerCount()).toBe(0);
    });
});
