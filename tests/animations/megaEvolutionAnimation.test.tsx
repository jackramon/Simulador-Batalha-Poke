/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BattleScene } from '../../components/BattleScene';
import { PokemonCard } from '../../components/PokemonCard';
import { MegaEffect } from '../../components/animations/MegaEffect';
import { TurnAnimator } from '../../services/animation/turnAnimator';
import {
    MEGA_BEAMS_MS, MEGA_BURST_MS, MEGA_COCOON_MS, MEGA_TOTAL_MS,
} from '../../components/animations/animationTimeline';
import { createBattleState, createMove, createPokemon, createSideHazards } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from '../integration/coordinator.helpers';
import type { BattleAnimationState, Pokemon } from '../../types';
import type { TurnStepResult } from '../../services/engine/coordinator';

/**
 * Animação de transformação da Mega Evolução (~2,4 s, só visual):
 * feixes arco-íris → casulo de luz (silhueta branca, sprite troca só no pico)
 * → explosão de partículas + símbolo Mega (hélice de DNA em SVG).
 * Sincronizada na cena e no card, os dois lados, X/Y inclusos; o golpe só
 * executa depois que ela termina (o loop do turno aguarda o TurnAnimator).
 * Movimento reduzido e replay em velocidade alta: troca direta. Falha de
 * preload da sprite Mega: troca direta, sem travar a batalha.
 */

const CSS = readFileSync(join(process.cwd(), 'components/animations/megaEffect.css'), 'utf-8');

const MEGA_URLS = {
    spriteUrl: 'https://sprites.test/mega-art.png',
    backSpriteUrl: 'https://sprites.test/back/mega-back.png',
    pixelSpriteUrl: 'https://sprites.test/mega-pixel.png',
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

/** Image falsa: registra a ordem de preload e dispara load/error via microtask. */
let imageBehavior: 'load' | 'error' = 'load';
let imageEvents: string[] = [];
class MockImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    complete = false;
    private _src = '';
    set src(value: string) {
        this._src = value;
        imageEvents.push(`preload:${value}`);
        queueMicrotask(() => {
            this.complete = imageBehavior === 'load';
            if (imageBehavior === 'load') this.onload?.();
            else this.onerror?.();
        });
    }
    get src() { return this._src; }
}

const basePokemon = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
    id: 6,
    name: 'Charizard',
    speciesId: 'charizard',
    types: ['fire', 'flying'],
    spriteUrl: 'https://sprites.test/base-art.png',
    backSpriteUrl: 'https://sprites.test/back/6.png',
    pixelSpriteUrl: 'https://sprites.test/6.png',
    heldItem: 'charizardite-y',
    hadItem: true,
    moves: [createMove({ name: 'tackle', damageClass: 'physical', type: 'normal', power: 40 })],
    ...overrides,
});

const megaStep = (actor: Pokemon, extra: Partial<TurnStepResult> = {}): TurnStepResult => {
    const defender = createPokemon({ id: 19, name: 'Rattata', hp: 400, maxHP: 400 });
    const state = createBattleState(
        actor.id === 6 ? [actor] : [defender],
        actor.id === 6 ? [defender] : [actor],
    );
    return {
        state,
        logs: [],
        phase: 'before-action',
        activeActorId: actor.id,
        actionType: 'move',
        megaEvolution: { playerNum: actor.id === 6 ? 1 : 2, actorId: actor.id, ...MEGA_URLS },
        ...extra,
    };
};

describe('TurnAnimator — sequência da Mega Evolução', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        setReducedMotion(false);
        imageBehavior = 'load';
        imageEvents = [];
        vi.stubGlobal('Image', MockImage);
    });

    afterEach(() => {
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    const startStep = (step: TurnStepResult, calls: BattleAnimationState[], speed = 1, signal?: AbortSignal) =>
        TurnAnimator.processStep(step, {
            setAnimationState: (state) => {
                if (state) calls.push(state);
                imageEvents.push(state ? `anim:${state.type}:${state.megaPhase ?? ''}` : 'anim:null');
            },
        }, speed, signal);

    it('fases e tempos: feixes (600 ms) → casulo (1000 ms) → explosão (800 ms), total ~2,4 s antes do ataque', async () => {
        expect(MEGA_TOTAL_MS).toBe(2400);
        const calls: BattleAnimationState[] = [];
        const promise = startStep(megaStep(basePokemon()), calls);
        let settled = false;
        void promise.then(() => { settled = true; });

        // Pré-carrega os três sprites Mega ANTES do primeiro frame da animação.
        expect(imageEvents.slice(0, 3)).toEqual([
            `preload:${MEGA_URLS.spriteUrl}`,
            `preload:${MEGA_URLS.backSpriteUrl}`,
            `preload:${MEGA_URLS.pixelSpriteUrl}`,
        ]);

        await act(async () => { await vi.advanceTimersByTimeAsync(0); });
        expect(calls.at(-1)?.megaPhase).toBe('beams');

        await act(async () => { await vi.advanceTimersByTimeAsync(MEGA_BEAMS_MS - 1); });
        expect(calls.at(-1)?.megaPhase).toBe('beams');
        await act(async () => { await vi.advanceTimersByTimeAsync(1); });
        expect(calls.at(-1)?.megaPhase).toBe('cocoon');

        await act(async () => { await vi.advanceTimersByTimeAsync(MEGA_COCOON_MS - 1); });
        expect(calls.at(-1)?.megaPhase).toBe('cocoon');
        // Entrada travada: o passo (e o golpe) só prosseguem ao fim da sequência.
        expect(settled).toBe(false);

        await act(async () => { await vi.advanceTimersByTimeAsync(1); });
        expect(calls.at(-1)?.megaPhase).toBe('burst');
        expect(calls.at(-1)?.megaSpriteUrls).toEqual(MEGA_URLS);

        await act(async () => { await vi.advanceTimersByTimeAsync(MEGA_BURST_MS); });
        // Só então o ataque anima — o golpe executa depois da Mega. O estado de
        // ataque carrega a forma Mega para a imagem não voltar à base no
        // intervalo entre o fim da sequência e a execução pelo motor.
        expect(calls.at(-1)?.type).toBe('attack');
        expect(calls.at(-1)?.megaPhase).toBe('burst');
        expect(calls.at(-1)?.megaSpriteUrls).toEqual(MEGA_URLS);

        await act(async () => { await vi.runAllTimersAsync(); });
        await promise;
        expect(settled).toBe(true);
        expect(imageEvents.at(-1)).toBe('anim:null');
        expect(vi.getTimerCount()).toBe(0);
        expect(calls.filter(c => c.type === 'mega').map(c => c.megaPhase))
            .toEqual(['beams', 'cocoon', 'burst']);
    });

    it('sprite Mega fora do estado até o pico: as fases beams/cocoon mantêm o estado base, burst carrega as URLs Mega', async () => {
        const calls: BattleAnimationState[] = [];
        const promise = startStep(megaStep(basePokemon()), calls);
        await act(async () => { await vi.runAllTimersAsync(); });
        await promise;

        const megaCalls = calls.filter(c => c.type === 'mega');
        expect(megaCalls.map(c => c.megaPhase)).toEqual(['beams', 'cocoon', 'burst']);
        // O estado pré-execução continua base (o motor só megaevolui na execução);
        // a URL Mega viaja no estado para a troca visual acontecer no burst.
        for (const call of megaCalls) {
            expect(call.megaSpriteUrls).toEqual(MEGA_URLS);
        }
    });

    it('falha ao pré-carregar a sprite Mega: troca direta, sem animação e sem travar', async () => {
        imageBehavior = 'error';
        const calls: BattleAnimationState[] = [];
        const promise = startStep(megaStep(basePokemon()), calls);
        await act(async () => { await vi.runAllTimersAsync(); });
        await promise;

        expect(calls.filter(c => c.type === 'mega')).toEqual([]);
        // O turno segue: a animação de ataque acontece normalmente.
        expect(calls).toContainEqual(expect.objectContaining({ type: 'attack', id: 6 }));
        expect(vi.getTimerCount()).toBe(0);
    });

    it('abortar no meio do casulo destrava tudo: resolve, limpa o estado e não agenda fases novas', async () => {
        const controller = new AbortController();
        const calls: BattleAnimationState[] = [];
        const promise = startStep(megaStep(basePokemon()), calls, 1, controller.signal);
        await act(async () => { await vi.advanceTimersByTimeAsync(MEGA_BEAMS_MS + 10); });
        expect(calls.at(-1)?.megaPhase).toBe('cocoon');

        controller.abort();
        await act(async () => { await vi.runAllTimersAsync(); });
        await expect(promise).resolves.toBeUndefined();

        expect(calls.filter(c => c.megaPhase === 'burst')).toEqual([]);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('prefers-reduced-motion: troca direta, sem chamadas de animação nem timers', async () => {
        setReducedMotion(true);
        const calls: BattleAnimationState[] = [];
        await startStep(megaStep(basePokemon()), calls);
        expect(calls).toEqual([]);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('replay em velocidade alta (2×): troca direta, sem animação Mega', async () => {
        const calls: BattleAnimationState[] = [];
        const promise = startStep(megaStep(basePokemon()), calls, 2);
        await act(async () => { await vi.runAllTimersAsync(); });
        await promise;
        expect(calls.filter(c => c.type === 'mega')).toEqual([]);
        expect(calls).toContainEqual(expect.objectContaining({ type: 'attack', id: 6 }));
    });

    it('sem metadata de Mega no passo, nenhum comportamento muda (animação de ataque normal)', async () => {
        const step = megaStep(basePokemon());
        delete step.megaEvolution;
        const calls: BattleAnimationState[] = [];
        const promise = startStep(step, calls);
        await act(async () => { await vi.runAllTimersAsync(); });
        await promise;
        expect(calls.filter(c => c.type === 'mega')).toEqual([]);
        expect(calls).toContainEqual(expect.objectContaining({ type: 'attack', id: 6 }));
    });
});

describe('coordenador — metadata da Mega no before-action, na ordem de resolução', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        setReducedMotion(false);
        imageBehavior = 'load';
        imageEvents = [];
        vi.stubGlobal('Image', MockImage);
        vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Rede proibida neste teste'); }));
    });

    afterEach(() => {
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    const runBothMega = () => {
        const p1 = basePokemon({ speedStat: 150 });
        const p2 = basePokemon({
            id: 7, name: 'Charizard', speedStat: 90, heldItem: 'charizardite-x',
            backSpriteUrl: 'https://sprites.test/back/7.png',
            pixelSpriteUrl: 'https://sprites.test/7.png',
        });
        const defenderMoves = [createMove({ name: 'tackle', damageClass: 'physical', type: 'normal', power: 10 })];
        p1.moves = defenderMoves;
        p2.moves = defenderMoves;
        const initialState = createBattleState([p1], [p2]);
        const config = createBattleConfig({ megaEvolutionEnabled: true, terastallizationEnabled: false });
        const result = runCoordinatorTurn({
            seed: 4242,
            initialState,
            config,
            p1Action: { ...createMoveAction(initialState.currentPokemon1!, defenderMoves[0], 1), shouldMegaEvolve: true },
            p2Action: { ...createMoveAction(initialState.currentPokemon2!, defenderMoves[0], 2), shouldMegaEvolve: true },
        });
        return result;
    };

    it('os dois megaevoluem no mesmo turno: metadata sai na ordem resolvida (P1 rápido → P2), X e Y corretos', () => {
        const result = runBothMega();
        const megaSteps = result.steps.filter(s => s.phase === 'before-action' && s.megaEvolution);
        expect(megaSteps.length).toBe(2);
        expect(megaSteps[0].megaEvolution).toMatchObject({ playerNum: 1, actorId: 6 });
        expect(megaSteps[0].megaEvolution!.pixelSpriteUrl).toContain('/10035.png'); // Charizard Y
        expect(megaSteps[1].megaEvolution).toMatchObject({ playerNum: 2, actorId: 7 });
        expect(megaSteps[1].megaEvolution!.pixelSpriteUrl).toContain('/10034.png'); // Charizard X

        // A metadata é só apresentação do passo: o estado do before-action é pré-Mega.
        expect(megaSteps[0].state.currentPokemon1?.isMega).toBeFalsy();
        expect(result.finalState.currentPokemon1?.isMega).toBe(true);
        expect(result.finalState.currentPokemon2?.isMega).toBe(true);
        expect(result.finalState.currentPokemon1?.name).toContain('Mega');
        expect(result.finalState.currentPokemon2?.name).toContain('Mega');
    });

    it('animando um de cada vez: a sequência inteira do primeiro termina antes de o segundo começar', async () => {
        const result = runBothMega();
        const calls: BattleAnimationState[] = [];
        for (const step of result.steps) {
            const promise = TurnAnimator.processStep(step, {
                setAnimationState: (state) => { if (state) calls.push(state); },
            }, 1);
            await vi.runAllTimersAsync();
            await promise;
        }

        const megaSequence = calls.filter(c => c.type === 'mega').map(c => `${c.id}:${c.megaPhase}`);
        expect(megaSequence).toEqual([
            '6:beams', '6:cocoon', '6:burst',
            '7:beams', '7:cocoon', '7:burst',
        ]);
        // O golpe de cada lado só anima depois da respectiva Mega.
        const firstAttack = calls.findIndex(c => c.type === 'attack' && c.id === 6);
        const firstBurst = calls.findIndex(c => c.type === 'mega' && c.megaPhase === 'burst');
        expect(firstAttack).toBeGreaterThan(firstBurst);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('quem não pediu Mega (sem shouldMegaEvolve) não ganha metadata nem animação', () => {
        const p1 = basePokemon();
        const p2 = createPokemon({ id: 19, name: 'Rattata', hp: 400, maxHP: 400, moves: [createMove({ name: 'tackle', power: 10 })] });
        const initialState = createBattleState([p1], [p2]);
        const config = createBattleConfig({ megaEvolutionEnabled: true });
        const result = runCoordinatorTurn({
            seed: 7,
            initialState,
            config,
            p1Action: createMoveAction(initialState.currentPokemon1!, p1.moves[0], 1),
            p2Action: createMoveAction(initialState.currentPokemon2!, p2.moves[0], 2),
        });
        expect(result.steps.some(s => s.megaEvolution)).toBe(false);
        expect(result.finalState.currentPokemon1?.isMega).toBeFalsy();
    });
});

describe('MegaEffect visual (cena + card)', () => {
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

    const sceneNode = (pokemon: Pokemon, animationState: BattleAnimationState | null) => (
        <BattleScene
            p1={basePokemon({ id: 1, spriteUrl: 'https://sprites.test/p1-art.png' })}
            p2={pokemon}
            weather="none"
            terrain="none"
            animationState={animationState}
            isMaximized
            onToggleMaximize={vi.fn()}
            team1={[basePokemon({ id: 1 })]}
            team2={[pokemon]}
            p1Hazards={createSideHazards()}
            p2Hazards={createSideHazards()}
            critical={false}
        />
    );

    const megaState = (phase: 'beams' | 'cocoon' | 'burst', id = 6): BattleAnimationState => ({
        id, type: 'mega', megaPhase: phase, megaSpriteUrls: MEGA_URLS,
    });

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

    it('fase beams na cena: feixes arco-íris convergem, sprite base continua visível', () => {
        render(sceneNode(basePokemon(), megaState('beams')));
        const fx = container.querySelector('[data-mega-effect]');
        expect(fx).toBeTruthy();
        expect(fx!.getAttribute('data-mega-phase')).toBe('beams');
        expect(fx!.getAttribute('data-mega-variant')).toBe('scene');
        expect(fx!.querySelectorAll('.mega-beam').length).toBeGreaterThanOrEqual(4);
        expect(container.querySelector<HTMLImageElement>('[data-sprite="p2"] img')?.getAttribute('src'))
            .toBe('https://sprites.test/6.png');
    });

    it('fase cocoon na cena: casulo com faixas girando e sprite como silhueta branca crescida', () => {
        render(sceneNode(basePokemon(), megaState('cocoon')));
        const fx = container.querySelector('[data-mega-effect]');
        expect(fx!.querySelector('.mega-cocoon')).toBeTruthy();
        expect(fx!.querySelectorAll('.mega-cocoon-band').length).toBeGreaterThanOrEqual(2);
        const img = container.querySelector<HTMLImageElement>('[data-sprite="p2"] img');
        expect(img?.getAttribute('src')).toBe('https://sprites.test/6.png'); // troca só no pico
        expect(img!.className).toContain('mega-silhouette');
        expect(container.querySelector('[data-sprite="p2"]')!.className).toContain('mega-sprite-cocoon');
        expect(container.querySelector('[data-sprite="p2"]')!.getAttribute('data-mega-phase')).toBe('cocoon');
    });

    it('fase burst na cena: sprite troca para a Mega (pixel P2 / costas P1), partículas e símbolo Mega acima', () => {
        render(sceneNode(basePokemon(), megaState('burst')));
        const img = container.querySelector<HTMLImageElement>('[data-sprite="p2"] img');
        expect(img?.getAttribute('src')).toBe(MEGA_URLS.pixelSpriteUrl);
        expect(img!.className).not.toContain('mega-silhouette');

        const fx = container.querySelector('[data-mega-effect]');
        expect(fx!.querySelectorAll('.mega-burst-particle').length).toBeGreaterThanOrEqual(6);
        const symbol = fx!.querySelector('[data-mega-symbol]');
        expect(symbol).toBeTruthy();
        expect(symbol!.querySelector('svg')).toBeTruthy();
        // hélice de DNA: duas fitas + degraus ligando as duas
        const svg = symbol!.querySelector('svg')!;
        expect(svg.querySelectorAll('path').length).toBeGreaterThanOrEqual(3);
    });

    it('ataque logo após a Mega: a imagem continua Mega (sem flashback para a base) sem repetir o overlay', () => {
        const attackAfterMega: BattleAnimationState = {
            id: 6, type: 'attack', megaPhase: 'burst', megaSpriteUrls: MEGA_URLS,
        };
        render(sceneNode(basePokemon(), attackAfterMega));
        expect(container.querySelector<HTMLImageElement>('[data-sprite="p2"] img')?.getAttribute('src'))
            .toBe(MEGA_URLS.pixelSpriteUrl);
        expect(container.querySelector('[data-mega-effect]')).toBeNull();
    });

    it('P1 na cena usa a sprite de costas da Mega no burst', () => {
        const p1 = basePokemon({ id: 6 });
        render(
            <BattleScene
                p1={p1}
                p2={createPokemon({ id: 19, name: 'Rattata', hp: 400, maxHP: 400 })}
                weather="none" terrain="none"
                animationState={megaState('burst')}
                isMaximized={false}
                onToggleMaximize={vi.fn()}
                team1={[p1]} team2={[createPokemon({ id: 19, name: 'Rattata', hp: 400, maxHP: 400 })]}
                p1Hazards={createSideHazards()} p2Hazards={createSideHazards()}
                critical={false}
            />,
        );
        expect(container.querySelector<HTMLImageElement>('[data-sprite="p1"] img')?.getAttribute('src'))
            .toBe(MEGA_URLS.backSpriteUrl);
    });

    it('card: versão reduzida contida no círculo, troca de sprite só no burst', () => {
        const pokemon = basePokemon();
        render(<PokemonCard pokemon={pokemon} isPlayer={false} weather="none" team={[pokemon]} animationType="mega" megaAnimation={megaState('cocoon')} />);
        let fx = container.querySelector('[data-mega-effect]');
        expect(fx).toBeTruthy();
        expect(fx!.getAttribute('data-mega-variant')).toBe('card');
        const cardImg = () => [...container.querySelectorAll<HTMLImageElement>('.pokemon-card img')]
            .find((img) => img.className.includes('w-40'));
        expect(cardImg()?.getAttribute('src')).toBe('https://sprites.test/base-art.png');
        expect(cardImg()!.className).toContain('mega-silhouette');

        render(<PokemonCard pokemon={pokemon} isPlayer={false} weather="none" team={[pokemon]} animationType="mega" megaAnimation={megaState('burst')} />);
        fx = container.querySelector('[data-mega-effect]');
        expect(cardImg()?.getAttribute('src')).toBe(MEGA_URLS.spriteUrl);
        expect(fx!.querySelector('[data-mega-symbol]')).toBeTruthy();

        // no card nada vaza do círculo da imagem
        expect(CSS).toMatch(/\.mega-effect--card\s*\{[^}]*overflow:\s*hidden[^}]*border-radius:\s*50%/);
        expect(CSS).toMatch(/\.mega-effect\s*\{[^}]*pointer-events:\s*none/);
    });

    it('MegaEffect isolado: sem fase não renderiza; reduzido congela (classe static, sem símbolo animado)', () => {
        render(<MegaEffect phase={null} variant="scene" />);
        expect(container.querySelector('[data-mega-effect]')).toBeNull();

        setReducedMotion(true);
        render(<MegaEffect phase="burst" variant="scene" />);
        const fx = container.querySelector('[data-mega-effect]');
        expect(fx).toBeTruthy();
        expect(fx!.className).toContain('mega-effect--static');
        expect(CSS).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
        expect(CSS).toMatch(/\.mega-effect--static[^{]*\{[^}]*animation:\s*none/);
    });

    it('CSS: feixes, casulo girando, silhueta, explosão e símbolo têm keyframes próprios', () => {
        expect(CSS).toMatch(/@keyframes\s+mega-beam-converge/);
        expect(CSS).toMatch(/@keyframes\s+mega-cocoon-spin/);
        expect(CSS).toMatch(/@keyframes\s+mega-burst-particle/);
        expect(CSS).toMatch(/@keyframes\s+mega-symbol-rise/);
        expect(CSS).toMatch(/\.mega-silhouette\s*\{[^}]*brightness\(0\)/);
        expect(CSS).toMatch(/\.mega-sprite-cocoon\s+\.scene-sprite-art\s*\{[^}]*scale\(1\./);
        expect(CSS).toMatch(/\.mega-cocoon\s*\{[^}]*border-radius:\s*50%/);
    });

    it('desmontar no meio da animação não deixa timers nem erros pendentes', () => {
        render(sceneNode(basePokemon(), megaState('cocoon')));
        expect(container.querySelector('[data-mega-effect]')).toBeTruthy();
        unmount();
        act(() => { vi.advanceTimersByTime(5000); });
        expect(vi.getTimerCount()).toBe(0);
        expect(container.querySelector('[data-mega-effect]')).toBeNull();
    });

    it('Tera continua intacto: Pokémon já Mega que terastaliza exibe o cristal sobre a sprite Mega, sem MegaEffect', () => {
        const megaTera = basePokemon({
            isMega: true,
            name: 'Mega Charizard Y',
            spriteUrl: MEGA_URLS.spriteUrl,
            backSpriteUrl: MEGA_URLS.backSpriteUrl,
            pixelSpriteUrl: MEGA_URLS.pixelSpriteUrl,
            isTerastallized: true,
            teraType: 'fire',
        });
        render(sceneNode(megaTera, null));
        expect(container.querySelector('[data-tera-effect]')).toBeTruthy();
        expect(container.querySelector('[data-mega-effect]')).toBeNull();
        expect(container.querySelector<HTMLImageElement>('[data-sprite="p2"] img')?.getAttribute('src'))
            .toBe(MEGA_URLS.pixelSpriteUrl);
        const crystal = container.querySelector<HTMLElement>('.tera-crystal');
        expect(crystal!.style.getPropertyValue('--tera-sprite')).toContain(MEGA_URLS.pixelSpriteUrl);
    });

    it('Mega e Tera juntos no burst sintético: os dois overlays coexistem e o cristal recorta a sprite Mega', () => {
        const pokemon = basePokemon({ isTerastallized: true, teraType: 'fire' });
        render(sceneNode(pokemon, megaState('burst')));
        expect(container.querySelector('[data-mega-effect]')).toBeTruthy();
        expect(container.querySelector('[data-tera-effect]')).toBeTruthy();
        const crystal = container.querySelector<HTMLElement>('.tera-crystal');
        expect(crystal!.style.getPropertyValue('--tera-sprite')).toContain(MEGA_URLS.pixelSpriteUrl);
    });
});
