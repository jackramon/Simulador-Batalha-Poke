/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleScene } from '../../components/BattleScene';
import {
    SWITCH_ENTER_MS,
    SWITCH_EXIT_MS,
    SWITCH_THROW_MS,
} from '../../components/animations/animationTimeline';
import AudioManager from '../../services/audio/AudioManager';
import type { BattleAnimationState, Pokemon } from '../../types';
import { createMove, createPokemon, createSideHazards } from '../factories';

vi.mock('../../services/audio/AudioManager', () => ({
    default: { playCry: vi.fn() },
}));

/**
 * Regressões UX-12/UX-13:
 * 1) Alternar compacto ↔ maximizado remonta a cena e NÃO pode relançar os Pokémon.
 * 2) Terrestres encostados na sombra, sem flutuação; aéreos elevados com sombra difusa.
 */

const playCry = vi.mocked(AudioManager.playCry);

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

const p1Terrestre = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
    id: 25,
    instanceId: 'p1-inst-25',
    name: 'Pikachu',
    types: ['electric'],
    ability: 'static',
    pixelSpriteUrl: '/sprites/p1.png',
    backSpriteUrl: '/back/p1.png',
    cries: { latest: '/cry-p1.ogg', legacy: '/cry-p1-old.ogg' },
    selectedMove: createMove({ name: 'tackle', damageClass: 'physical', type: 'normal' }),
    ...overrides,
});

const p2Terrestre = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
    id: 39,
    instanceId: 'p2-inst-39',
    name: 'Jigglypuff',
    types: ['normal'],
    ability: 'cute-charm',
    pixelSpriteUrl: '/sprites/p2.png',
    backSpriteUrl: '/back/p2.png',
    cries: { latest: '/cry-p2.ogg', legacy: '/cry-p2-old.ogg' },
    ...overrides,
});

const baseProps = (overrides: Partial<React.ComponentProps<typeof BattleScene>> = {}) => ({
    p1: p1Terrestre(),
    p2: p2Terrestre(),
    weather: 'none',
    terrain: 'none',
    animationState: null as BattleAnimationState | null,
    isMaximized: false,
    onToggleMaximize: vi.fn(),
    team1: [p1Terrestre()],
    team2: [p2Terrestre()],
    p1Hazards: createSideHazards(),
    p2Hazards: createSideHazards(),
    critical: false,
    ...overrides,
});

const advance = async (ms: number) => {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });
};

describe('BattleScene — toggle sem relançamento e apoio no chão', () => {
    let container: HTMLDivElement;
    let root: Root | undefined;

    const mountScene = (props: Partial<React.ComponentProps<typeof BattleScene>> = {}) => {
        const merged = baseProps(props);
        act(() => {
            root = createRoot(container);
            root.render(<BattleScene {...merged} />);
        });
        return merged;
    };

    const rerenderScene = (props: Partial<React.ComponentProps<typeof BattleScene>>) => {
        const merged = baseProps(props);
        act(() => {
            root!.render(<BattleScene {...merged} />);
        });
        return merged;
    };

    const unmountScene = async () => {
        if (root) await act(async () => root!.unmount());
        root = undefined;
    };

    const sprite = (side: 'p1' | 'p2') => container.querySelector(`[data-sprite="${side}"]`);

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        setReducedMotion(false);
        document.body.innerHTML = '';
        container = document.createElement('div');
        document.body.appendChild(container);
    });

    afterEach(async () => {
        await unmountScene();
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
        playCry.mockClear();
    });

    it('remontar a cena com o mesmo Pokémon (toggle) não dispara arremesso, fases nem grito', async () => {
        const p1 = p1Terrestre();
        const p2 = p2Terrestre();

        mountScene({ p1, p2, isMaximized: false });
        // Primeiro frame já no estado estático, sem Pokébola e sem timers de troca.
        expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite('p2')?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite('p1')?.querySelector('img')?.getAttribute('src')).toBe('/back/p1.png');
        expect(sprite('p2')?.querySelector('img')?.getAttribute('src')).toBe('/sprites/p2.png');
        expect(vi.getTimerCount()).toBe(0);

        await advance(SWITCH_THROW_MS + SWITCH_ENTER_MS + 1000);
        expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite('p2')?.getAttribute('data-transition-phase')).toBe('static');
        expect(playCry).not.toHaveBeenCalled();

        // Simula o toggle compacto → maximizado: desmonta e monta uma NOVA instância.
        await unmountScene();
        mountScene({ p1, p2, isMaximized: true });
        expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite('p2')?.getAttribute('data-transition-phase')).toBe('static');
        expect(vi.getTimerCount()).toBe(0);

        await advance(SWITCH_THROW_MS + SWITCH_ENTER_MS + 1000);
        expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite('p2')?.getAttribute('data-transition-phase')).toBe('static');
        expect(playCry).not.toHaveBeenCalled();

        // E de volta ao compacto.
        await unmountScene();
        mountScene({ p1, p2, isMaximized: false });
        expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite('p2')?.getAttribute('data-transition-phase')).toBe('static');
        expect(playCry).not.toHaveBeenCalled();
    });

    it('primeiro envio real continua com throwing → entering → static e grito na entrada', async () => {
        const p1 = p1Terrestre();
        const p2 = p2Terrestre();
        mountScene({ p1: null, p2, team1: [] });

        expect(container.querySelector('[data-pokeball-throw="p1"]')).toBeNull();
        expect(sprite('p1')).toBeNull();
        expect(sprite('p2')?.getAttribute('data-transition-phase')).toBe('static');

        rerenderScene({ p1, p2 });
        expect(container.querySelector('[data-pokeball-throw="p1"]')).toBeTruthy();
        expect(sprite('p1')).toBeNull();

        await advance(SWITCH_THROW_MS + 10);
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('entering');

        await advance(200);
        expect(playCry).toHaveBeenCalledWith('/cry-p1.ogg');

        await advance(SWITCH_ENTER_MS + 50);
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite('p1')?.querySelector('img')?.getAttribute('src')).toBe('/back/p1.png');
    });

    it('envio após desmaio continua com arremesso (sem fase de saída do desmaiado)', async () => {
        const p1Fainted = p1Terrestre({ hp: 0, isFainted: true });
        const p2 = p2Terrestre();
        mountScene({ p1: p1Fainted, p2 });

        expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
        expect(sprite('p1')).toBeNull();

        const reserva = p1Terrestre({
            id: 1,
            instanceId: 'p1-inst-1',
            name: 'Bulbasaur',
            types: ['grass', 'poison'],
            backSpriteUrl: '/back/reserva.png',
            cries: { latest: '/cry-reserva.ogg', legacy: '' },
        });
        rerenderScene({ p1: reserva, p2 });
        expect(container.querySelector('[data-pokeball-throw="p1"]')).toBeTruthy();
        expect(sprite('p1')?.getAttribute('data-transition-phase')).not.toBe('static');

        // O agendamento em cascata (throwing → entering → static) dispara com
        // o relógio já avançado; avança até o término exato da sequência.
        await advance(SWITCH_THROW_MS);
        await advance(SWITCH_ENTER_MS);
        await advance(50);
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite('p1')?.querySelector('img')?.getAttribute('src')).toBe('/back/reserva.png');
    });

    it('troca real em batalha mantém exiting → throwing → entering', async () => {
        const p1 = p1Terrestre();
        const p2 = p2Terrestre();
        mountScene({ p1, p2 });

        const proximo = p1Terrestre({
            id: 1,
            instanceId: 'p1-inst-1',
            name: 'Bulbasaur',
            types: ['grass', 'poison'],
            backSpriteUrl: '/back/proximo.png',
        });
        rerenderScene({ p1: proximo, p2 });
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('exiting');

        await advance(SWITCH_EXIT_MS + 10);
        expect(container.querySelector('[data-pokeball-throw="p1"]')).toBeTruthy();

        await advance(SWITCH_THROW_MS + 10);
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('entering');

        await advance(SWITCH_ENTER_MS + 50);
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
    });

    it('movimento reduzido: remontagem e troca real sem nenhuma animação nem timers', async () => {
        setReducedMotion(true);
        const p1 = p1Terrestre();
        const p2 = p2Terrestre();
        mountScene({ p1, p2 });

        expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite('p2')?.getAttribute('data-transition-phase')).toBe('static');
        expect(vi.getTimerCount()).toBe(0);

        const proximo = p1Terrestre({
            id: 1,
            instanceId: 'p1-inst-1',
            name: 'Bulbasaur',
            types: ['grass', 'poison'],
            backSpriteUrl: '/back/proximo.png',
        });
        rerenderScene({ p1: proximo, p2 });
        expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
        expect(sprite('p1')?.querySelector('img')?.getAttribute('src')).toBe('/back/proximo.png');
        expect(vi.getTimerCount()).toBe(0);
        expect(playCry).not.toHaveBeenCalled();
    });

    it('terrestres: classe de apoio no chão, sem flutuação idle, inclusive atacando', async () => {
        const p1 = p1Terrestre();
        const p2 = p2Terrestre();
        mountScene({ p1, p2, isMaximized: true });

        for (const side of ['p1', 'p2'] as const) {
            const el = sprite(side);
            expect(el?.className).toContain('scene-sprite--grounded');
            expect(el?.className).not.toContain('scene-sprite--aerial');
            expect(el?.className).not.toContain('animate-idle-float');
            expect(el?.getAttribute('data-grounded')).toBe('true');
        }

        // Ataque físico continua animando a partir da base apoiada.
        rerenderScene({
            p1,
            p2,
            isMaximized: true,
            animationState: { id: p1.id, type: 'attack', moveClass: 'physical', moveType: 'normal', moveName: 'tackle' },
        });
        expect(sprite('p1')?.className).toContain('scene-sprite--grounded');
        expect(sprite('p1')?.className).toContain('anim-physical-p1');
        expect(sprite('p1')?.getAttribute('data-animation')).toBe('attack');
    });

    it('Voador e Levitação: elevados, com flutuação idle e sem classe de apoio', () => {
        const voador = p1Terrestre({ types: ['electric', 'flying'], ability: 'static' });
        const levitante = p2Terrestre({ types: ['ghost'], ability: 'levitate' });
        mountScene({ p1: voador, p2: levitante, isMaximized: true });

        const el1 = sprite('p1');
        expect(el1?.className).toContain('scene-sprite--aerial');
        expect(el1?.className).not.toContain('scene-sprite--grounded');
        expect(el1?.className).toContain('animate-idle-float');
        expect(el1?.getAttribute('data-grounded')).toBeNull();

        // Levitação também vale no lado P2 (mesma regra, idle atrasado).
        const el2 = sprite('p2');
        expect(el2?.className).toContain('scene-sprite--aerial');
        expect(el2?.className).not.toContain('scene-sprite--grounded');
        expect(el2?.className).toContain('animate-idle-float-delay');
    });

    it('Elevação (Eelevate) flutua como a Levitação', () => {
        const elevado = p1Terrestre({ types: ['electric'], ability: 'eelevate' });
        mountScene({ p1: elevado, p2: p2Terrestre(), isMaximized: true });

        const el1 = sprite('p1');
        expect(el1?.className).toContain('scene-sprite--aerial');
        expect(el1?.className).not.toContain('scene-sprite--grounded');
        expect(el1?.className).toContain('animate-idle-float');
        expect(el1?.getAttribute('data-grounded')).toBeNull();
    });

    it('voo de golpe em andamento (chargingMove) mantém a classe airborne atual', () => {
        const emVoo = p1Terrestre({ chargingMove: 'fly' });
        mountScene({ p1: emVoo, p2: p2Terrestre(), isMaximized: true });

        const el1 = sprite('p1');
        expect(el1?.className).toContain('scene-sprite--airborne');
        expect(el1?.className).toContain('scene-sprite--aerial');
        expect(el1?.className).not.toContain('scene-sprite--grounded');
    });

    it('terrestre no compacto também fica apoiado e sem flutuação', () => {
        mountScene({ isMaximized: false });
        expect(sprite('p1')?.className).toContain('scene-sprite--grounded');
        expect(sprite('p2')?.className).toContain('scene-sprite--grounded');
        expect(sprite('p1')?.className).not.toContain('animate-idle-float');
        expect(sprite('p2')?.className).not.toContain('animate-idle-float');
    });
});
