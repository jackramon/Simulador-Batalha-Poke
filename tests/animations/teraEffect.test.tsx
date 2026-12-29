/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BattleScene } from '../../components/BattleScene';
import { PokemonCard } from '../../components/PokemonCard';
import { TeraEffect, getTeraTypeIconUrl, TERA_TYPE_ICON_IDS } from '../../components/animations/TeraEffect';
import { TYPE_COLORS } from '../../data/types';
import { createPokemon, createSideHazards } from '../factories';
import type { Pokemon } from '../../types';

/**
 * Efeito visual da Terastalização sobre o sprite atual (sem sprite Tera pronto):
 * coroa de cristal com ícone do tipo, corpo de cristal recortado pela silhueta,
 * partículas hexagonais, anel na cena e animação de transformação — o MESMO
 * componente `TeraEffect` na cena de batalha e no card, sem tocar selo "Tipo
 * Tera", borda pulsante, regras de batalha, PRNG ou replay.
 */

const CSS = readFileSync(join(process.cwd(), 'components/animations/teraEffect.css'), 'utf-8');
const EFFECT_SOURCE = readFileSync(join(process.cwd(), 'components/animations/TeraEffect.tsx'), 'utf-8');
const SCENE_SOURCE = readFileSync(join(process.cwd(), 'components/BattleScene.tsx'), 'utf-8');
const CARD_SOURCE = readFileSync(join(process.cwd(), 'components/PokemonCard.tsx'), 'utf-8');

const ICON_BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/types/generation-ix/scarlet-violet/Tera';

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

const SPRITE = 'https://sprites.test/25.png';

const teraPokemon = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
    id: 25,
    name: 'Pikachu',
    types: ['electric'],
    spriteUrl: SPRITE,
    backSpriteUrl: '/back/p1.png',
    pixelSpriteUrl: '/sprites/p2.png',
    teraType: 'electric',
    isTerastallized: true,
    ...overrides,
});

describe('efeito Tera reutilizável (TeraEffect)', () => {
    let container: HTMLDivElement;
    let root: Root | undefined;

    const render = (node: React.ReactNode) => {
        act(() => {
            if (!root) root = createRoot(container);
            root.render(<>{node}</>);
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

    it('não renderiza nada quando não está terastalizado ou sem tipo Tera', () => {
        render(<TeraEffect active={false} teraType="fire" spriteUrl={SPRITE} variant="scene" />);
        expect(container.querySelector('[data-tera-effect]')).toBeNull();

        render(<TeraEffect active teraType={undefined} spriteUrl={SPRITE} variant="scene" />);
        expect(container.querySelector('[data-tera-effect]')).toBeNull();

        render(<TeraEffect active={false} teraType="fire" spriteUrl={SPRITE} variant="card" />);
        expect(container.querySelector('[data-tera-effect]')).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('mapeia os 19 tipos para os ícones Tera da PokeAPI (id oficial do tipo)', () => {
        expect(TERA_TYPE_ICON_IDS).toEqual({
            normal: 1, fighting: 2, flying: 3, poison: 4, ground: 5, rock: 6, bug: 7,
            ghost: 8, steel: 9, fire: 10, water: 11, grass: 12, electric: 13, psychic: 14,
            ice: 15, dragon: 16, dark: 17, fairy: 18, stellar: 19,
        });
        expect(getTeraTypeIconUrl('fire')).toBe(`${ICON_BASE}/10.png`);
        expect(getTeraTypeIconUrl('water')).toBe(`${ICON_BASE}/11.png`);
        expect(getTeraTypeIconUrl('electric')).toBe(`${ICON_BASE}/13.png`);
        expect(getTeraTypeIconUrl('stellar')).toBe(`${ICON_BASE}/19.png`);
        expect(getTeraTypeIconUrl('shadow')).toBeNull();
        expect(getTeraTypeIconUrl(undefined)).toBeNull();
        expect(getTeraTypeIconUrl(null)).toBeNull();
    });

    it('cena: coroa SVG na cor do tipo com ícone no centro, cristal pela silhueta, partículas e anel', () => {
        render(<TeraEffect active teraType="electric" spriteUrl={SPRITE} variant="scene" />);

        const fx = container.querySelector('[data-tera-effect]');
        expect(fx).toBeTruthy();
        expect(fx!.getAttribute('data-tera-type')).toBe('electric');
        expect(fx!.getAttribute('data-tera-variant')).toBe('scene');
        expect(fx!.getAttribute('aria-hidden')).toBe('true');

        // coroa de cristal em SVG + ícone Tera do tipo no centro
        const crown = fx!.querySelector('.tera-crown');
        expect(crown).toBeTruthy();
        expect(crown!.querySelector('svg')).toBeTruthy();
        expect(fx!.querySelector('.tera-crown-sway')).toBeTruthy();
        const icon = fx!.querySelector<HTMLImageElement>('.tera-crown-icon');
        expect(icon?.getAttribute('src')).toBe(`${ICON_BASE}/13.png`);
        expect(icon?.getAttribute('alt')).toBe('');

        // corpo de cristal recortado pela silhueta (alfa) do sprite atual
        const crystal = fx!.querySelector<HTMLElement>('.tera-crystal');
        expect(crystal).toBeTruthy();
        expect(crystal!.style.getPropertyValue('--tera-color')).toBe(TYPE_COLORS.electric);
        expect(crystal!.style.getPropertyValue('--tera-sprite')).toContain(SPRITE);
        expect(crystal!.querySelector('.tera-crystal-shine')).toBeTruthy();

        // anel sob o Pokémon só na cena + partículas hexagonais subindo
        expect(fx!.querySelector('.tera-ring')).toBeTruthy();
        const particles = fx!.querySelectorAll('.tera-particle');
        expect(particles.length).toBe(10);
        for (const p of particles) {
            expect(p.getAttribute('aria-hidden')).toBe('true');
            expect((p as HTMLElement).style.getPropertyValue('--tera-particle-left')).not.toBe('');
        }

        expect(CSS).toMatch(/\.tera-crystal\s*\{[^}]*mask-image:\s*var\(--tera-sprite\)/);
        expect(CSS).toMatch(/-webkit-mask-image:\s*var\(--tera-sprite\)/);
        expect(CSS).toMatch(/\.tera-particle\s*\{[^}]*clip-path:\s*polygon\(25% 0/);
        expect(CSS).toMatch(/@keyframes\s+tera-particle-rise/);
        expect(CSS).toMatch(/@keyframes\s+tera-crystal-shift/);
        expect(CSS).toMatch(/@keyframes\s+tera-shine-sweep/);
        expect(CSS).toMatch(/\.tera-ring\s*\{[^}]*border:[^}]*var\(--tera-color\)/);
    });

    it('espelha só o corpo de cristal quando o sprite é espelhado (P1 de costas)', () => {
        render(<TeraEffect active teraType="fire" spriteUrl={SPRITE} variant="scene" mirrored />);
        const crystal = container.querySelector<HTMLElement>('.tera-crystal');
        expect(crystal!.className).toContain('tera-crystal--mirrored');
        // a coroa NÃO é espelhada (o ícone do tipo continua legível)
        expect(container.querySelector('.tera-crown')!.className).not.toContain('mirrored');
        expect(CSS).toMatch(/\.tera-crystal--mirrored\s*\{[^}]*scaleX\(-1\)/);
    });

    it('card: coroa menor dentro do círculo, menos partículas e sem anel', () => {
        render(<TeraEffect active teraType="water" spriteUrl={SPRITE} variant="card" />);
        const fx = container.querySelector('[data-tera-effect]');
        expect(fx!.getAttribute('data-tera-variant')).toBe('card');
        expect(fx!.querySelector('.tera-ring')).toBeNull();
        expect(fx!.querySelectorAll('.tera-particle').length).toBe(5);
        expect(fx!.querySelector('.tera-crown')).toBeTruthy();
        expect(fx!.querySelector<HTMLImageElement>('.tera-crown-icon')?.getAttribute('src')).toBe(`${ICON_BASE}/11.png`);

        // nada vaza do círculo da imagem do card
        expect(CSS).toMatch(/\.tera-effect--card\s*\{[^}]*overflow:\s*hidden[^}]*border-radius:\s*50%/);
        expect(CSS).toMatch(/\.tera-effect--card\s+\.tera-crown\s*\{[^}]*width:\s*34%/);
        expect(CSS).toMatch(/\.tera-effect--scene\s+\.tera-crown\s*\{[^}]*width:\s*46%/);
    });

    it('stellar: coroa branca com detalhes arco-íris e gradiente arco-íris no corpo', () => {
        render(<TeraEffect active teraType="stellar" spriteUrl={SPRITE} variant="scene" />);
        const fx = container.querySelector('[data-tera-effect]');
        expect(fx!.className).toContain('tera-effect--stellar');
        expect(fx!.querySelector('.tera-crown--stellar')).toBeTruthy();
        expect(fx!.querySelector('.tera-crystal')!.className).toContain('tera-crystal--stellar');
        expect(fx!.querySelector<HTMLImageElement>('.tera-crown-icon')?.getAttribute('src')).toBe(`${ICON_BASE}/19.png`);

        expect(CSS).toMatch(/\.tera-crown--stellar[^{]*\{[^}]*#fff/);
        expect(CSS).toMatch(/\.tera-crystal--stellar\s*\{[^}]*linear-gradient\(90deg,\s*#f87171,\s*#fb923c,\s*#facc15,\s*#4ade80,\s*#38bdf8,\s*#a78bfa/);
    });

    it('partículas são determinísticas (mesmo DOM em duas renderizações, sem Math.random)', () => {
        render(<TeraEffect active teraType="grass" spriteUrl={SPRITE} variant="scene" />);
        const first = container.querySelector('[data-tera-effect]')!.innerHTML;
        unmount();
        render(<TeraEffect active teraType="grass" spriteUrl={SPRITE} variant="scene" />);
        const second = container.querySelector('[data-tera-effect]')!.innerHTML;
        expect(second).toBe(first);
        expect(EFFECT_SOURCE).not.toContain('Math.random');
        expect(EFFECT_SOURCE).not.toMatch(/setInterval/);
    });

    it('transformação: flash + cristais subindo + coroa caindo com quique ao virar terastalizado', () => {
        render(<TeraEffect active={false} teraType="fire" spriteUrl={SPRITE} variant="scene" />);
        expect(container.querySelector('[data-tera-effect]')).toBeNull();

        render(<TeraEffect active teraType="fire" spriteUrl={SPRITE} variant="scene" />);
        const fx = container.querySelector('[data-tera-effect]');
        expect(fx).toBeTruthy();
        expect(fx!.getAttribute('data-tera-transforming')).toBe('true');
        expect(fx!.querySelector('.tera-flash')).toBeTruthy();
        expect(fx!.querySelectorAll('.tera-rise-shard').length).toBe(3);

        expect(CSS).toMatch(/@keyframes\s+tera-flash/);
        expect(CSS).toMatch(/@keyframes\s+tera-rise/);
        expect(CSS).toMatch(/@keyframes\s+tera-crown-drop/);
        expect(CSS).toMatch(/\.tera-effect--transforming\s+\.tera-crown-sway\s*\{[^}]*tera-crown-drop/);
        expect(CSS).toMatch(/\.tera-effect--transforming\s+\.tera-crystal\s*\{[^}]*tera-rise/);

        // a classe de transformação sai sozinha ao fim da animação, sem resíduo
        act(() => { vi.advanceTimersByTime(1200); });
        expect(container.querySelector('[data-tera-effect]')!.getAttribute('data-tera-transforming')).toBe('false');
        expect(vi.getTimerCount()).toBe(0);
    });

    it('montar já terastalizado (restauração/remontagem) NÃO repete a animação de transformação', () => {
        render(<TeraEffect active teraType="fire" spriteUrl={SPRITE} variant="scene" />);
        const fx = container.querySelector('[data-tera-effect]');
        expect(fx!.getAttribute('data-tera-transforming')).toBe('false');
        expect(vi.getTimerCount()).toBe(0);
    });

    it('prefers-reduced-motion: sem transformação, sem timers e CSS desativa as animações', () => {
        setReducedMotion(true);
        render(<TeraEffect active={false} teraType="fire" spriteUrl={SPRITE} variant="card" />);
        render(<TeraEffect active teraType="fire" spriteUrl={SPRITE} variant="card" />);
        const fx = container.querySelector('[data-tera-effect]');
        expect(fx).toBeTruthy();
        expect(fx!.className).toContain('tera-effect--static');
        expect(fx!.getAttribute('data-tera-transforming')).toBe('false');
        expect(vi.getTimerCount()).toBe(0);

        expect(CSS).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
        expect(CSS).toMatch(/\.tera-effect--static[^{]*\{[^}]*animation:\s*none/);
    });

    it('nunca bloqueia clique: pointer-events none em toda a árvore do efeito', () => {
        render(<TeraEffect active teraType="dragon" spriteUrl={SPRITE} variant="scene" />);
        expect(CSS).toMatch(/\.tera-effect\s*\{[^}]*pointer-events:\s*none/);
        expect(CSS).toMatch(/\.tera-effect--card\s*\{[^}]*pointer-events:\s*none/);
    });
});

describe('efeito Tera aplicado nos dois lugares ao mesmo tempo', () => {
    let container: HTMLDivElement;
    let root: Root | undefined;

    const unmount = () => {
        if (root) {
            act(() => root!.unmount());
            root = undefined;
        }
    };

    const sceneProps = (p2: Pokemon) => ({
        p1: teraPokemon({ id: 1, name: 'Bulbasaur', isTerastallized: false, teraType: 'grass', backSpriteUrl: '/back/p1.png', pixelSpriteUrl: '/sprites/p1.png' }),
        p2,
        weather: 'none',
        terrain: 'none',
        animationState: null,
        isMaximized: true,
        onToggleMaximize: vi.fn(),
        team1: [teraPokemon({ id: 1 })],
        team2: [p2],
        p1Hazards: createSideHazards(),
        p2Hazards: createSideHazards(),
        critical: false,
    });

    const renderBoth = (pokemon: Pokemon) => {
        act(() => {
            if (!root) root = createRoot(container);
            root.render(
                <>
                    <BattleScene {...sceneProps(pokemon)} />
                    <PokemonCard pokemon={pokemon} isPlayer={false} weather="none" team={[pokemon]} showTeraType />
                </>,
            );
        });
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

    it('mesmo componente na cena (P2) e no centro do card, com o sprite original intacto por baixo', () => {
        renderBoth(teraPokemon({ teraType: 'fire', pixelSpriteUrl: '/sprites/p2-fire.png', spriteUrl: '/sprites/fire-card.png' }));

        const effects = container.querySelectorAll('[data-tera-effect]');
        expect(effects.length).toBe(2);

        // cena: dentro do sprite P2, cristal recortado pelo pixelSpriteUrl usado na cena
        const sceneSprite = container.querySelector('[data-sprite="p2"]');
        expect(sceneSprite).toBeTruthy();
        const sceneFx = sceneSprite!.querySelector('[data-tera-effect]');
        expect(sceneFx!.getAttribute('data-tera-variant')).toBe('scene');
        expect(sceneFx!.querySelector<HTMLElement>('.tera-crystal')!.style.getPropertyValue('--tera-sprite')).toContain('/sprites/p2-fire.png');
        expect(sceneFx!.querySelector('.tera-ring')).toBeTruthy();
        // a imagem original continua a mesma (animada/shiny/de costas não são trocadas)
        expect(sceneSprite!.querySelector<HTMLImageElement>('img')?.getAttribute('src')).toBe('/sprites/p2-fire.png');
        // saturação/contraste leves + sombra na cor Tera sobre o sprite da cena
        expect(sceneSprite!.querySelector<HTMLImageElement>('img')!.style.filter).toContain('saturate(1.12)');
        expect(sceneSprite!.querySelector<HTMLImageElement>('img')!.style.filter).toContain(TYPE_COLORS.fire);

        // card: dentro do círculo central, cristal pelo spriteUrl do card, sem anel
        const cardFx = container.querySelectorAll('[data-tera-effect]')[1];
        expect(cardFx.getAttribute('data-tera-variant')).toBe('card');
        expect(cardFx.querySelector<HTMLElement>('.tera-crystal')!.style.getPropertyValue('--tera-sprite')).toContain('/sprites/fire-card.png');
        expect(cardFx.querySelector('.tera-ring')).toBeNull();
        const cardImg = [...container.querySelectorAll<HTMLImageElement>('.pokemon-card img')]
            .find((img) => img.getAttribute('src') === '/sprites/fire-card.png');
        expect(cardImg).toBeTruthy();
        expect(cardImg!.style.filter).toContain('saturate(1.12)');
        expect(cardImg!.style.filter).toContain(TYPE_COLORS.fire);

        // selo "Tipo Tera" e borda pulsante continuam como estavam
        expect(container.querySelector('.pokemon-card')!.textContent).toContain('Tipo Tera: Fogo');
        expect(container.querySelector('.tera-border-pulse')).toBeTruthy();

        // wiring: os dois consumidores importam o MESMO componente
        expect(SCENE_SOURCE).toContain("from './animations/TeraEffect'");
        expect(CARD_SOURCE).toContain("from './animations/TeraEffect'");
    });

    it('sem terastalizar, nenhum dos dois lugares mostra o efeito (e o selo continua)', () => {
        renderBoth(teraPokemon({ isTerastallized: false, teraType: 'fire' }));
        expect(container.querySelectorAll('[data-tera-effect]').length).toBe(0);
        expect(container.querySelector('.pokemon-card')!.textContent).toContain('Tipo Tera: Fogo');
        expect(container.querySelector('.tera-border-pulse')).toBeNull();
    });

    it('a transformação dispara nos dois lugares no mesmo commit', () => {
        renderBoth(teraPokemon({ isTerastallized: false, teraType: 'electric' }));
        expect(container.querySelectorAll('[data-tera-effect]').length).toBe(0);

        renderBoth(teraPokemon({ isTerastallized: true, teraType: 'electric' }));

        const effects = container.querySelectorAll('[data-tera-effect]');
        expect(effects.length).toBe(2);
        for (const fx of effects) {
            expect(fx.getAttribute('data-tera-transforming')).toBe('true');
            expect(fx.querySelector('.tera-flash')).toBeTruthy();
            expect(fx.querySelector('.tera-crown')).toBeTruthy();
        }
        act(() => { vi.advanceTimersByTime(1200); });
        for (const fx of container.querySelectorAll('[data-tera-effect]')) {
            expect(fx.getAttribute('data-tera-transforming')).toBe('false');
        }
        expect(vi.getTimerCount()).toBe(0);
    });
});
