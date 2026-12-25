/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleScene } from '../../components/BattleScene';
import { ITEMS_DATA } from '../../data/items';
import { createMove, createPokemon, createSideHazards } from '../factories';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/**
 * HUD maximizada trocada + item equipado visível (hotfix pós-roadmap).
 * No maximizado, o card de cada Pokémon fica no MESMO lado do sprite dele:
 * P1 (sprite à esquerda) → canto superior esquerdo; P2 (sprite à direita) →
 * canto inferior direito. Antes era o inverso (card cruzado em relação ao sprite).
 * happy-dom não calcula layout: a posição é provada pela classe de canto no DOM
 * + pelas regras CSS do arquivo; as caixas reais são provadas no smoke do bundle.
 */

const CSS = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../../components/animations/battleScene.css'),
    'utf-8',
);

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

const SPEED_IV = { hp: 31, attack: 31, defense: 31, specialAttack: 31, specialDefense: 31, speed: 31 };

const p1Base = (overrides: Record<string, unknown> = {}) => createPokemon({
    id: 1,
    name: 'Basculin Listra Azul',
    hp: 153,
    maxHP: 153,
    speedStat: 120,
    ivs: SPEED_IV,
    heldItem: 'leftovers',
    pixelSpriteUrl: '/sprites/p1.png',
    backSpriteUrl: '/back/blue-striped-basculin.png',
    selectedMove: createMove({ name: 'waterfall', damageClass: 'physical', type: 'water' }),
    ...overrides,
} as never);

const p2Base = (overrides: Record<string, unknown> = {}) => createPokemon({
    id: 2,
    name: 'Seaking',
    hp: 67,
    maxHP: 151,
    speedStat: 172,
    ivs: { ...SPEED_IV, hp: 0, attack: 0, defense: 0, specialAttack: 0, specialDefense: 0 },
    heldItem: 'choice-scarf',
    pixelSpriteUrl: '/sprites/seaking.png',
    backSpriteUrl: '/back/p2.png',
    ...overrides,
} as never);

const baseProps = () => ({
    p1: p1Base(),
    p2: p2Base(),
    weather: 'none',
    terrain: 'none',
    animationState: null,
    isMaximized: true,
    onToggleMaximize: vi.fn(),
    team1: [p1Base()],
    team2: [p2Base()],
    p1Hazards: createSideHazards(),
    p2Hazards: createSideHazards(),
    critical: false,
});

const advance = async (ms: number) => {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });
};

const settleScene = async () => {
    await advance(600);
    await advance(600);
    await advance(20);
};

describe('BattleHud maximizada — lados trocados e item equipado', () => {
    let container: HTMLDivElement;
    let root: Root | undefined;

    const renderScene = (props: Partial<React.ComponentProps<typeof BattleScene>> = {}) => {
        const merged = { ...baseProps(), ...props };
        act(() => {
            root = createRoot(container);
            root.render(<BattleScene {...merged} />);
        });
        return merged;
    };

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        setReducedMotion(false);
        document.body.innerHTML = '';
        container = document.createElement('div');
        document.body.appendChild(container);
    });

    afterEach(async () => {
        if (root) await act(async () => root!.unmount());
        root = undefined;
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('no maximizado, o card do P1 fica no canto do sprite dele (superior esquerdo) e o do P2 no inferior direito', async () => {
        renderScene({ isMaximized: true });
        await settleScene();

        const hud1 = container.querySelector('[data-hud="p1"]');
        const hud2 = container.querySelector('[data-hud="p2"]');
        expect(hud1?.querySelector('[data-hud-name]')?.textContent).toContain('Basculin');
        expect(hud2?.querySelector('[data-hud-name]')?.textContent).toContain('Seaking');

        // Contrato de DOM: cada HUD carrega a classe do seu canto no maximizado.
        expect(hud1?.className).toContain('scene-hud--corner-tl');
        expect(hud2?.className).toContain('scene-hud--corner-br');

        // Contrato de CSS: as regras maximizadas ancoram no canto correto e as
        // antigas (card cruzado) não valem mais para o maximizado.
        expect(CSS).toMatch(/\.battle-scene-root--maximized \.scene-hud--p1\s*\{[^}]*top:\s*4%[^}]*left:\s*3%/);
        expect(CSS).toMatch(/\.battle-scene-root--maximized \.scene-hud--p2\s*\{[^}]*bottom:\s*5%[^}]*right:\s*3%/);
        expect(CSS).not.toMatch(/\.scene-hud--p2\s*\{\s*top:\s*4%/);
        expect(CSS).not.toMatch(/\.scene-hud--p1\s*\{\s*bottom:\s*5%/);

        // O botão Minimizar (canto superior direito) não pode ser coberto pelo
        // card do P2: no maximizado ele continua no canto dele.
        expect(CSS).toMatch(/\.scene-btn--minimize\s*\{[^}]*top:\s*2\.5%[^}]*right:\s*2\.5%/);
        const minimize = container.querySelector('[data-scene-btn="minimize"]');
        expect(minimize).toBeTruthy();
    });

    it('exibe o chip do item equipado em cada card, com nome e efeito na tooltip', async () => {
        renderScene({ isMaximized: true });
        await settleScene();

        const hud1 = container.querySelector('[data-hud="p1"]');
        const hud2 = container.querySelector('[data-hud="p2"]');

        const chip1 = hud1?.querySelector<HTMLElement>('[data-hud-item]');
        const chip2 = hud2?.querySelector<HTMLElement>('[data-hud-item]');
        expect(chip1).toBeTruthy();
        expect(chip2).toBeTruthy();

        // Ícone + nome visíveis no card.
        expect(chip1?.textContent).toContain('🎁');
        expect(chip1?.textContent).toContain(ITEMS_DATA.leftovers.name);
        expect(chip2?.textContent).toContain('🎁');
        expect(chip2?.textContent).toContain(ITEMS_DATA['choice-scarf'].name);

        // Tooltip (title) com nome e efeito do item — mesmo padrão dos outros cards.
        expect(chip1?.getAttribute('title')).toContain(ITEMS_DATA.leftovers.name);
        expect(chip1?.getAttribute('title')).toContain(ITEMS_DATA.leftovers.desc);
        expect(chip2?.getAttribute('title')).toContain(ITEMS_DATA['choice-scarf'].name);
        expect(chip2?.getAttribute('title')).toContain(ITEMS_DATA['choice-scarf'].desc);

        // Acessível: foco e nome acessível com o item.
        expect(chip1?.getAttribute('tabindex')).toBe('0');
        expect(chip1?.getAttribute('aria-label')).toContain(ITEMS_DATA.leftovers.name);
        expect(chip2?.getAttribute('aria-label')).toContain(ITEMS_DATA['choice-scarf'].name);
    });

    it('sem item equipado (ou após consumo), nenhum chip aparece no card', async () => {
        renderScene({
            isMaximized: true,
            p1: p1Base({ heldItem: null }),
            p2: p2Base({ heldItem: null }),
            team1: [p1Base({ heldItem: null })],
            team2: [p2Base({ heldItem: null })],
        });
        await settleScene();

        expect(container.querySelector('[data-hud="p1"] [data-hud-item]')).toBeNull();
        expect(container.querySelector('[data-hud="p2"] [data-hud-item]')).toBeNull();
    });

    it('item fora do catálogo exibe o id cru, sem quebrar o card', async () => {
        renderScene({
            isMaximized: true,
            p1: p1Base({ heldItem: 'item-desconhecido-xyz' }),
            team1: [p1Base({ heldItem: 'item-desconhecido-xyz' })],
        });
        await settleScene();

        const chip = container.querySelector<HTMLElement>('[data-hud="p1"] [data-hud-item]');
        expect(chip).toBeTruthy();
        expect(chip?.textContent).toContain('item-desconhecido-xyz');
        expect(chip?.getAttribute('title')).toContain('item-desconhecido-xyz');
    });

    it('no compacto a HUD continua omitida (sem chip duplicado) e o item segue só nos cards abaixo', async () => {
        renderScene({ isMaximized: false });
        await settleScene();

        expect(container.querySelector('[data-hud]')).toBeNull();
        expect(container.querySelector('[data-hud-item]')).toBeNull();
    });
});
