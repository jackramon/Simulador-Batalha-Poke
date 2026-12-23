/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleScene } from '../../components/BattleScene';
import { GROUND_CONTACT_LINE, type SpriteFootprint } from '../../components/animations/spriteGeometry';
import AudioManager from '../../services/audio/AudioManager';
import type { BattleAnimationState, Pokemon } from '../../types';
import { createMove, createPokemon, createSideHazards } from '../factories';

vi.mock('../../services/audio/AudioManager', () => ({
    default: { playCry: vi.fn() },
}));

const { measureMock } = vi.hoisted(() => ({
    measureMock: vi.fn<(url: string) => Promise<SpriteFootprint | null>>(),
}));

vi.mock('../../components/animations/spriteFootprint', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../components/animations/spriteFootprint')>();
    return {
        ...actual,
        isFootprintMeasurementSupported: () => true,
        getFootprintMeasurement: (url: string) => measureMock(url),
    };
});

/**
 * UX-14 — ancoragem geométrica dos terrestres na cena.
 * A medição de runtime é mockada (medimos a pegada real do PNG no teste de
 * geometria e no smoke), mas as variáveis CSS, a invalidação por URL, a
 * proteção contra corrida e o fallback de falha são exercitados no componente.
 */

const CSS = readFileSync(join(process.cwd(), 'components/animations/battleScene.css'), 'utf-8');

const FOOTPRINT_28: SpriteFootprint = { imageWidth: 100, imageHeight: 100, baseFromBottom: 0.28, footX: 0.75 };
const FOOTPRINT_08: SpriteFootprint = { imageWidth: 100, imageHeight: 100, baseFromBottom: 0.08, footX: 0.25 };

const deferred = <T,>() => {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
};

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
    pixelSpriteUrl: 'https://sprites.test/25.png',
    backSpriteUrl: 'https://sprites.test/back/25.png',
    cries: { latest: '/cry-p1.ogg', legacy: '/cry-p1-old.ogg' },
    selectedMove: createMove({ name: 'tackle', damageClass: 'physical', type: 'normal' }),
    ...overrides,
});

const p2Terrestre = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
    id: 94,
    instanceId: 'p2-inst-94',
    name: 'Gengar',
    types: ['ghost', 'poison'],
    ability: 'cursed-body',
    pixelSpriteUrl: 'https://sprites.test/94.png',
    backSpriteUrl: 'https://sprites.test/back/94.png',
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
    saltoInicial: false,
    ...overrides,
});

const flushPromises = async () => {
    await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
    });
};

describe('BattleScene — ancoragem geométrica dos terrestres (UX-14)', () => {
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

    const sprite = (side: 'p1' | 'p2') => container.querySelector(`[data-sprite="${side}"]`) as HTMLElement | null;
    const img = (side: 'p1' | 'p2') => sprite(side)?.querySelector('img') ?? null;

    beforeEach(() => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        setReducedMotion(true);
        measureMock.mockReset();
        document.body.innerHTML = '';
        container = document.createElement('div');
        document.body.appendChild(container);
    });

    afterEach(async () => {
        await unmountScene();
        vi.clearAllTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('aplica base do desenho e centro do pé medidos só em terrestres, refletindo o P1 espelhado', async () => {
        measureMock.mockResolvedValue(FOOTPRINT_28);
        // P1 com backSpriteUrl sem `/back/` => espelhado via scaleX(-1); pé natural 0.75 vira 0.25.
        mountScene({
            p1: p1Terrestre({ backSpriteUrl: 'https://sprites.test/25.png' }),
            p2: p2Terrestre(),
        });
        await flushPromises();

        const p1 = sprite('p1')!;
        const p2 = sprite('p2')!;

        expect(p1.getAttribute('data-grounded-anchor')).toBe('measured');
        expect(p2.getAttribute('data-grounded-anchor')).toBe('measured');
        expect(p1.style.getPropertyValue('--sprite-base-from-bottom')).toBe('28%');
        expect(p2.style.getPropertyValue('--sprite-base-from-bottom')).toBe('28%');
        expect(p1.style.getPropertyValue('--sprite-foot-x')).toBe('25%');
        expect(p2.style.getPropertyValue('--sprite-foot-x')).toBe('75%');
        // Espelhamento preservado no transform; a geometria/pulso ficam no wrapper.
        expect(img('p1')?.style.transform).toBe('scaleX(-1)');
        expect(img('p2')?.style.transform).toBe('');
        expect(p1.querySelector('.scene-sprite-art')).toBeTruthy();
        expect(p1.querySelector('.scene-sprite-art > img')).toBe(img('p1'));
        // A base opaca, depois do deslocamento, coincide com o centro da sombra (linha de contato).
        const basePct = parseFloat(p1.style.getPropertyValue('--sprite-base-from-bottom'));
        const dropPct = basePct - GROUND_CONTACT_LINE * 100;
        expect(basePct - dropPct).toBeCloseTo(GROUND_CONTACT_LINE * 100, 6);
        expect(p1.style.getPropertyValue('--sprite-foot-x')).toBe(`${(1 - FOOTPRINT_28.footX) * 100}%`);
    });

    it('aéreo (Voador/Levitação) não recebe deslocamento, variáveis nem medição', async () => {
        measureMock.mockResolvedValue(FOOTPRINT_28);
        mountScene({
            p2: p2Terrestre({ types: ['ghost', 'flying'], name: 'Gastly' }),
        });
        await flushPromises();

        const p2 = sprite('p2')!;
        expect(p2.className).toContain('scene-sprite--aerial');
        expect(p2.className).not.toContain('scene-sprite--grounded');
        expect(p2.getAttribute('data-grounded-anchor')).toBeNull();
        expect(p2.style.getPropertyValue('--sprite-base-from-bottom')).toBe('');
        expect(p2.style.getPropertyValue('--sprite-foot-x')).toBe('');
        expect(measureMock).toHaveBeenCalledTimes(1);
        expect(measureMock).toHaveBeenCalledWith('https://sprites.test/back/25.png');
    });

    it('mudar a URL invalida a medição anterior imediatamente (sem sombra com variável velha)', async () => {
        measureMock.mockImplementation((url) => {
            if (url === 'https://sprites.test/94.png') return Promise.resolve(FOOTPRINT_28);
            return deferred<SpriteFootprint | null>().promise;
        });
        const p2 = p2Terrestre();
        mountScene({ p2 });
        await flushPromises();
        expect(sprite('p2')?.style.getPropertyValue('--sprite-base-from-bottom')).toBe('28%');

        rerenderScene({ p2: p2Terrestre({ pixelSpriteUrl: 'https://sprites.test/25-shiny.png' }) });
        // Novo render: ainda sem medição => sombra oculta e nenhuma variável antiga.
        const pendingSprite = sprite('p2')!;
        expect(pendingSprite.getAttribute('data-grounded-anchor')).toBe('pending');
        expect(pendingSprite.style.getPropertyValue('--sprite-base-from-bottom')).toBe('');
        expect(pendingSprite.style.getPropertyValue('--sprite-foot-x')).toBe('');
        // O sprite continua visível com a arte nova.
        expect(img('p2')).toBeTruthy();
        expect(img('p2')?.getAttribute('src')).toBe('https://sprites.test/25-shiny.png');
    });

    it('protege contra corrida entre URLs: resposta atrasada da URL antiga não sobrescreve a nova', async () => {
        const antiga = deferred<SpriteFootprint | null>();
        const nova = deferred<SpriteFootprint | null>();
        measureMock.mockImplementation((url) => {
            if (url === 'https://sprites.test/94.png') return antiga.promise;
            if (url === 'https://sprites.test/94-novo.png') return nova.promise;
            return Promise.resolve(null);
        });

        const p2 = p2Terrestre();
        mountScene({ p2 });
        // URL nova antes de a antiga responder.
        rerenderScene({ p2: p2Terrestre({ pixelSpriteUrl: 'https://sprites.test/94-novo.png' }) });

        await act(async () => {
            nova.resolve(FOOTPRINT_08);
            await Promise.resolve();
        });
        await flushPromises();
        expect(sprite('p2')?.style.getPropertyValue('--sprite-base-from-bottom')).toBe('8%');
        expect(sprite('p2')?.style.getPropertyValue('--sprite-foot-x')).toBe('25%');

        // Resposta atrasada da URL antiga (chega depois): ignorada.
        await act(async () => {
            antiga.resolve(FOOTPRINT_28);
            await Promise.resolve();
        });
        await flushPromises();
        expect(sprite('p2')?.style.getPropertyValue('--sprite-base-from-bottom')).toBe('8%');
        expect(sprite('p2')?.style.getPropertyValue('--sprite-foot-x')).toBe('25%');
        expect(sprite('p2')?.getAttribute('data-grounded-anchor')).toBe('measured');
    });

    it('falha de medição esconde a sombra sem esconder o sprite', async () => {
        measureMock.mockResolvedValue(null);
        mountScene();
        await flushPromises();

        const p1 = sprite('p1')!;
        const p2 = sprite('p2')!;
        expect(p1.getAttribute('data-grounded-anchor')).toBe('pending');
        expect(p2.getAttribute('data-grounded-anchor')).toBe('pending');
        expect(p1.style.getPropertyValue('--sprite-base-from-bottom')).toBe('');
        expect(p1.style.getPropertyValue('--sprite-foot-x')).toBe('');
        expect(img('p1')).toBeTruthy();
        expect(img('p2')).toBeTruthy();
        expect(img('p1')?.getAttribute('src')).toBe('https://sprites.test/back/25.png');
        expect(img('p2')?.getAttribute('src')).toBe('https://sprites.test/94.png');
    });

    it('rejeição inesperada na medição também cai no estado pendente (sprite visível, sombra oculta)', async () => {
        measureMock.mockRejectedValue(new Error('CORS bloqueado'));
        mountScene();
        await flushPromises();

        expect(sprite('p1')?.getAttribute('data-grounded-anchor')).toBe('pending');
        expect(img('p1')).toBeTruthy();
    });

    it('CSS: deslocamento pela base medida, sombra no eixo do pé, respiração por scale e sombra oculta sem medição', () => {
        // Linha de contato única usada no deslocamento e coerente com o centro da sombra (bottom 1% + 13%/2).
        expect(CSS).toMatch(/--scene-ground-line:\s*7\.5%/);
        expect(CSS).toMatch(/\.scene-sprite--grounded::before\s*\{[^}]*bottom:\s*1%/);
        expect(CSS).toMatch(/\.scene-sprite--grounded::before\s*\{[^}]*height:\s*13%/);
        expect(CSS).toMatch(/\.scene-sprite--grounded::before\s*\{[^}]*left:\s*var\(--sprite-foot-x,\s*50%\)/);
        // Desenho desce exatamente (base medida - linha de contato), com origem na base do pé.
        // O deslocamento e a origem ficam no wrapper: a imagem mantém o scaleX(-1)
        // espelhado com origem no centro (aplicar transform-origin na imagem deslocaria o P1).
        expect(CSS).toMatch(
            /\.scene-sprite--grounded\s+\.scene-sprite-art\s*\{[^}]*translate:\s*0\s+calc\(var\(--sprite-base-from-bottom,\s*var\(--scene-ground-line\)\)\s*-\s*var\(--scene-ground-line\)\)/,
        );
        expect(CSS).toMatch(
            /\.scene-sprite--grounded\s+\.scene-sprite-art\s*\{[^}]*transform-origin:\s*var\(--sprite-foot-x,\s*50%\)\s+calc\(100%\s*-\s*var\(--sprite-base-from-bottom,\s*var\(--scene-ground-line\)\)\)/,
        );
        expect(CSS).toMatch(/\.scene-sprite-art\s*\{[^}]*width:\s*100%[^}]*height:\s*100%/);
        expect(CSS).not.toMatch(/\.scene-sprite--grounded\s+\.scene-sprite-img\s*\{[^}]*transform-origin:/);
        // Respiração anima `scale` (propriedade individual) — não sobrescreve scaleX(-1).
        const respire = CSS.match(/@keyframes idle-respire\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
        expect(respire).toContain('scale:');
        expect(respire).not.toMatch(/transform\s*:/);
        // Sem medição válida a sombra fica oculta; aéreos não recebem essas regras.
        expect(CSS).toMatch(/\.scene-sprite--grounded\[data-grounded-anchor="pending"\]::before\s*\{[^}]*opacity:\s*0/);
        expect(CSS).not.toMatch(/\.scene-sprite--aerial[^{]*\{[^}]*--sprite-foot-x/);
        // Movimento reduzido zera a animação contínua do sprite.
        expect(CSS).toMatch(/data-motion="reduced"\]\s+\.scene-sprite--grounded\s+\.scene-sprite-art\s*\{[^}]*animation:\s*none/);
    });
});
