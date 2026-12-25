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
 * Campo Psíquico animado na cena de batalha.
 * O chão roxo permanece como base, mas os arcos brancos estáticos
 * (radial-gradient repetido no fundo do chão e na tint) saem: ondas
 * psíquicas em tons de roxo e rosa se propagam a partir do centro do
 * terreno e se expandem pelo campo durante toda a duração do terreno,
 * na camada `ground` — atrás dos Pokémon, como os demais terrenos.
 * Só apresentação: nenhum toque no motor, na IA, no PRNG da batalha,
 * nos logs ou no replay.
 */

const CSS = readFileSync(join(process.cwd(), 'components/animations/battleScene.css'), 'utf-8');
const TERRAIN_SOURCE_PATH = join(process.cwd(), 'components/animations/PsychicTerrainField.tsx');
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
    name: 'Alakazam',
    types: ['psychic'],
    pixelSpriteUrl: '/sprites/p1.png',
    backSpriteUrl: '/back/p1.png',
    selectedMove: createMove({ name: 'psychic', damageClass: 'special', type: 'psychic' }),
});

const p2Base = () => createPokemon({
    id: 2,
    name: 'Gengar',
    types: ['ghost', 'poison'],
    pixelSpriteUrl: '/sprites/p2.png',
    backSpriteUrl: '/back/p2.png',
});

const baseProps = () => ({
    p1: p1Base(),
    p2: p2Base(),
    weather: 'none',
    weatherTurns: undefined,
    terrain: 'psychic',
    animationState: null as BattleAnimationState | null,
    isMaximized: true,
    onToggleMaximize: vi.fn(),
    team1: [p1Base()],
    team2: [p2Base()],
    p1Hazards: createSideHazards(),
    p2Hazards: createSideHazards(),
    critical: false,
});

describe('Campo Psíquico animado na cena de batalha', () => {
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

    const field = () => container.querySelector<HTMLElement>('[data-psychic-terrain-field]');
    const waves = () => Array.from(container.querySelectorAll<HTMLElement>('.psychic-terrain-wave'));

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

    it('mantém o chão roxo sem os arcos brancos estáticos e monta as ondas na camada ground', () => {
        renderScene();
        expect(field()).not.toBeNull();
        expect(field()?.className).toContain('psychic-terrain-field');
        expect(field()?.className).not.toContain('psychic-terrain-field--static');

        // Chão roxo continua como base do terreno...
        expect(CSS).toMatch(/\.scene-stage\[data-terrain="psychic"\]\s+\.scene-ground-surface\s*\{[^}]*#4338ca[^}]*#6d28d9[^}]*#3b0764/);
        // ...mas os arcos brancos repetidos saíram do fundo do chão e da tint.
        const groundBlock = CSS.match(/\.scene-stage\[data-terrain="psychic"\]\s+\.scene-ground-surface\s*\{[^}]*\}/);
        expect(groundBlock).not.toBeNull();
        expect(groundBlock![0]).not.toContain('repeating-radial-gradient');
        expect(groundBlock![0]).not.toContain('255, 255, 255');
        const tintBlock = CSS.match(/\.scene-stage\[data-terrain="psychic"\]\s+\.scene-terrain-tint\s*\{[^}]*\}/);
        expect(tintBlock).not.toBeNull();
        expect(tintBlock![0]).not.toContain('repeating-radial-gradient');
        expect(CSS).not.toMatch(/\.scene-stage\[data-terrain="psychic"\][^{]*\{[^}]*repeating-radial-gradient/);

        expect(waves().length).toBeGreaterThanOrEqual(8);

        const groundLayer = container.querySelector('[data-scene-layer="ground"]')!;
        const pokemonLayer = container.querySelector('[data-scene-layer="pokemon"]')!;
        const effectsLayer = container.querySelector('[data-scene-layer="effects"]')!;
        const hudLayer = container.querySelector('[data-scene-layer="hud"]')!;
        const controlsLayer = container.querySelector('[data-scene-layer="controls"]')!;

        expect(groundLayer.contains(field())).toBe(true);
        for (const wave of waves()) {
            expect(groundLayer.contains(wave)).toBe(true);
            expect(pokemonLayer.contains(wave)).toBe(false);
            expect(effectsLayer.contains(wave)).toBe(false);
            expect(hudLayer.contains(wave)).toBe(false);
            expect(controlsLayer.contains(wave)).toBe(false);
        }
        const layers = Array.from(container.querySelectorAll('[data-scene-layer]'))
            .map(el => el.getAttribute('data-scene-layer'));
        expect(layers).toEqual(['scenery', 'ground', 'pokemon', 'effects', 'hud', 'controls']);
    });

    it('ondas se propagam do centro do terreno e se expandem pelo campo em CSS puro, com tons variados e determinísticos', () => {
        renderScene();
        const list = waves();
        expect(list.length).toBeGreaterThanOrEqual(8);

        const colors = new Set<string>();
        for (const wave of list) {
            expect(wave.className).toContain('animate-psychic-wave');
            // Todas partem do mesmo centro do terreno (50% × 82% do palco).
            expect(wave.style.left).toBe('50%');
            expect(wave.style.top).toBe('82%');
            const duration = parseFloat(wave.style.animationDuration);
            expect(duration).toBeGreaterThanOrEqual(2.5);
            expect(duration).toBeLessThanOrEqual(14);
            const color = wave.style.getPropertyValue('--psychic-wave-color').trim();
            expect(color).not.toBe('');
            colors.add(color);
            // Escala final bem maior que a inicial: a onda se expande pelo campo.
            const start = parseFloat(wave.style.getPropertyValue('--psychic-wave-start'));
            const end = parseFloat(wave.style.getPropertyValue('--psychic-wave-end'));
            expect(Number.isFinite(start)).toBe(true);
            expect(Number.isFinite(end)).toBe(true);
            expect(end).toBeGreaterThan(start * 3);
            expect(end).toBeGreaterThanOrEqual(1.6);
        }
        // Paleta variada de roxos/rosas entre as ondas, sem sorteio em tempo real.
        expect(colors.size).toBeGreaterThanOrEqual(3);
        expect(new Set(list.map(w => w.style.animationDelay)).size).toBe(list.length);
        expect(new Set(list.map(w => w.style.animationDuration)).size).toBe(list.length);

        expect(CSS).toMatch(/\.psychic-terrain-wave[^{]*\{[^}]*pointer-events:\s*none/);
        expect(CSS).toMatch(/\.animate-psychic-wave\s*\{[^}]*animation:[^}]*psychic-wave-expand[^}]*infinite/);
        expect(CSS).toMatch(/@keyframes\s+psychic-wave-expand/);
        const keyframes = CSS.match(/@keyframes\s+psychic-wave-expand\s*\{([\s\S]*?)\n\}/);
        expect(keyframes).not.toBeNull();
        const body = keyframes![1];
        // Nasce transparente no centro, expande (escala guiada pelas variáveis da onda) e some ao fim do ciclo.
        expect((body.match(/opacity:/g) || []).length).toBeGreaterThanOrEqual(3);
        expect(body).toContain('scale(');
        expect(body).toContain('--psychic-wave-end');
        expect(body).toContain('--psychic-wave-start');
        expect(body).toMatch(/0%\s*\{[^}]*opacity:\s*0/);
        expect(body).toMatch(/100%\s*\{[^}]*opacity:\s*0/);
        // Anel oval em torno do centro de propagação, pintado pela cor determinística da onda.
        expect(CSS).toMatch(/\.psychic-terrain-wave[^{]*\{[^}]*border-radius:\s*50%/);
        expect(CSS).toMatch(/--psychic-wave-color/);
        // Tamanho em unidade do contêiner: proporcional entre palco compacto e maximizado.
        expect(CSS).toMatch(/\.psychic-terrain-wave[^{]*\{[^}]*width:\s*[\d.]+cqw/);
    });

    it('é determinístico: duas renderizações produzem o mesmo DOM, sem timers nem sorteio em tempo real', () => {
        renderScene();
        const firstWaves = waves().map(w => w.getAttribute('style'));
        unmount();
        renderScene();
        expect(waves().map(w => w.getAttribute('style'))).toEqual(firstWaves);
        expect(vi.getTimerCount()).toBe(0);

        expect(TERRAIN_SOURCE).not.toBe('');
        expect(TERRAIN_SOURCE).not.toContain('Math.random');
        expect(TERRAIN_SOURCE).not.toMatch(/setTimeout|setInterval/);
    });

    it('não aparece em nenhum outro terreno nem sem terreno', () => {
        for (const terrain of ['none', 'electric', 'grassy', 'misty']) {
            renderScene({ terrain });
            expect(field(), `terreno ${terrain}`).toBeNull();
            expect(waves(), `terreno ${terrain}`).toHaveLength(0);
        }
        expect(vi.getTimerCount()).toBe(0);
    });

    it('não depende de turnos restantes, do clima nem da animação em curso', () => {
        renderScene({ weather: 'rain' });
        const firstWaves = waves().map(w => w.getAttribute('style'));
        renderScene({ weather: 'sun', weatherTurns: 2 });
        expect(waves().map(w => w.getAttribute('style'))).toEqual(firstWaves);
        // Mesmo com ataque em curso, as ondas continuam (são do terreno, não do golpe).
        renderScene({ animationState: { id: 1, type: 'attack' } as BattleAnimationState });
        expect(waves().map(w => w.getAttribute('style'))).toEqual(firstWaves);
        expect(waves().length).toBeGreaterThanOrEqual(8);
    });

    it('movimento reduzido mantém as ondas visíveis e paradas em anéis concêntricos, sem animação nova', () => {
        setReducedMotion(true);
        renderScene();
        expect(vi.getTimerCount()).toBe(0);
        const f = field();
        expect(f).not.toBeNull();
        expect(f?.className).toContain('psychic-terrain-field--static');
        expect(f?.className).toContain('weather--static');
        const list = waves();
        expect(list.length).toBeGreaterThanOrEqual(8);
        const scales = new Set<string>();
        for (const wave of list) {
            expect(wave.className).not.toContain('animate-psychic-wave');
            // Paradas, mas em anéis de tamanhos distintos a partir do centro.
            const transform = wave.style.transform;
            expect(transform).toContain('scale(');
            scales.add(transform);
        }
        expect(scales.size).toBe(list.length);
        expect(CSS).toMatch(/\[data-motion="reduced"\]\s+\.psychic-terrain-field\s+\.psychic-terrain-wave\s*\{[^}]*animation:\s*none/);
        expect(CSS).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    });

    it('permanece apenas com apresentação: não toca motor, PRNG, logs ou replay', () => {
        renderScene();
        expect(TERRAIN_SOURCE).not.toMatch(/REPLAY_ENGINE_REVISION|nextBattleRandom|BattleCoordinator|structuredClone|hashBattleReplayState/);
        expect(container.querySelector('[data-battle-scene]')?.getAttribute('data-terrain')).toBe('psychic');
        expect(vi.getTimerCount()).toBe(0);
    });
});
