/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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
 * Hotfix UX-13 (regiões da UX-12):
 * 1) Primeiro envio REAL da batalha (sinal `saltoInicial`/priming explícito)
 *    volta a arremessar a Pokébola nos dois lados; remontagem/toggle sem o
 *    sinal monta estático, sem arremesso, sem flash, sem grito.
 * 2) Terrestre ancorado pela BASE DO DESENHO sobre a sombra (não só a sombra
 *    na base do contêiner), inclusive no bloco ≤640px — nenhuma regra tardia
 *    pode devolver `bottom: 10%/40%` ao terrestre; aéreas inalteradas.
 */

const playCry = vi.mocked(AudioManager.playCry);
const CSS = readFileSync(join(process.cwd(), 'components/animations/battleScene.css'), 'utf-8');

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
    saltoInicial: false,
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

describe('BattleScene — primeiro envio real × remontagem/toggle (UX-13)', () => {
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

    it('montagem com saltoInicial: P1 e P2 passam por throwing (com [data-pokeball-throw]) → entering → static, com grito no entering', async () => {
        const p1 = p1Terrestre();
        const p2 = p2Terrestre();
        mountScene({ p1, p2, saltoInicial: true });

        // Primeiro frame: arremesso visível nos dois lados, sprites ainda invisíveis.
        expect(container.querySelector('[data-pokeball-throw="p1"]')).toBeTruthy();
        expect(container.querySelector('[data-pokeball-throw="p2"]')).toBeTruthy();
        expect(sprite('p1')).toBeNull();
        expect(sprite('p2')).toBeNull();

        await advance(SWITCH_THROW_MS + 10);
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('entering');
        expect(sprite('p2')?.getAttribute('data-transition-phase')).toBe('entering');

        await advance(200);
        expect(playCry).toHaveBeenCalledWith('/cry-p1.ogg');
        expect(playCry).toHaveBeenCalledWith('/cry-p2.ogg');

        await advance(SWITCH_ENTER_MS + 50);
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite('p2')?.getAttribute('data-transition-phase')).toBe('static');
        expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('montagem sem saltoInicial (batalha já em curso): estático imediato, sem arremesso, sem timers, sem grito', async () => {
        mountScene({ saltoInicial: false });

        expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite('p2')?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite('p1')?.querySelector('img')?.getAttribute('src')).toBe('/back/p1.png');
        expect(sprite('p2')?.querySelector('img')?.getAttribute('src')).toBe('/sprites/p2.png');
        expect(vi.getTimerCount()).toBe(0);

        await advance(SWITCH_THROW_MS + SWITCH_ENTER_MS + 1000);
        expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        expect(playCry).not.toHaveBeenCalled();
    });

    it('toggle Ampliar↔Minimizar repetido após o primeiro envio nunca relança', async () => {
        const p1 = p1Terrestre();
        const p2 = p2Terrestre();
        mountScene({ p1, p2, saltoInicial: true, isMaximized: false });

        await advance(SWITCH_THROW_MS + 10);
        await advance(SWITCH_ENTER_MS + 50);
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        playCry.mockClear();

        for (const maximized of [true, false, true, false]) {
            await unmountScene();
            mountScene({ p1, p2, saltoInicial: false, isMaximized: maximized });
            expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
            expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
            expect(sprite('p2')?.getAttribute('data-transition-phase')).toBe('static');
            expect(sprite('p1')?.querySelector('img')?.getAttribute('src')).toBe('/back/p1.png');
            expect(vi.getTimerCount()).toBe(0);
            await advance(SWITCH_THROW_MS + SWITCH_ENTER_MS + 500);
            expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
            expect(playCry).not.toHaveBeenCalled();
        }
    });

    it('sinal repetido na mesma montagem (re-render) não reinicia a sequência', async () => {
        const p1 = p1Terrestre();
        const p2 = p2Terrestre();
        mountScene({ p1, p2, saltoInicial: true });

        await advance(SWITCH_THROW_MS + 10);
        await advance(SWITCH_ENTER_MS + 50);
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');

        // App mantém o sinal verdadeiro por mais um render: já enviado, não relança.
        rerenderScene({ p1, p2, saltoInicial: true });
        expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        expect(vi.getTimerCount()).toBe(0);
    });

    it('primeiro envio com movimento reduzido: imediato, sem animação, timers ou grito', async () => {
        setReducedMotion(true);
        mountScene({ saltoInicial: true });

        expect(container.querySelector('[data-pokeball-throw]')).toBeNull();
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite('p2')?.getAttribute('data-transition-phase')).toBe('static');
        expect(vi.getTimerCount()).toBe(0);
        expect(playCry).not.toHaveBeenCalled();
    });

    it('troca voluntária e envio após desmaio continuam com a sequência completa', async () => {
        const p2 = p2Terrestre();
        const p1 = p1Terrestre();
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

        // Desmaio do reserva → envio do próximo saudável sem fase de saída.
        const proximoFainted = p1Terrestre({
            id: 1,
            instanceId: 'p1-inst-1',
            name: 'Bulbasaur',
            hp: 0,
            isFainted: true,
            backSpriteUrl: '/back/proximo.png',
        });
        rerenderScene({ p1: proximoFainted, p2 });
        // Mesmo Pokémon desmaiado: a cena o mantém visível na sequência de
        // desmaio (fainting), sem arremesso novo — é o comportamento atual.
        expect(container.querySelector('[data-pokeball-throw="p1"]')).toBeNull();
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');

        await advance(SWITCH_ENTER_MS + 100);

        const terceiro = p1Terrestre({
            id: 4,
            instanceId: 'p1-inst-4',
            name: 'Charmander',
            types: ['fire'],
            backSpriteUrl: '/back/terceiro.png',
        });
        rerenderScene({ p1: terceiro, p2 });
        expect(container.querySelector('[data-pokeball-throw="p1"]')).toBeTruthy();
        await advance(SWITCH_THROW_MS);
        await advance(SWITCH_ENTER_MS);
        await advance(50);
        expect(sprite('p1')?.getAttribute('data-transition-phase')).toBe('static');
        expect(sprite('p1')?.querySelector('img')?.getAttribute('src')).toBe('/back/terceiro.png');
    });
});

describe('BattleScene — terrestre ancorado pela base do desenho (UX-13)', () => {
    const media640 = CSS.slice(CSS.indexOf('@media (max-width: 640px)'));

    it('CSS: terrestre ancora a imagem embaixo (align-items flex-end no contêiner grounded) e aéreo não', () => {
        expect(CSS).toMatch(/\.scene-sprite--grounded\s*\{[^}]*align-items:\s*flex-end/);
        expect(CSS).not.toMatch(/\.scene-sprite--aerial\s*\{[^}]*align-items:\s*flex-end/);
    });

    it('CSS ≤640px: terrestre mantém a âncora grounded após as regras compactas tardias (compacto e maximizado)', () => {
        // A regra compacta genérica (bottom 10%/40%, só para aéreos) existe…
        expect(media640).toMatch(/\.battle-scene-root--compact \.scene-sprite--p1\s*\{[^}]*bottom:\s*10%/);
        expect(media640).toMatch(/\.battle-scene-root--compact \.scene-sprite--p2\s*\{[^}]*bottom:\s*40%/);
        // …mas a âncora grounded aparece DEPOIS dela no arquivo (vence a
        // cascata por ordem + especificidade), nos dois modos.
        const idxCompactP1 = media640.indexOf('.battle-scene-root--compact .scene-sprite--p1 {');
        const idxGroundedP1 = media640.lastIndexOf('.battle-scene-root--compact .scene-sprite--p1.scene-sprite--grounded');
        const idxCompactP2 = media640.indexOf('.battle-scene-root--compact .scene-sprite--p2 {');
        const idxGroundedP2 = media640.lastIndexOf('.battle-scene-root--compact .scene-sprite--p2.scene-sprite--grounded');
        expect(idxGroundedP1).toBeGreaterThan(idxCompactP1);
        expect(idxGroundedP2).toBeGreaterThan(idxCompactP2);
        expect(media640).toMatch(/\.battle-scene-root--compact \.scene-sprite--p1\.scene-sprite--grounded\s*\{[^}]*bottom:\s*14%/);
        expect(media640).toMatch(/\.battle-scene-root--compact \.scene-sprite--p2\.scene-sprite--grounded\s*\{[^}]*bottom:\s*26%/);
        expect(media640).toMatch(/\.battle-scene-root--maximized \.scene-sprite--p1\.scene-sprite--grounded\s*\{[^}]*bottom:\s*14%/);
        expect(media640).toMatch(/\.battle-scene-root--maximized \.scene-sprite--p2\.scene-sprite--grounded\s*\{[^}]*bottom:\s*26%/);
    });

    it('CSS: sombra grounded encostada na base e respiração sem deslocamento vertical de terrestre', () => {
        expect(CSS).toMatch(/\.scene-sprite--grounded::before\s*\{[^}]*bottom:\s*1%/);
        // idle-respire (respiração terrestre) não pode conter translateY.
        const respire = CSS.match(/@keyframes idle-respire\s*\{[^}]+\}[^}]*\}/);
        expect(respire).toBeTruthy();
        expect(respire![0]).not.toContain('translateY');
    });
});

// E2E do sinal de primeiro envio (UX-13): `startBattle` real arma o sinal,
// o consumo pela cena o desarma uma única vez, e `resetBattle` limpa tudo —
// sem tocar no `BattleState`, no replay, nos logs ou no PRNG.
import { useBattleState } from '../../hooks/useBattleState';
import TestRenderer, { act as rendererAct } from 'react-test-renderer';

/** @vitest-environment happy-dom */
describe('useBattleState — sinal de primeiro envio de ponta a ponta (UX-13)', () => {
    let renderer: TestRenderer.ReactTestRenderer | undefined;
    let hook: ReturnType<typeof useBattleState> | undefined;

    const Harness = () => {
        hook = useBattleState();
        return null;
    };

    const antesDoStart = () => {
        expect(hook).toBeTruthy();
        expect(hook!.saltoInicialArmado).toBe(false);
        expect(hook!.saltoInicial).toBe(false);
        expect(hook!.state.currentPokemon1).toBeNull();
        expect(hook!.state.currentPokemon2).toBeNull();
        expect(hook!.state.isBattleInProgress).toBe(false);
        expect(hook!.consumirSaltoInicial()).toBe(false);
    };

    const aposOStart = async () => {
        expect(hook!).toBeTruthy();
        expect(hook!.state.isBattleInProgress).toBe(true);
        expect(hook!.state.turn).toBe(1);
        expect(hook!.state.currentPokemon1?.instanceId).toBeTruthy();
        expect(hook!.state.currentPokemon2?.instanceId).toBeTruthy();
        // Sinal armado e consumível UMA vez (consumo como a cena faria:
        // dentro de act, disparando o re-render que desarma a prop).
        expect(hook!.saltoInicialArmado).toBe(true);
        let consumiu = false;
        await rendererAct(async () => {
            consumiu = hook!.consumirSaltoInicial();
        });
        expect(consumiu).toBe(true);
        expect(hook!.saltoInicialArmado).toBe(false);
        expect(hook!.consumirSaltoInicial()).toBe(false);
    };

    const aposReset = () => {
        expect(hook!).toBeTruthy();
        expect(hook!.state.isBattleInProgress).toBe(false);
        expect(hook!.saltoInicialArmado).toBe(false);
        expect(hook!.saltoInicial).toBe(false);
    };

    beforeEach(() => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        reducerInit();
    });

    afterEach(async () => {
        if (renderer) {
            await rendererAct(async () => renderer!.unmount());
            renderer = undefined;
        }
        hook = undefined;
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    const subirHarness = async (team1: Pokemon[], team2: Pokemon[]) => {
        await rendererAct(async () => {
            renderer = TestRenderer.create(<Harness />);
        });
        await rendererAct(async () => {
            hook!.p1CustomTeamRef.current = [...team1];
            hook!.p2CustomTeamRef.current = [...team2];
            hook!.setConfig(prev => ({
                ...prev,
                p1Mode: 'builder',
                p2Mode: 'builder',
                p1TeamSize: team1.length,
                p2TeamSize: team2.length,
                itemsEnabled: false,
                megaEvolutionEnabled: false,
                weatherEnabled: false,
                terrainEnabled: false,
            }));
        });
    };

    const iniciar = async () => {
        await rendererAct(async () => {
            await hook!.startBattle();
        });
    };

    const reiniciar = async () => {
        await rendererAct(async () => {
            hook!.resetBattle();
        });
    };

    function reducerInit() {
        const storage = new Map<string, string>();
        vi.stubGlobal('localStorage', {
            getItem: (key: string) => storage.get(key) ?? null,
            setItem: (key: string, value: string) => { storage.set(key, value); },
            removeItem: (key: string) => { storage.delete(key); },
        });
        vi.stubGlobal('alert', vi.fn());
        vi.stubGlobal('window', {
            dispatchEvent: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        });
    }

    it('startBattle real arma o sinal; consumo desarma uma vez; reset limpa (fora do BattleState/replay/PRNG)', async () => {
        const team1 = [p1Terrestre()];
        const team2 = [p2Terrestre()];
        await subirHarness(team1, team2);

        antesDoStart();

        await iniciar();
        await aposOStart();

        await reiniciar();
        aposReset();

        // Segundo início da mesma sessão: sinal rearmado do zero.
        await iniciar();
        await aposOStart();
    });
});
