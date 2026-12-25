/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BattleScene } from '../../components/BattleScene';
import { createMove, createPokemon, createSideHazards } from '../factories';
import type { BattleAnimationState } from '../../types';

/**
 * RED — o fundo do clima não pode esmaecer durante a animação de ataque.
 * Antes: `.scene-stage[data-scene-active="true"] .weather-layer { opacity: 0.4; }`
 * esmaecia a camada de fundo do clima (sol, nuvens de tempestade, redemoinho,
 * névoa fria) sobre o `.scene-sky` base, revelando o céu do Clima Normal por
 * trás por um breve momento. A atenuação de partículas em primeiro plano
 * (`.weather-foreground`) é contrato separado e permanece.
 */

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

const p1Base = () => createPokemon({
    id: 1,
    name: 'Pikachu',
    pixelSpriteUrl: '/sprites/p1.png',
    backSpriteUrl: '/back/p1.png',
    selectedMove: createMove({ name: 'tackle', damageClass: 'physical', type: 'normal' }),
});

const p2Base = () => createPokemon({
    id: 2,
    name: 'Charizard',
    pixelSpriteUrl: '/sprites/p2.png',
    backSpriteUrl: '/back/p2.png',
});

const baseProps = () => ({
    p1: p1Base(),
    p2: p2Base(),
    weather: 'rain',
    terrain: 'none',
    animationState: null as BattleAnimationState | null,
    isMaximized: true,
    onToggleMaximize: vi.fn(),
    team1: [p1Base()],
    team2: [p2Base()],
    p1Hazards: createSideHazards(),
    p2Hazards: createSideHazards(),
    critical: false,
});

const NON_NORMAL_WEATHERS = ['sun', 'rain', 'snow', 'hail', 'sand'] as const;

describe('Fundo do clima estável durante a animação de ataque', () => {
    let container: HTMLDivElement;
    let root: Root | undefined;

    const renderScene = (props: Partial<React.ComponentProps<typeof BattleScene>> = {}) => {
        act(() => {
            root = createRoot(container);
            root.render(<BattleScene {...baseProps()} {...props} />);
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

    it('não esmaece a camada de fundo do clima quando a cena fica ativa (ataque)', () => {
        // Nenhuma regra pode reduzir a opacidade da .weather-layer sob
        // data-scene-active="true": é ela que esmaecia o clima atual e
        // revelava o fundo do Clima Normal (.scene-sky) por trás.
        const activeWeatherLayerRules = CSS.match(/[^\n{}]*\[data-scene-active="true"\][^\n{}]*\.weather-layer[^\n{}]*\{[^}]*\}/g) ?? [];
        expect(activeWeatherLayerRules.length, activeWeatherLayerRules.join('\n')).toBe(0);
        expect(CSS).not.toMatch(/\.scene-stage\[data-scene-active="true"\]\s+\.weather-layer\s*\{[^}]*opacity\s*:\s*0\.4/);
    });

    it('mantém a camada de clima montada e sem mudança de estilo entre repouso e ataque, para cada clima não normal', () => {
        for (const weather of NON_NORMAL_WEATHERS) {
            unmount();
            renderScene({ weather, animationState: null });
            const stageIdle = container.querySelector('[data-battle-scene]');
            const layerIdle = container.querySelector('.weather-layer');
            expect(stageIdle?.getAttribute('data-scene-active'), `clima ${weather} em repouso`).toBe('false');
            expect(layerIdle, `clima ${weather} em repouso`).toBeTruthy();
            const styleIdle = layerIdle!.getAttribute('style');

            unmount();
            renderScene({ weather, animationState: { id: 1, type: 'attack' } as BattleAnimationState });
            const stageActive = container.querySelector('[data-battle-scene]');
            const layerActive = container.querySelector('.weather-layer');
            expect(stageActive?.getAttribute('data-scene-active'), `clima ${weather} em ataque`).toBe('true');
            expect(layerActive, `clima ${weather} em ataque`).toBeTruthy();
            expect(layerActive!.getAttribute('style'), `clima ${weather}: estilo da camada de clima não muda no ataque`).toBe(styleIdle);
            expect(layerActive!.className, `clima ${weather}: classe da camada de clima não muda no ataque`).toBe(layerIdle!.className);
        }
    });

    it('preserva a atenuação das partículas em primeiro plano durante o ataque (contrato separado)', () => {
        expect(CSS).toMatch(/\.scene-stage\[data-scene-active="true"\]\s+\.weather-foreground\s*\{[^}]*opacity:\s*0\.45/);
    });

    it('preserva o fundo do Clima Normal e o cielo de cada clima não normal no CSS do palco', () => {
        // O céu base (Clima Normal) continua existindo...
        expect(CSS).toMatch(/\.scene-sky\s*\{[^}]*#38bdf8/);
        // ...e cada clima não normal mantém o seu próprio céu via data-weather.
        for (const weather of NON_NORMAL_WEATHERS) {
            expect(CSS, `céu do clima ${weather}`).toContain(`.scene-stage[data-weather="${weather}"] .scene-sky`);
        }
    });

    it('não toca motor, replay ou PRNG: o CSS é só apresentação e nenhum timer é criado', () => {
        expect(vi.getTimerCount()).toBe(0);
    });
});
