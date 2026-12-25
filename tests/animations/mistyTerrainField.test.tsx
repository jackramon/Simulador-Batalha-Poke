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
 * RED — Campo de Névoa Mística animado na cena de batalha.
 * O chão rosado atual permanece; sobre ele, fiapos de névoa rosada
 * determinísticos (xorshift32 local, CSS puro) se deslocam pelo campo
 * durante toda a duração do terreno, atrás dos Pokémon (camada `ground`).
 * Só apresentação: nenhum toque no motor, na IA, no PRNG da batalha, nos
 * logs ou no replay.
 */

const CSS = readFileSync(join(process.cwd(), 'components/animations/battleScene.css'), 'utf-8');
const TERRAIN_SOURCE_PATH = join(process.cwd(), 'components/animations/MistyTerrainField.tsx');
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
    terrain: 'misty',
    animationState: null as BattleAnimationState | null,
    isMaximized: true,
    onToggleMaximize: vi.fn(),
    team1: [p1Base()],
    team2: [p2Base()],
    p1Hazards: createSideHazards(),
    p2Hazards: createSideHazards(),
    critical: false,
});

describe('Campo de Névoa Mística com névoa rosada animada na cena de batalha', () => {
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

    const field = () => container.querySelector<HTMLElement>('[data-misty-terrain-field]');
    const wisps = () => Array.from(container.querySelectorAll<HTMLElement>('.misty-terrain-wisp'));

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

    it('mantém o chão rosado atual e adiciona a névoa rosada sobre ele', () => {
        renderScene();
        expect(field()).not.toBeNull();
        // O gradiente rosado do chão continua sendo a base do terreno.
        expect(CSS).toMatch(/\.scene-stage\[data-terrain="misty"\]\s+\.scene-ground-surface\s*\{[^}]*#f9a8d4[^}]*#f472b6[^}]*#be185d/);
        expect(CSS).toMatch(/\.scene-stage\[data-terrain="misty"\]\s+\.scene-terrain-tint\s*\{[^}]*rgba\(244,\s*114,\s*182/);
        // A névoa é rosada no mesmo tom do terreno.
        expect(CSS).toMatch(/\.misty-terrain-wisp\s*\{[^}]*radial-gradient\([^}]*rgba\(249,\s*168,\s*212/);
        expect(CSS).toMatch(/\.misty-terrain-wisp\s*\{[^}]*rgba\(244,\s*114,\s*182/);
        expect(CSS).toMatch(/\.misty-terrain-wisp\s*\{[^}]*border-radius:\s*50%/);
        expect(CSS).toMatch(/\.misty-terrain-wisp\s*\{[^}]*pointer-events:\s*none/);
        // Tamanhos proporcionais ao palco (percentual/cqw), nunca px fixo de geometria.
        expect(CSS).toMatch(/\.misty-terrain-wisp\s*\{[^}]*aspect-ratio:/);
    });

    it('exibe fiapos de névoa determinísticos se deslocando pelo campo durante o terreno', () => {
        renderScene();
        const list = wisps();
        expect(list.length).toBeGreaterThanOrEqual(10);
        expect(field()?.className).toContain('misty-terrain-field');
        expect(field()?.className).not.toContain('misty-terrain-field--static');

        for (const wisp of list) {
            expect(wisp.className).toContain('animate-mist-drift');
            // Cada fiapo nasce sobre a faixa do chão/horizonte e deriva pelo campo.
            const left = parseFloat(wisp.style.left);
            const top = parseFloat(wisp.style.top);
            expect(left).toBeGreaterThanOrEqual(0);
            expect(left).toBeLessThanOrEqual(100);
            expect(top).toBeGreaterThanOrEqual(45);
            expect(top).toBeLessThanOrEqual(95);
            const travelX = parseFloat(wisp.style.getPropertyValue('--mist-travel-x'));
            expect(Number.isFinite(travelX)).toBe(true);
            // Deriva no sentido do vento (para a direita) por trecho mensurável.
            expect(travelX).toBeGreaterThan(8);
            expect(wisp.style.getPropertyValue('--mist-travel-x')).toContain('cqw');
            const duration = parseFloat(wisp.style.animationDuration);
            expect(duration).toBeGreaterThanOrEqual(10);
            expect(duration).toBeLessThanOrEqual(40);
            const peak = parseFloat(wisp.style.getPropertyValue('--mist-peak'));
            expect(Number.isFinite(peak)).toBe(true);
            expect(peak).toBeGreaterThan(0);
            expect(peak).toBeLessThanOrEqual(0.8);
            const width = parseFloat(wisp.style.width);
            expect(width).toBeGreaterThanOrEqual(15);
            expect(width).toBeLessThanOrEqual(45);
        }
        // Posições, atrasos e durações variados, sem colisão por sorteio puro.
        expect(new Set(list.map(w => w.style.animationDelay)).size).toBe(list.length);
        expect(new Set(list.map(w => w.style.left + '|' + w.style.top)).size).toBe(list.length);
        expect(new Set(list.map(w => w.style.animationDuration)).size).toBeGreaterThan(3);

        expect(CSS).toMatch(/@keyframes\s+mist-drift/);
        expect(CSS).toMatch(/\.animate-mist-drift\s*\{[^}]*animation:[^}]*mist-drift[^}]*linear[^}]*infinite/);
        const keyframesMatch = CSS.match(/@keyframes\s+mist-drift\s*\{([\s\S]*?)\n\}/);
        expect(keyframesMatch).not.toBeNull();
        const body = keyframesMatch![1];
        expect((body.match(/opacity:/g) || []).length).toBeGreaterThanOrEqual(3);
        expect(body).toContain('--mist-travel-x');
        expect(body).toContain('--mist-travel-y');
        expect(body).toContain('--mist-peak');
    });

    it('é determinístico: duas renderizações produzem o mesmo DOM, sem timers nem sorteio em tempo real', () => {
        renderScene();
        const firstWisps = wisps().map(w => w.getAttribute('style'));
        unmount();
        renderScene();
        expect(wisps().map(w => w.getAttribute('style'))).toEqual(firstWisps);
        expect(vi.getTimerCount()).toBe(0);

        expect(TERRAIN_SOURCE).not.toBe('');
        expect(TERRAIN_SOURCE).not.toContain('Math.random');
        expect(TERRAIN_SOURCE).not.toMatch(/setTimeout|setInterval/);
    });

    it('mantém a névoa na camada do chão, atrás dos Pokémon e da HUD, com ordem de camadas intacta', () => {
        renderScene();
        const layers = Array.from(container.querySelectorAll('[data-scene-layer]'))
            .map(el => el.getAttribute('data-scene-layer'));
        expect(layers).toEqual(['scenery', 'ground', 'pokemon', 'effects', 'hud', 'controls']);

        const groundLayer = container.querySelector('[data-scene-layer="ground"]')!;
        const pokemonLayer = container.querySelector('[data-scene-layer="pokemon"]')!;
        const hudLayer = container.querySelector('[data-scene-layer="hud"]')!;
        expect(groundLayer.contains(field())).toBe(true);
        for (const wisp of wisps()) {
            expect(groundLayer.contains(wisp)).toBe(true);
            expect(pokemonLayer.contains(wisp)).toBe(false);
            expect(hudLayer.contains(wisp)).toBe(false);
        }
        // A névoa fica sobre a superfície rosada do chão (depois dela no DOM).
        const surface = container.querySelector('.scene-ground-surface')!;
        expect(field()).not.toBeNull();
        expect(surface.compareDocumentPosition(field()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(CSS).toMatch(/\.scene-ground\s*\{[^}]*overflow:\s*hidden/);
    });

    it('não aparece em nenhum outro terreno nem sem terreno', () => {
        for (const terrain of ['none', 'grassy', 'electric', 'psychic']) {
            renderScene({ terrain });
            expect(field(), `terreno ${terrain}`).toBeNull();
            expect(wisps(), `terreno ${terrain}`).toHaveLength(0);
        }
        expect(vi.getTimerCount()).toBe(0);
    });

    it('não depende de turnos restantes nem do clima (só da presença do terreno de névoa)', () => {
        renderScene({ weather: 'rain' });
        const first = wisps().map(w => w.getAttribute('style'));
        renderScene({ weather: 'sun' });
        expect(wisps().map(w => w.getAttribute('style'))).toEqual(first);
        // Mesmo com ataque em curso, a névoa continua (é do campo, não do golpe).
        renderScene({ animationState: { id: 1, type: 'attack' } as BattleAnimationState });
        expect(wisps().map(w => w.getAttribute('style'))).toEqual(first);
        expect(wisps().length).toBeGreaterThanOrEqual(10);
    });

    it('movimento reduzido mantém a névoa visível e parada, sem animação nova', () => {
        setReducedMotion(true);
        renderScene();
        expect(vi.getTimerCount()).toBe(0);
        const f = field();
        expect(f).not.toBeNull();
        expect(f?.className).toContain('misty-terrain-field--static');
        expect(f?.className).toContain('weather--static');
        const list = wisps();
        expect(list.length).toBeGreaterThanOrEqual(10);
        for (const wisp of list) {
            expect(wisp.className).not.toContain('animate-mist-drift');
        }
        expect(CSS).toMatch(/\[data-motion="reduced"\]\s+\.misty-terrain-field\s+\.misty-terrain-wisp\s*\{[^}]*animation:\s*none/);
        expect(CSS).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    });

    it('permanece apenas com apresentação: não toca motor, PRNG, logs ou replay', () => {
        renderScene();
        expect(TERRAIN_SOURCE).not.toMatch(/REPLAY_ENGINE_REVISION|nextBattleRandom|BattleCoordinator|structuredClone|hashBattleReplayState/);
        expect(container.querySelector('[data-battle-scene]')?.getAttribute('data-terrain')).toBe('misty');
        expect(vi.getTimerCount()).toBe(0);
    });
});
