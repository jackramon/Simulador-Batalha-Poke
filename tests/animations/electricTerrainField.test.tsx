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
 * RED — Campo Elétrico animado na cena de batalha.
 * O quadriculado amarelo plano sai do fundo do chão e vira um plano inclinado
 * em perspectiva (rotateX com ponto de fuga), mantendo as cores amarelas
 * atuais; pequenos arcos voltaicos determinísticos (xorshift32 local, CSS
 * puro) crepitam e se deslocam pelo campo durante toda a duração do terreno,
 * atrás dos Pokémon (camada `ground`). Só apresentação: nenhum toque no
 * motor, na IA, no PRNG da batalha, nos logs ou no replay.
 */

const CSS = readFileSync(join(process.cwd(), 'components/animations/battleScene.css'), 'utf-8');
const TERRAIN_SOURCE_PATH = join(process.cwd(), 'components/animations/ElectricTerrainField.tsx');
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
    name: 'Pikachu',
    types: ['electric'],
    pixelSpriteUrl: '/sprites/p1.png',
    backSpriteUrl: '/back/p1.png',
    selectedMove: createMove({ name: 'tackle', damageClass: 'physical', type: 'normal' }),
});

const p2Base = () => createPokemon({
    id: 2,
    name: 'Charizard',
    types: ['fire', 'flying'],
    pixelSpriteUrl: '/sprites/p2.png',
    backSpriteUrl: '/back/p2.png',
});

const baseProps = () => ({
    p1: p1Base(),
    p2: p2Base(),
    weather: 'none',
    weatherTurns: undefined,
    terrain: 'electric',
    animationState: null as BattleAnimationState | null,
    isMaximized: true,
    onToggleMaximize: vi.fn(),
    team1: [p1Base()],
    team2: [p2Base()],
    p1Hazards: createSideHazards(),
    p2Hazards: createSideHazards(),
    critical: false,
});

describe('Campo Elétrico com grade em perspectiva e arcos voltaicos na cena de batalha', () => {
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

    const plane = () => container.querySelector<HTMLElement>('[data-electric-terrain-plane]');
    const field = () => container.querySelector<HTMLElement>('[data-electric-terrain-field]');
    const arcs = () => Array.from(container.querySelectorAll<HTMLElement>('.electric-terrain-arc'));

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

    it('inclina o quadriculado amarelo em perspectiva 3D, mantendo as cores atuais', () => {
        renderScene();
        const p = plane();
        expect(p).not.toBeNull();
        // Plano próprio dentro da camada do chão, atrás da superfície amarela.
        const groundLayer = container.querySelector('[data-scene-layer="ground"]')!;
        const surface = container.querySelector('.scene-ground-surface')!;
        expect(groundLayer.contains(p)).toBe(true);
        expect(groundLayer.contains(surface)).toBe(true);
        expect(p!.compareDocumentPosition(surface) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();

        // O pai do plano define a perspectiva do palco.
        const parent = p!.parentElement;
        expect(parent?.className).toContain('electric-terrain-perspective');
        expect(parent?.className).toContain('electric-terrain-perspective--tilted');

        // Inclinação real no CSS: rotateX com ponto de fuga e grade convergindo.
        // Perspective e pitches em unidades do contêiner (cqw): o tamanho da célula
        // é proporcional ao palco e NÃO encolhe ao maximizar a janela.
        expect(CSS).toMatch(/\.electric-terrain-plane\s*\{[^}]*transform:[^}]*rotateX\(/);
        expect(CSS).toMatch(/\.electric-terrain-perspective\s*\{[^}]*perspective:\s*[\d.]+cqw/);
        expect(CSS).toMatch(/\.electric-terrain-plane\s*\{[^}]*repeating-linear-gradient\(90deg[^}]*cqw/);
        expect(CSS).toMatch(/\.electric-terrain-plane\s*\{[^}]*repeating-linear-gradient\(0deg[^}]*cqw/);
        expect(CSS).toMatch(/\.electric-terrain-plane\s*\{[^}]*pointer-events:\s*none/);
        // O amarelo atual (fundo do chão) é preservado; a grade saiu do fundo.
        expect(CSS).toMatch(/\.scene-stage\[data-terrain="electric"\]\s+\.scene-ground-surface\s*\{[^}]*#fde047[^}]*#facc15[^}]*#a16207/);
        expect(CSS).not.toMatch(/\.scene-stage\[data-terrain="electric"\]\s+\.scene-ground-surface\s*\{[^}]*repeating-linear-gradient/);
        // O quadriculado é estático: nenhuma animação no plano e nenhum keyframe dele.
        expect(CSS).not.toMatch(/\.electric-terrain-plane\s*\{[^}]*animation:/);
        expect(CSS).not.toMatch(/@keyframes\s+electric-grid-slide/);
        // Linha da grade marrom atual preservada no plano inclinado.
        expect(CSS).toMatch(/rgba\(120,\s*53,\s*15,\s*0\.18\)/);
    });

    it('exibe arcos voltaicos determinísticos se deslocando pelo campo durante o terreno', () => {
        renderScene();
        const list = arcs();
        expect(list.length).toBeGreaterThanOrEqual(8);
        expect(field()).not.toBeNull();
        expect(field()?.className).toContain('electric-terrain-field');
        expect(field()?.className).not.toContain('electric-terrain-field--static');

        for (const arc of list) {
            expect(arc.className).toContain('animate-electric-arc');
            // Cada arco nasce numa célula da faixa do chão e viaja pelo campo.
            const left = parseFloat(arc.style.left);
            const top = parseFloat(arc.style.top);
            expect(left).toBeGreaterThanOrEqual(0);
            expect(left).toBeLessThanOrEqual(100);
            expect(top).toBeGreaterThanOrEqual(55);
            expect(top).toBeLessThanOrEqual(100);
            const travelX = parseFloat(arc.style.getPropertyValue('--arc-travel-x'));
            const travelY = parseFloat(arc.style.getPropertyValue('--arc-travel-y'));
            expect(Number.isFinite(travelX)).toBe(true);
            expect(Number.isFinite(travelY)).toBe(true);
            expect(Math.abs(travelX) > 4 || Math.abs(travelY) > 4).toBe(true);
            const duration = parseFloat(arc.style.animationDuration);
            expect(duration).toBeGreaterThanOrEqual(1.2);
            expect(duration).toBeLessThanOrEqual(5);
            expect(parseFloat(arc.style.opacity)).toBeGreaterThan(0);
            expect(parseFloat(arc.style.opacity)).toBeLessThanOrEqual(1);
            // O arco é um traço fino com ramificação, desenhado pelo CSS/SVG da folha.
            expect(arc.querySelector('svg')).not.toBeNull();
        }
        // Posições e um golpe de vista variados, sem colunas repetidas por sorteio puro.
        expect(new Set(list.map(a => a.style.animationDelay)).size).toBe(list.length);
        expect(new Set(list.map(a => a.style.left + '|' + a.style.top)).size).toBe(list.length);
        expect(new Set(list.map(a => a.style.animationDuration)).size).toBeGreaterThan(3);

        expect(CSS).toMatch(/@keyframes\s+electric-arc-crackle/);
        expect(CSS).toMatch(/\.animate-electric-arc\s*\{[^}]*animation:[^}]*electric-arc-crackle[^}]*linear[^}]*infinite/);
        expect(CSS).toMatch(/\.electric-terrain-arc\s*\{[^}]*pointer-events:\s*none/);
        expect(CSS).toMatch(/\.electric-terrain-arc\s+svg\s*\{[^}]*stroke:/);
        // Crepitação: flicker de opacidade/transforma em vários marcos do keyframe.
        const keyframesMatch = CSS.match(/@keyframes\s+electric-arc-crackle\s*\{([\s\S]*?)\n\}/);
        expect(keyframesMatch).not.toBeNull();
        const body = keyframesMatch![1];
        expect((body.match(/opacity:/g) || []).length).toBeGreaterThanOrEqual(3);
        expect(body).toContain('--arc-travel-x');
        expect(body).toContain('--arc-travel-y');
    });

    it('é determinístico: duas renderizações produzem o mesmo DOM, sem timers nem sorteio em tempo real', () => {
        renderScene();
        const firstField = field()?.getAttribute('style');
        const firstArcs = arcs().map(a => a.getAttribute('style'));
        const firstPlane = plane()?.getAttribute('style');
        unmount();
        renderScene();
        expect(field()?.getAttribute('style')).toBe(firstField);
        expect(arcs().map(a => a.getAttribute('style'))).toEqual(firstArcs);
        expect(plane()?.getAttribute('style')).toBe(firstPlane);
        expect(vi.getTimerCount()).toBe(0);

        expect(TERRAIN_SOURCE).not.toBe('');
        expect(TERRAIN_SOURCE).not.toContain('Math.random');
        expect(TERRAIN_SOURCE).not.toMatch(/setTimeout|setInterval/);
    });

    it('mantém arcos e plano na camada do chão, atrás dos Pokémon e da HUD, com ordem de camadas intacta', () => {
        renderScene();
        const layers = Array.from(container.querySelectorAll('[data-scene-layer]'))
            .map(el => el.getAttribute('data-scene-layer'));
        expect(layers).toEqual(['scenery', 'ground', 'pokemon', 'effects', 'hud', 'controls']);

        const groundLayer = container.querySelector('[data-scene-layer="ground"]')!;
        const pokemonLayer = container.querySelector('[data-scene-layer="pokemon"]')!;
        const hudLayer = container.querySelector('[data-scene-layer="hud"]')!;
        const perspective = container.querySelector('.electric-terrain-perspective')!;
        expect(groundLayer.contains(perspective)).toBe(true);
        expect(groundLayer.contains(field())).toBe(true);
        for (const arc of arcs()) {
            expect(groundLayer.contains(arc)).toBe(true);
            expect(pokemonLayer.contains(arc)).toBe(false);
            expect(hudLayer.contains(arc)).toBe(false);
        }
        expect(plane()).not.toBeNull();
        expect(pokemonLayer.contains(plane())).toBe(false);
        expect(hudLayer.contains(plane())).toBe(false);
        expect(CSS).toMatch(/\.scene-ground\s*\{[^}]*overflow:\s*hidden/);
    });

    it('não aparece em nenhum outro terreno nem sem terreno', () => {
        for (const terrain of ['none', 'grassy', 'misty', 'psychic']) {
            renderScene({ terrain });
            expect(plane(), `terreno ${terrain}`).toBeNull();
            expect(field(), `terreno ${terrain}`).toBeNull();
            expect(arcs(), `terreno ${terrain}`).toHaveLength(0);
            expect(container.querySelector('.electric-terrain-perspective'), `terreno ${terrain}`).toBeNull();
        }
        expect(vi.getTimerCount()).toBe(0);
    });

    it('não depende de turnos restantes nem do clima (só da presença do terreno elétrico)', () => {
        renderScene({ weather: 'rain' });
        const first = arcs().map(a => a.getAttribute('style'));
        const firstPlane = plane()?.getAttribute('style');
        renderScene({ weather: 'sun' });
        expect(arcs().map(a => a.getAttribute('style'))).toEqual(first);
        expect(plane()?.getAttribute('style')).toBe(firstPlane);
        // Mesmo com ataque em curso, os arcos continuam (são do campo, não do golpe).
        renderScene({ animationState: { id: 1, type: 'attack' } as BattleAnimationState });
        expect(arcs().map(a => a.getAttribute('style'))).toEqual(first);
        expect(arcs().length).toBeGreaterThanOrEqual(8);
    });

    it('movimento reduzido mantém o campo visível e parado, sem animação nova', () => {
        setReducedMotion(true);
        renderScene();
        expect(vi.getTimerCount()).toBe(0);
        const f = field();
        expect(f).not.toBeNull();
        expect(f?.className).toContain('electric-terrain-field--static');
        expect(f?.className).toContain('weather--static');
        const list = arcs();
        expect(list.length).toBeGreaterThanOrEqual(8);
        for (const arc of list) {
            expect(arc.className).not.toContain('animate-electric-arc');
        }
        // O plano inclinado continua presente (a inclinação é geometria, não movimento).
        expect(plane()).not.toBeNull();
        expect(container.querySelector('.electric-terrain-perspective')?.className).toContain('electric-terrain-perspective--tilted');
        // O quadriculado é estático por construção (não há animação a congelar);
        // o que para em movimento reduzido são os arcos — `weather--static`,
        // `data-motion="reduced"` e a media query, sem nenhuma classe de animação.
        expect(CSS).not.toMatch(/\.electric-terrain-plane\s*\{[^}]*animation:/);
        expect(CSS).toMatch(/\[data-motion="reduced"\]\s+\.electric-terrain-field/);
        expect(CSS).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    });

    it('permanece apenas com apresentação: não toca motor, PRNG, logs ou replay', () => {
        renderScene();
        expect(TERRAIN_SOURCE).not.toMatch(/REPLAY_ENGINE_REVISION|nextBattleRandom|BattleCoordinator|structuredClone|hashBattleReplayState/);
        expect(container.querySelector('[data-battle-scene]')?.getAttribute('data-terrain')).toBe('electric');
        expect(vi.getTimerCount()).toBe(0);
    });
});
