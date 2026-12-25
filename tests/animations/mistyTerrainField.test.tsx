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
 * RED — Campo de Névoa Mística reforçado na cena de batalha.
 * O chão rosado original permanece, mas a primeira versão da névoa
 * (14 fiapos claros atrás dos Pokémon) era quase imperceptível.
 * Agora: (1) bancada — mais fiapos, maiores, espalhados por todo o palco
 * e num rosa mais escuro/saturado, sobre o chão; (2) frontal — fiapos
 * suaves em `effects` NA FRENTE dos Pokémon, com opacidade baixa para
 * não esconder os sprites, atrás da HUD/controles e atrás dos efeitos
 * de golpe (a névoa é do campo, não disputa o impacto).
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

describe('Campo de Névoa Mística reforçado na cena de batalha', () => {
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
    const frontier = () => container.querySelector<HTMLElement>('[data-misty-terrain-frontier]');
    const wisps = () => Array.from(container.querySelectorAll<HTMLElement>('.misty-terrain-wisp:not(.misty-terrain-wisp--front)'));
    const frontWisps = () => Array.from(container.querySelectorAll<HTMLElement>('.misty-terrain-wisp--front'));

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

    it('mantém o chão rosado original e escurece a névoa (rosa mais saturado, não pastel)', () => {
        renderScene();
        expect(field()).not.toBeNull();
        // O gradiente rosado do chão continua sendo a base do terreno.
        expect(CSS).toMatch(/\.scene-stage\[data-terrain="misty"\]\s+\.scene-ground-surface\s*\{[^}]*#f9a8d4[^}]*#f472b6[^}]*#be185d/);
        expect(CSS).toMatch(/\.scene-stage\[data-terrain="misty"\]\s+\.scene-terrain-tint\s*\{[^}]*rgba\(244,\s*114,\s*182/);
        // A névoa usa rosa escuro/saturado (deep pink) predominante — o pastel
        // claro da primeira versão foi removido como cor principal.
        expect(CSS).toMatch(/\.misty-terrain-wisp\s*\{[^}]*radial-gradient\([^}]*rgba\(219,\s*39,\s*119/);
        expect(CSS).toMatch(/\.misty-terrain-wisp\s*\{[^}]*rgba\(236,\s*72,\s*153/);
        expect(CSS).not.toMatch(/\.misty-terrain-wisp\s*\{[^}]*radial-gradient\(ellipse at center,\s*rgba\(249,\s*168,\s*212/);
        expect(CSS).toMatch(/\.misty-terrain-wisp\s*\{[^}]*border-radius:\s*50%/);
        expect(CSS).toMatch(/\.misty-terrain-wisp\s*\{[^}]*pointer-events:\s*none/);
        // Tamanhos proporcionais ao palco (percentual/cqw), nunca px fixo de geometria.
        expect(CSS).toMatch(/\.misty-terrain-wisp\s*\{[^}]*aspect-ratio:/);
    });

    it('aumenta e espalha a bancada: mais fiapos, maiores e por todo o palco', () => {
        renderScene();
        const list = wisps();
        // Bancada: no mínimo o dobro da primeira versão (14).
        expect(list.length).toBeGreaterThanOrEqual(28);
        expect(field()?.className).toContain('misty-terrain-field');
        expect(field()?.className).not.toContain('misty-terrain-field--static');

        const tops: number[] = [];
        const widths: number[] = [];
        for (const wisp of list) {
            expect(wisp.className).toContain('animate-mist-drift');
            const left = parseFloat(wisp.style.left);
            const top = parseFloat(wisp.style.top);
            tops.push(top);
            expect(left).toBeGreaterThanOrEqual(0);
            expect(left).toBeLessThanOrEqual(100);
            // Espalhados por todo o palco — antes só top 45–95 (chão/horizonte).
            expect(top).toBeGreaterThanOrEqual(20);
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
            expect(peak).toBeLessThanOrEqual(0.9);
            const width = parseFloat(wisp.style.width);
            widths.push(width);
            // Maiores que a primeira versão (18–42%): piso acima de 25%.
            expect(width).toBeGreaterThanOrEqual(25);
            expect(width).toBeLessThanOrEqual(60);
        }
        // Cobertura real do palco: do alto do campo ao chão, e larguras variadas.
        expect(Math.min(...tops)).toBeLessThanOrEqual(30);
        expect(Math.max(...tops)).toBeGreaterThanOrEqual(85);
        expect(new Set(widths).size).toBeGreaterThan(5);
        // Posições, atrasos e durações variados, sem colisão por sorteio puro.
        expect(new Set(list.map(w => w.style.animationDelay)).size).toBe(list.length);
        expect(new Set(list.map(w => w.style.left + '|' + w.style.top + '|' + w.style.width)).size).toBe(list.length);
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

    it('adiciona a camada frontal na frente dos Pokémon, suave e atrás dos efeitos de golpe', () => {
        renderScene();
        const f = frontier();
        expect(f).not.toBeNull();
        expect(f?.className).toContain('misty-terrain-frontier');
        expect(f?.className).not.toContain('misty-terrain-frontier--static');

        const list = frontWisps();
        expect(list.length).toBeGreaterThanOrEqual(10);

        const groundLayer = container.querySelector('[data-scene-layer="ground"]')!;
        const pokemonLayer = container.querySelector('[data-scene-layer="pokemon"]')!;
        const effectsLayer = container.querySelector('[data-scene-layer="effects"]')!;
        const hudLayer = container.querySelector('[data-scene-layer="hud"]')!;
        const controlsLayer = container.querySelector('[data-scene-layer="controls"]')!;

        // Na FRENTE dos Pokémon (dentro de effects), atrás de HUD/controles.
        expect(effectsLayer.contains(f)).toBe(true);
        for (const wisp of list) {
            expect(effectsLayer.contains(wisp)).toBe(true);
            expect(pokemonLayer.contains(wisp)).toBe(false);
            expect(hudLayer.contains(wisp)).toBe(false);
            expect(controlsLayer.contains(wisp)).toBe(false);
            expect(wisp.className).toContain('animate-mist-drift-front');
            // Suave: pico baixo via --mist-peak-front (nunca esconde o sprite),
            // sempre confiando também no teto do CSS.
            const peak = parseFloat(wisp.style.getPropertyValue('--mist-peak-front'));
            expect(Number.isFinite(peak)).toBe(true);
            expect(peak).toBeGreaterThan(0);
            expect(peak).toBeLessThanOrEqual(0.3);
            const travelX = parseFloat(wisp.style.getPropertyValue('--mist-travel-x'));
            expect(travelX).toBeGreaterThan(6);
            const width = parseFloat(wisp.style.width);
            expect(width).toBeGreaterThanOrEqual(22);
            expect(width).toBeLessThanOrEqual(55);
            const top = parseFloat(wisp.style.top);
            expect(top).toBeGreaterThanOrEqual(25);
            expect(top).toBeLessThanOrEqual(92);
        }
        expect(new Set(list.map(w => w.style.animationDelay)).size).toBe(list.length);
        expect(new Set(list.map(w => w.style.left + '|' + w.style.top)).size).toBe(list.length);

        // Bancada continua em ground, atrás dos Pokémon.
        expect(groundLayer.contains(field())).toBe(true);
        for (const wisp of wisps()) {
            expect(groundLayer.contains(wisp)).toBe(true);
            expect(pokemonLayer.contains(wisp)).toBe(false);
        }

        // Ordem de camadas intacta e DOM: frontal antes dos efeitos de golpe.
        const layers = Array.from(container.querySelectorAll('[data-scene-layer]'))
            .map(el => el.getAttribute('data-scene-layer'));
        expect(layers).toEqual(['scenery', 'ground', 'pokemon', 'effects', 'hud', 'controls']);
        const weatherForeground = effectsLayer.querySelector('.weather-foreground');
        if (weatherForeground && weatherForeground !== f) {
            expect(weatherForeground.compareDocumentPosition(f!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        }
        // A névoa frontal não fica dentro dos anchors de efeito de golpe.
        expect(f?.querySelector('[data-attack-effect], .attack-effect, .impact-anchor')).toBeNull();

        // CSS: keyframe frontal próprio, com teto de opacidade no pico.
        expect(CSS).toMatch(/@keyframes\s+mist-drift-front/);
        expect(CSS).toMatch(/\.animate-mist-drift-front\s*\{[^}]*animation:[^}]*mist-drift-front[^}]*linear[^}]*infinite/);
        const frontKeyframes = CSS.match(/@keyframes\s+mist-drift-front\s*\{([\s\S]*?)\n\}/);
        expect(frontKeyframes).not.toBeNull();
        const body = frontKeyframes![1];
        expect((body.match(/opacity:/g) || []).length).toBeGreaterThanOrEqual(3);
        expect(body).toContain('--mist-peak-front');
        // Teto computável de opacidade do pico frontal (opacity * var + min).
        expect(body).toMatch(/min\(\s*0\.3[^)]*\)/);
    });

    it('é determinístico: duas renderizações produzem o mesmo DOM, sem timers nem sorteio em tempo real', () => {
        renderScene();
        const firstWisps = wisps().map(w => w.getAttribute('style'));
        const firstFront = frontWisps().map(w => w.getAttribute('style'));
        unmount();
        renderScene();
        expect(wisps().map(w => w.getAttribute('style'))).toEqual(firstWisps);
        expect(frontWisps().map(w => w.getAttribute('style'))).toEqual(firstFront);
        expect(vi.getTimerCount()).toBe(0);

        expect(TERRAIN_SOURCE).not.toBe('');
        expect(TERRAIN_SOURCE).not.toContain('Math.random');
        expect(TERRAIN_SOURCE).not.toMatch(/setTimeout|setInterval/);
    });

    it('não aparece em nenhum outro terreno nem sem terreno', () => {
        for (const terrain of ['none', 'grassy', 'electric', 'psychic']) {
            renderScene({ terrain });
            expect(field(), `terreno ${terrain}`).toBeNull();
            expect(frontier(), `terreno ${terrain}`).toBeNull();
            expect(wisps(), `terreno ${terrain}`).toHaveLength(0);
            expect(frontWisps(), `terreno ${terrain}`).toHaveLength(0);
        }
        expect(vi.getTimerCount()).toBe(0);
    });

    it('não depende de turnos restantes, do clima nem da animação em curso', () => {
        renderScene({ weather: 'rain' });
        const first = wisps().map(w => w.getAttribute('style'));
        const firstFront = frontWisps().map(w => w.getAttribute('style'));
        renderScene({ weather: 'sun' });
        expect(wisps().map(w => w.getAttribute('style'))).toEqual(first);
        expect(frontWisps().map(w => w.getAttribute('style'))).toEqual(firstFront);
        // Mesmo com ataque em curso, a névoa continua (é do campo, não do golpe).
        renderScene({ animationState: { id: 1, type: 'attack' } as BattleAnimationState });
        expect(wisps().map(w => w.getAttribute('style'))).toEqual(first);
        expect(frontWisps().map(w => w.getAttribute('style'))).toEqual(firstFront);
        expect(wisps().length).toBeGreaterThanOrEqual(28);
        expect(frontWisps().length).toBeGreaterThanOrEqual(10);
    });

    it('movimento reduzido mantém a névoa visível e parada nas duas camadas, sem animação nova', () => {
        setReducedMotion(true);
        renderScene();
        expect(vi.getTimerCount()).toBe(0);
        const f = field();
        expect(f).not.toBeNull();
        expect(f?.className).toContain('misty-terrain-field--static');
        expect(f?.className).toContain('weather--static');
        const fr = frontier();
        expect(fr).not.toBeNull();
        expect(fr?.className).toContain('misty-terrain-frontier--static');
        const list = wisps();
        expect(list.length).toBeGreaterThanOrEqual(28);
        for (const wisp of list) {
            expect(wisp.className).not.toContain('animate-mist-drift');
        }
        const front = frontWisps();
        expect(front.length).toBeGreaterThanOrEqual(10);
        for (const wisp of front) {
            expect(wisp.className).not.toContain('animate-mist-drift-front');
        }
        expect(CSS).toMatch(/\[data-motion="reduced"\]\s+\.misty-terrain-field\s+\.misty-terrain-wisp\s*\{[^}]*opacity:\s*0\.85/);
        expect(CSS).toMatch(/\[data-motion="reduced"\]\s+\.misty-terrain-frontier\s+\.misty-terrain-wisp--front\s*\{[^}]*opacity:\s*0\.35/);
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
