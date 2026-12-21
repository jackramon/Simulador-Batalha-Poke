/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleScene } from '../../components/BattleScene';
import { AnimatedHealthBar } from '../../components/animations/HealthBar';
import {
    FAINT_MS,
    HP_ANIM_MS,
    HP_DROP_DELAY_MS,
    HP_GHOST_DELAY_MS,
    HP_GHOST_MS,
    SWITCH_ENTER_MS,
    SWITCH_EXIT_MS,
    SWITCH_THROW_MS,
} from '../../components/animations/animationTimeline';
import type { BattleAnimationState } from '../../types';
import { createMove, createPokemon, createSideHazards } from '../factories';

/**
 * RED — redesign visual da cena de batalha (hotfix UX-07).
 * happy-dom não calcula layout: aqui se prova contrato de DOM/camadas/estado
 * (ordem de camadas, fases, atributos, ausência de timers). Métricas de
 * bounding box e overflow 360 px são verificadas no smoke do bundle real.
 */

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

const p1Base = () => createPokemon({
    id: 1,
    name: 'Pikachu',
    hp: 100,
    maxHP: 100,
    speedStat: 90,
    pixelSpriteUrl: '/sprites/p1.png',
    backSpriteUrl: '/back/p1.png',
    statusEffects: { burn: { turns: 3 } },
    selectedMove: createMove({ name: 'tackle', damageClass: 'physical', type: 'normal' }),
});

const p2Base = () => createPokemon({
    id: 2,
    name: 'Charizard',
    hp: 150,
    maxHP: 200,
    speedStat: 100,
    pixelSpriteUrl: '/sprites/p2.png',
    backSpriteUrl: '/back/p2.png',
});

const baseProps = () => ({
    p1: p1Base(),
    p2: p2Base(),
    weather: 'none',
    terrain: 'none',
    animationState: null as BattleAnimationState | null,
    isMaximized: false,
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

/** Conclui arremesso + entrada da montagem inicial (efeitos React entre timers). */
const settleScene = async () => {
    await advance(SWITCH_THROW_MS + 10);
    await advance(SWITCH_ENTER_MS + 10);
    await advance(20);
};

describe('BattleScene — redesign visual', () => {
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

    const rerenderScene = (props: Partial<React.ComponentProps<typeof BattleScene>>) => {
        const merged = { ...baseProps(), ...props };
        act(() => {
            root!.render(<BattleScene {...merged} />);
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

    it('renderiza palco 16/9 responsivo e preserva a ordem mínima de camadas', () => {
        renderScene();
        const stage = container.querySelector('[data-battle-scene]');
        expect(stage).toBeTruthy();
        expect(stage?.getAttribute('data-maximized')).toBe('false');
        expect(stage?.getAttribute('data-weather')).toBe('none');
        expect(stage?.getAttribute('data-terrain')).toBe('none');
        expect(stage?.getAttribute('data-motion')).toBe('full');

        const layers = Array.from(container.querySelectorAll('[data-scene-layer]')).map(el => el.getAttribute('data-scene-layer'));
        expect(layers).toEqual(['scenery', 'ground', 'pokemon', 'effects', 'hud', 'controls']);

        const indexOf = (layer: string) => layers.indexOf(layer);
        expect(indexOf('scenery')).toBeLessThan(indexOf('ground'));
        expect(indexOf('ground')).toBeLessThan(indexOf('pokemon'));
        expect(indexOf('pokemon')).toBeLessThan(indexOf('effects'));
        expect(indexOf('effects')).toBeLessThan(indexOf('hud'));
        expect(indexOf('hud')).toBeLessThan(indexOf('controls'));
    });

    it('maximizar e minimizar continuam funcionando com botões acessíveis na camada de controles', () => {
        const onToggleMaximize = vi.fn();
        renderScene({ onToggleMaximize, isMaximized: false });
        const maximize = container.querySelector<HTMLButtonElement>('[data-scene-btn="maximize"]');
        expect(maximize?.getAttribute('aria-label')).toBe('Ampliar cena de batalha');
        expect(maximize?.closest('[data-scene-layer="controls"]')).toBeTruthy();
        act(() => maximize!.click());
        expect(onToggleMaximize).toHaveBeenCalledTimes(1);

        root!.unmount();
        root = undefined;
        renderScene({ onToggleMaximize, isMaximized: true });
        const minimize = container.querySelector<HTMLButtonElement>('[data-scene-btn="minimize"]');
        expect(minimize?.getAttribute('aria-label')).toBe('Minimizar cena de batalha');
        expect(container.querySelector('[data-battle-scene]')?.getAttribute('data-maximized')).toBe('true');
        expect(container.querySelector('[data-battle-scene]')?.className).toContain('scene-stage--maximized');
        act(() => minimize!.click());
        expect(onToggleMaximize).toHaveBeenCalledTimes(2);
    });

    it('modo maximizado exibe sprites e HUD integrada com status e time após a entrada', async () => {
        renderScene({ isMaximized: true });
        await settleScene();

        const sprite1 = container.querySelector('[data-sprite="p1"]');
        const sprite2 = container.querySelector('[data-sprite="p2"]');
        expect(sprite1?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite2?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite1?.querySelector('img')?.getAttribute('src')).toBe('/back/p1.png');
        expect(sprite2?.querySelector('img')?.getAttribute('src')).toBe('/sprites/p2.png');

        const hud1 = container.querySelector('[data-hud="p1"]');
        const hud2 = container.querySelector('[data-hud="p2"]');
        expect(hud1).toBeTruthy();
        expect(hud2).toBeTruthy();
        expect(hud1?.querySelector('[data-hud-name]')?.textContent).toContain('Pikachu');
        expect(hud2?.querySelector('[data-hud-name]')?.textContent).toContain('Charizard');
        expect(hud1?.querySelector('[data-status-icon="burn"]')).toBeTruthy();
        expect(hud1?.querySelector('[data-hud-speed]')?.textContent).toContain('Vel');
        expect(hud1?.querySelectorAll('[data-team-dot]').length).toBeGreaterThan(0);
    });

    it('modo compacto omite a HUD, mantém sprites e botões, sem overflow horizontal', async () => {
        renderScene();
        await settleScene();

        const stage = container.querySelector('[data-battle-scene]');
        expect(stage?.getAttribute('data-maximized')).toBe('false');
        expect(stage?.className).toContain('scene-stage--compact');

        const rootEl = container.querySelector('[data-battle-scene]')!.closest('.battle-scene-root');
        expect(rootEl?.className).toContain('battle-scene-root--compact');

        // HUD omitida no compacto — os cards abaixo já exibem HP, status, nome, nível, velocidade e time
        expect(container.querySelector('[data-hud]')).toBeNull();
        const hudLayer = container.querySelector('[data-scene-layer="hud"]');
        expect(hudLayer).toBeTruthy();
        expect(hudLayer?.getAttribute('aria-hidden')).toBe('true');

        // sprites, efeitos, clima e controles continuam visíveis
        expect(container.querySelector('[data-sprite="p1"]')).toBeTruthy();
        expect(container.querySelector('[data-sprite="p2"]')).toBeTruthy();
        expect(container.querySelector('[data-scene-layer="effects"]')).toBeTruthy();
        expect(container.querySelector('[data-scene-layer="scenery"]')).toBeTruthy();
        const maximize = container.querySelector('[data-scene-btn="maximize"]');
        expect(maximize).toBeTruthy();
        expect(maximize?.getAttribute('aria-label')).toBe('Ampliar cena de batalha');
    });

    it('modo compacto mantém feedback visual de ataque (projétil especial) mesmo sem HUD', async () => {
        const fireMove = createMove({ name: 'flamethrower', damageClass: 'special', type: 'fire' });
        renderScene({
            p1: { ...p1Base(), selectedMove: fireMove },
            animationState: { id: 1, type: 'attack', moveClass: 'special', moveType: 'fire', moveName: 'flamethrower' },
        });
        await settleScene();
        rerenderScene({
            p1: { ...p1Base(), selectedMove: fireMove },
            animationState: { id: 1, type: 'attack', moveClass: 'special', moveType: 'fire', moveName: 'flamethrower' },
        });

        expect(container.querySelector('[data-hud]')).toBeNull();
        const projectile = container.querySelector('[data-attack-effect]');
        expect(projectile?.getAttribute('data-attack-effect')).toBe('projectile');
        expect(projectile?.getAttribute('data-move-type')).toBe('fire');
    });

    it('consumo do estado crítico: impacto maior, tom quente e selo CRÍTICO', async () => {
        renderScene({ animationState: { id: 2, type: 'damage', critical: true, moveType: 'fire' }, critical: true });
        await settleScene();
        // reaplica o estado de dano após a montagem para capturar o impacto
        rerenderScene({ animationState: { id: 2, type: 'damage', critical: true, moveType: 'fire' }, critical: true });

        const impact = container.querySelector('[data-impact-effect]');
        expect(impact?.getAttribute('data-critical')).toBe('true');
        expect(impact?.textContent).toContain('CRÍTICO');
        expect(impact?.closest('[data-scene-layer="effects"]')).toBeTruthy();
        expect(container.querySelector('[data-damage-flash]')?.getAttribute('data-critical')).toBe('true');
        expect(container.querySelector('[data-sprite="p2"]')?.getAttribute('data-animation')).toBe('damage');
        expect(container.querySelector('[data-sprite="p2"]')?.className).toContain('anim-damage-crit');
    });

    it('acerto normal usa impacto sem selo crítico', async () => {
        renderScene({ animationState: { id: 2, type: 'damage' } });
        await settleScene();
        rerenderScene({ animationState: { id: 2, type: 'damage' } });

        const impact = container.querySelector('[data-impact-effect]');
        expect(impact?.getAttribute('data-critical')).toBe('false');
        expect(impact?.textContent).not.toContain('CRÍTICO');
        expect(container.querySelector('[data-damage-flash]')?.getAttribute('data-critical')).toBe('false');
    });

    it('ataque físico gera avanço no atacante e não cria projétil', async () => {
        const selected = createMove({ name: 'tackle', damageClass: 'physical', type: 'normal' });
        renderScene({
            p1: { ...p1Base(), selectedMove: selected },
            animationState: { id: 1, type: 'attack', moveClass: 'physical', moveType: 'normal', moveName: 'tackle' },
        });
        await settleScene();
        rerenderScene({
            p1: { ...p1Base(), selectedMove: selected },
            animationState: { id: 1, type: 'attack', moveClass: 'physical', moveType: 'normal', moveName: 'tackle' },
        });

        const sprite = container.querySelector('[data-sprite="p1"]');
        expect(sprite?.getAttribute('data-attack-kind')).toBe('physical');
        expect(sprite?.getAttribute('data-animation')).toBe('attack');
        expect(sprite?.className).toContain('anim-physical-p1');
        expect(container.querySelector('[data-attack-effect]')).toBeNull();
    });

    it('ataque especial de fogo gera projétil e elétrico gera feixe, ambos na camada de efeitos', async () => {
        const fireMove = createMove({ name: 'flamethrower', damageClass: 'special', type: 'fire' });
        renderScene({
            p1: { ...p1Base(), selectedMove: fireMove },
            animationState: { id: 1, type: 'attack', moveClass: 'special', moveType: 'fire', moveName: 'flamethrower' },
        });
        await settleScene();
        rerenderScene({
            p1: { ...p1Base(), selectedMove: fireMove },
            animationState: { id: 1, type: 'attack', moveClass: 'special', moveType: 'fire', moveName: 'flamethrower' },
        });

        const projectile = container.querySelector('[data-attack-effect]');
        expect(projectile?.getAttribute('data-attack-effect')).toBe('projectile');
        expect(projectile?.getAttribute('data-move-type')).toBe('fire');
        expect(projectile?.closest('[data-scene-layer="effects"]')).toBeTruthy();
        expect(container.querySelector('[data-sprite="p1"]')?.getAttribute('data-attack-kind')).toBe('special');
        expect(container.querySelector('[data-sprite="p1"]')?.className).toContain('anim-cast-p1');

        const electricMove = createMove({ name: 'thunderbolt', damageClass: 'special', type: 'electric' });
        rerenderScene({
            p1: { ...p1Base(), selectedMove: electricMove },
            animationState: { id: 1, type: 'attack', moveClass: 'special', moveType: 'electric', moveName: 'thunderbolt' },
        });
        const beam = container.querySelector('[data-attack-effect]');
        expect(beam?.getAttribute('data-attack-effect')).toBe('beam');
        expect(beam?.getAttribute('data-move-type')).toBe('electric');
    });

    it('HP desce de forma interpolada com ghost bar atrasada e texto coerente', async () => {
        root = createRoot(container);
        act(() => {
            root!.render(<AnimatedHealthBar hp={100} maxHp={100} identity="p1-a" />);
        });
        const fill = () => container.querySelector<HTMLElement>('[data-hp-fill]')!;
        const ghost = () => container.querySelector<HTMLElement>('[data-hp-ghost]')!;
        const text = () => container.querySelector('[data-hp-text]')!.textContent!;
        expect(fill().style.width).toBe('100%');
        expect(text()).toBe('100/100');

        act(() => {
            root!.render(<AnimatedHealthBar hp={40} maxHp={100} identity="p1-a" />);
        });
        // antes do atraso do impacto, nada mudou ainda
        expect(fill().style.width).toBe('100%');

        await advance(HP_DROP_DELAY_MS + HP_ANIM_MS / 2);
        const midWidth = parseFloat(fill().style.width);
        const ghostMid = parseFloat(ghost().style.width);
        expect(midWidth).toBeLessThan(100);
        expect(midWidth).toBeGreaterThan(40);
        expect(ghostMid).toBeGreaterThanOrEqual(midWidth);
        const midTextValue = Number(text().split('/')[0]);
        expect(midTextValue).toBeGreaterThanOrEqual(40);
        expect(midTextValue).toBeLessThanOrEqual(100);

        await advance(HP_GHOST_DELAY_MS + HP_GHOST_MS + HP_ANIM_MS);
        expect(parseFloat(fill().style.width)).toBeCloseTo(40, 1);
        expect(parseFloat(ghost().style.width)).toBeCloseTo(40, 1);
        expect(text()).toBe('40/100');
        expect(vi.getTimerCount()).toBe(0);
    });

    it('cura não aciona ghost bar nem anima para baixo', () => {
        root = createRoot(container);
        act(() => {
            root!.render(<AnimatedHealthBar hp={30} maxHp={100} identity="p1-a" />);
        });
        act(() => {
            root!.render(<AnimatedHealthBar hp={80} maxHp={100} identity="p1-a" />);
        });
        expect(container.querySelector<HTMLElement>('[data-hp-fill]')!.style.width).toBe('80%');
        expect(container.querySelector<HTMLElement>('[data-hp-ghost]')!.style.width).toBe('80%');
        expect(container.querySelector('[data-hp-text]')!.textContent).toBe('80/100');
        expect(vi.getTimerCount()).toBe(0);
    });

    it('troca de Pokémon tem fase de saída, arremesso e entrada sem HUD do Pokémon errado', async () => {
        renderScene({ isMaximized: true });
        await settleScene();
        expect(container.querySelector('[data-hud="p1"]')).toBeTruthy();

        const p1Next = createPokemon({
            id: 3,
            name: 'Bulbasaur',
            hp: 80,
            maxHP: 120,
            pixelSpriteUrl: '/sprites/p1b.png',
            backSpriteUrl: '/back/p1b.png',
        });
        const p2 = p2Base();

        rerenderScene({ p1: p1Next, p2, isMaximized: true });

        const exiting = container.querySelector('[data-sprite="p1"]');
        expect(exiting?.getAttribute('data-transition-phase')).toBe('exiting');
        expect(exiting?.className).toMatch(/switch-exit/);
        expect(container.querySelector('[data-hud="p1"]')).toBeNull();

        await advance(SWITCH_EXIT_MS + 10);
        expect(container.querySelector('[data-sprite="p1"]')).toBeNull();
        expect(container.querySelector('[data-pokeball-throw="p1"]')).toBeTruthy();

        await advance(SWITCH_THROW_MS + 10);
        expect(container.querySelector('[data-sprite="p1"]')?.getAttribute('data-transition-phase')).toBe('entering');
        expect(container.querySelector('[data-hud="p1"]')).toBeNull();

        await advance(SWITCH_ENTER_MS + 50);
        const settled = container.querySelector('[data-sprite="p1"]');
        expect(settled?.getAttribute('data-transition-phase')).toBe('static');
        expect(settled?.querySelector('img')?.getAttribute('src')).toBe('/back/p1b.png');
        expect(container.querySelector('[data-hud="p1"] [data-hud-name]')?.textContent).toContain('Bulbasaur');
    });

    it('desmaio é progressivo, some depois do tempo e não deixa sprite fantasma', async () => {
        renderScene({ isMaximized: true });
        await settleScene();
        expect(container.querySelector('[data-sprite="p2"]')).toBeTruthy();

        const p1 = p1Base();
        const p2Fainted = { ...p2Base(), hp: 0, isFainted: true };
        rerenderScene({ p1, p2: p2Fainted, isMaximized: true });

        const fainting = container.querySelector('[data-sprite="p2"]');
        expect(fainting).toBeTruthy();
        expect(fainting?.getAttribute('data-faint-phase')).toBe('fainting');
        expect(fainting?.className).toMatch(/faint/);

        await advance(FAINT_MS + 50);
        expect(container.querySelector('[data-sprite="p2"]')).toBeNull();
        expect(container.querySelector('[data-hud="p2"]')).toBeNull();
        expect(container.querySelector('[data-faint-phase]')).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('movimento reduzido elimina deslocamento, mantém feedback essencial e não deixa timers', async () => {
        setReducedMotion(true);
        renderScene({
            isMaximized: true,
            p1: { ...p1Base(), selectedMove: createMove({ name: 'water-gun', damageClass: 'special', type: 'water' }) },
            animationState: { id: 2, type: 'damage', critical: true, moveType: 'water' },
        });

        expect(vi.getTimerCount()).toBe(0);
        const stage = container.querySelector('[data-battle-scene]');
        expect(stage?.getAttribute('data-motion')).toBe('reduced');
        expect(container.querySelector('[data-sprite="p2"]')?.className ?? '').not.toContain('anim-damage-flash');
        // feedback essencial permanece: impacto e selo crítico visíveis, status no HUD
        expect(container.querySelector('[data-impact-effect]')?.getAttribute('data-critical')).toBe('true');
        expect(container.querySelector('[data-impact-effect]')?.textContent).toContain('CRÍTICO');
        expect(container.querySelector('[data-hud="p1"] [data-status-icon="burn"]')).toBeTruthy();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('movimento reduzido também remove sprite desmaiado na hora, sem timers', async () => {
        setReducedMotion(true);
        renderScene({ p2: { ...p2Base(), hp: 0, isFainted: true } });
        expect(container.querySelector('[data-sprite="p2"]')).toBeNull();
        expect(container.querySelector('[data-faint-phase]')).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('clima, terreno, hazards, telas e sprites continuam funcionando sem regressão', async () => {
        renderScene({
            weather: 'rain',
            terrain: 'electric',
            p1Hazards: createSideHazards({ stealthRock: true, spikes: 2, reflect: 2, lightScreen: 1 }),
            p2Hazards: createSideHazards({ toxicSpikes: 2, stickyWeb: true, auroraVeil: 1 }),
        });
        await settleScene();

        const stage = container.querySelector('[data-battle-scene]');
        expect(stage?.getAttribute('data-weather')).toBe('rain');
        expect(stage?.getAttribute('data-terrain')).toBe('electric');
        expect(container.querySelector('[data-scene-layer="scenery"] .weather-rain')).toBeTruthy();
        expect(container.querySelector('[data-sprite="p1"] .hazard-container')).toBeTruthy();
        expect(container.querySelector('[data-sprite="p1"] .screen-reflect')).toBeTruthy();
        expect(container.querySelector('[data-sprite="p2"] .screen-aurora-veil')).toBeTruthy();
        expect(container.querySelector('[data-sprite="p2"] .sticky-web-net')).toBeTruthy();
        expect(container.querySelectorAll('[data-sprite] img').length).toBe(2);
    });

    it('cenas sem Pokémon não quebram e não deixam sprites residuais', () => {
        renderScene({ p1: null, p2: null, team1: [], team2: [] });
        expect(container.querySelector('[data-battle-scene]')).toBeTruthy();
        expect(container.querySelectorAll('[data-sprite]').length).toBe(0);
        expect(container.querySelectorAll('[data-hud]').length).toBe(0);
    });
});
