import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * RED — redesign visual da cena de batalha (hotfix UX-07).
 * Camada pura/estática: timeline coordenada, mapa declarativo de efeitos por
 * tipo e emissão de metadados semânticos pelo TurnAnimator (sem PRNG).
 */

import {
    ATTACK_PHASE_MS,
    DAMAGE_PHASE_MS,
    FAINT_MS,
    HP_ANIM_MS,
    HP_DROP_DELAY_MS,
    HP_GHOST_DELAY_MS,
    HP_GHOST_MS,
    PHYSICAL_ATTACK_STEPS,
    SPECIAL_ATTACK_STEPS,
    SWITCH_ENTER_MS,
    SWITCH_EXIT_MS,
    SWITCH_THROW_MS,
    easeOutCubic,
    interpolateHp,
} from '../../components/animations/animationTimeline';
import {
    SPECIAL_ATTACK_EFFECTS,
    getAttackDescriptor,
} from '../../components/animations/attackEffects';
import { TurnAnimator } from '../../services/animation/turnAnimator';
import type { TurnStepResult } from '../../services/engine/coordinator';
import { createBattleState, createMove, createPokemon } from '../factories';
import { logCriticalHit, logDirectDamage, logMoveUsed } from '../../utils/battleLogEvents';

const CSS = readFileSync(join(process.cwd(), 'components/animations/battleScene.css'), 'utf-8');
const SCENE_SOURCE = readFileSync(join(process.cwd(), 'components/BattleScene.tsx'), 'utf-8');
const STYLES_SOURCE = readFileSync(join(process.cwd(), 'components/animations/battleSceneStyles.ts'), 'utf-8');

const phases = (steps: { phase: string }[]) => steps.map(step => step.phase);

describe('timeline coordenada da cena', () => {
    it('mantém durações positivas e compatíveis entre fases', () => {
        expect(ATTACK_PHASE_MS).toBeGreaterThan(400);
        expect(DAMAGE_PHASE_MS).toBeGreaterThanOrEqual(ATTACK_PHASE_MS);
        expect(HP_ANIM_MS).toBeGreaterThan(200);
        expect(HP_DROP_DELAY_MS).toBeGreaterThan(0);
        expect(HP_GHOST_DELAY_MS).toBeGreaterThan(0);
        expect(HP_GHOST_MS).toBeGreaterThan(100);
        expect(HP_DROP_DELAY_MS + HP_ANIM_MS).toBeLessThanOrEqual(DAMAGE_PHASE_MS);
        expect(HP_DROP_DELAY_MS + HP_GHOST_DELAY_MS + HP_GHOST_MS).toBeLessThanOrEqual(DAMAGE_PHASE_MS);
        expect(SWITCH_EXIT_MS).toBeGreaterThan(0);
        expect(SWITCH_THROW_MS).toBeGreaterThan(0);
        expect(SWITCH_ENTER_MS).toBeGreaterThan(0);
        expect(FAINT_MS).toBeGreaterThan(300);
    });

    it('ordena o ataque físico em antecipação, avanço, contato, recuo e acomodação', () => {
        expect(phases(PHYSICAL_ATTACK_STEPS)).toEqual(['windup', 'advance', 'contact', 'recoil', 'settle']);
        const at = PHYSICAL_ATTACK_STEPS.map(step => step.at);
        expect(at.every((value, index) => index === 0 || value > at[index - 1])).toBe(true);
        expect(at[0]).toBeGreaterThanOrEqual(0);
        expect(at.at(-1)).toBeLessThanOrEqual(1);
        expect(at[2]).toBeGreaterThan(at[1]);
        expect(at[3]).toBeGreaterThan(at[2]);
    });

    it('ordena o ataque especial em carga, viagem e impacto à distância', () => {
        expect(phases(SPECIAL_ATTACK_STEPS)).toEqual(['charge', 'travel', 'impact']);
        const at = SPECIAL_ATTACK_STEPS.map(step => step.at);
        expect(at.every((value, index) => index === 0 || value > at[index - 1])).toBe(true);
        expect(at.at(-1)).toBeLessThanOrEqual(1);
    });

    it('interpola o HP de forma progressiva e monotônica', () => {
        expect(easeOutCubic(0)).toBe(0);
        expect(easeOutCubic(1)).toBe(1);
        expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
        expect(interpolateHp(100, 40, 0)).toBe(100);
        expect(interpolateHp(100, 40, 1)).toBe(40);
        const mid = interpolateHp(100, 40, 0.5);
        expect(mid).toBeLessThan(100);
        expect(mid).toBeGreaterThan(40);
    });
});

describe('mapa declarativo de efeitos de ataque especial', () => {
    const requiredTypes = ['fire', 'water', 'grass', 'electric', 'ice', 'dark', 'psychic', 'dragon', 'normal'];

    it('cobre as categorias principais com cor, núcleo e partícula próprios', () => {
        for (const type of requiredTypes) {
            const entry = SPECIAL_ATTACK_EFFECTS[type];
            expect(entry, `tipo ${type} ausente`).toBeTruthy();
            expect(entry.color).toMatch(/^#[0-9a-f]{3,8}$/i);
            expect(entry.coreColor).toMatch(/^#[0-9a-f]{3,8}$/i);
            expect(entry.particleColor).toMatch(/^#[0-9a-f]{3,8}$/i);
            expect(['orb', 'projectile', 'beam']).toContain(entry.kind);
        }
        expect(SPECIAL_ATTACK_EFFECTS.fire.color).not.toBe(SPECIAL_ATTACK_EFFECTS.water.color);
        expect(SPECIAL_ATTACK_EFFECTS.electric.kind).toBe('beam');
    });

    it('resolve descritor por classe/tipo e mantém física e status fora de projéteis', () => {
        expect(getAttackDescriptor({ moveClass: 'physical', moveType: 'normal' })).toMatchObject({ kind: 'physical' });
        expect(getAttackDescriptor({ moveClass: 'status', moveType: 'normal' })).toBeNull();

        const fire = getAttackDescriptor({ moveClass: 'special', moveType: 'fire', moveName: 'flamethrower' });
        expect(fire).toMatchObject({ kind: 'projectile', type: 'fire', color: SPECIAL_ATTACK_EFFECTS.fire.color });

        const electric = getAttackDescriptor({ moveClass: 'special', moveType: 'electric' });
        expect(electric?.kind).toBe('beam');

        const fallback = getAttackDescriptor({ moveClass: 'special', moveType: 'type-desconhecido' });
        expect(fallback).toMatchObject({ type: 'normal', color: SPECIAL_ATTACK_EFFECTS.normal.color });
    });

    it('usa overrides nomeados sem espalhar condições pelo componente principal', () => {
        const energyBall = getAttackDescriptor({ moveClass: 'special', moveName: 'energy-ball', moveType: 'grass' });
        expect(energyBall?.color).toBe('#4ade80');
        const shadowBall = getAttackDescriptor({ moveClass: 'special', moveName: 'shadow-ball', moveType: 'ghost' });
        expect(shadowBall?.type).toBe('dark');
        const solarBeam = getAttackDescriptor({ moveClass: 'special', moveName: 'solar-beam', moveType: 'grass' });
        expect(solarBeam?.kind).toBe('beam');
    });
});

describe('CSS consolidado da cena', () => {
    it('define proporção estável, breakpoints e dimensões fluidas', () => {
        expect(CSS).toMatch(/aspect-ratio:\s*16\s*\/\s*9/);
        expect(CSS).toContain('clamp(');
        expect(CSS).toContain('@media (max-width: 640px)');
        expect(CSS).not.toMatch(/\.scene-hud\s*\{[^}]*min-width:\s*200px/);
        expect(SCENE_SOURCE).not.toContain('min-w-[200px]');
        expect(SCENE_SOURCE).not.toMatch(/getTerrainStyle/);
    });

    it('modo compacto usa mini cena quadrada na composição de três colunas (card — cena — card)', () => {
        // Grid de três colunas: card minmax(0,1fr) de cada lado, cena auto no centro
        expect(CSS).toMatch(/\.battle-arena-compact\s*\{[^}]*display:\s*grid/);
        expect(CSS).toMatch(/\.battle-arena-compact\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto\s+minmax\(0,\s*1fr\)/);
        // Telas estreitas: empilha (card — mini cena — card) para não esmagar as três colunas
        expect(CSS).toMatch(/@media \(max-width:\s*1023\.98px\)\s*\{\s*\n\s*\.battle-arena-compact\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
        // Mini cena aproximadamente quadrada, sem largura total nem teto de altura de faixa
        expect(CSS).toMatch(/\.scene-stage--compact\s*\{[^}]*aspect-ratio:\s*1\s*\/\s*1/);
        expect(CSS).toMatch(/\.scene-stage--compact\s*\{[^}]*width:\s*clamp\(140px,\s*14vw,\s*180px\)/);
        // sem teto de altura fixo (apenas `none` para neutralizar o base, nunca um valor fixo)
        expect(CSS).not.toMatch(/\.scene-stage--compact\s*\{[^}]*max-height:\s*[0-9]/);
        // Root compacto não usa mais o max-width de faixa (34/30/26rem)
        expect(CSS).not.toMatch(/\.battle-scene-root--compact\s*\{[^}]*max-width:\s*\d+(\.\d+)?rem/);
        expect(CSS).toMatch(/\.battle-scene-root--compact\s*\{[^}]*width:\s*auto/);
        // compacto não pode voltar ao max-width amplo legado de 42rem
        expect(CSS).not.toMatch(/\.battle-scene-root\s*\{[^}]*max-width:\s*42rem/);
        // compacto ocupa a largura toda em telas pequenas (bloco 640px vem por último no arquivo)
        const media640 = CSS.slice(CSS.indexOf('@media (max-width: 640px)'));
        expect(media640.length).toBeGreaterThan(0);
        expect(media640).toMatch(/\.battle-scene-root--compact[^}]*max-width:\s*100%/);
    });

    it('App monta a composição compacta em três colunas (card, cena, card)', () => {
        const app = readFileSync(join(process.cwd(), 'App.tsx'), 'utf-8');
        const arenaIdx = app.indexOf('battle-arena-compact');
        expect(arenaIdx).toBeGreaterThan(-1);
        const block = app.slice(arenaIdx, arenaIdx + 3000);
        const firstCard = block.indexOf('battle-arena-compact__card');
        const scene = block.indexOf('<BattleScene');
        const secondCard = block.indexOf('battle-arena-compact__card', firstCard + 1);
        expect(firstCard).toBeGreaterThan(-1);
        expect(scene).toBeGreaterThan(firstCard);
        expect(secondCard).toBeGreaterThan(scene);
    });

    it('sprites internos do compacto são proporcionais ao palco intermediário (sem mínimos fixos grandes)', () => {
        // P1/P2 escalam por cqw com mínimos baixos; os antigos clamp(76px,...)/clamp(64px,...)
        // ocupavam 63%/53% de um palco de 120px e faziam os sprites se sobreporem.
        expect(CSS).toMatch(/\.battle-scene-root--compact\s+\.scene-sprite--p1\s*\{[^}]*width:\s*clamp\(44px,\s*40cqw,\s*76px\)/);
        expect(CSS).toMatch(/\.battle-scene-root--compact\s+\.scene-sprite--p2\s*\{[^}]*width:\s*clamp\(36px,\s*33cqw,\s*64px\)/);
        expect(CSS).not.toMatch(/\.battle-scene-root--compact\s+\.scene-sprite--p1\s*\{[^}]*width:\s*clamp\(76px/);
        expect(CSS).not.toMatch(/\.battle-scene-root--compact\s+\.scene-sprite--p2\s*\{[^}]*width:\s*clamp\(64px/);
        // Efeitos ficam dentro do palco sem estourar: em palco de ~165px, 19%/22% dariam
        // ~31/36px, abaixo do piso antigo de 64px; os pisos compactos são baixos.
        expect(CSS).toMatch(/\.battle-scene-root--compact\s+\.impact-anchor\s*\{[^}]*width:\s*clamp\(28px,\s*21cqw,\s*40px\)/);
        expect(CSS).toMatch(/\.battle-scene-root--compact\s+\.attack-contact\s*\{[^}]*width:\s*clamp\(24px,\s*16cqw,\s*34px\)/);
        expect(CSS).toMatch(/\.battle-scene-root--compact\s+\.attack-effect--orb[^}]*width:\s*clamp\(16px,\s*9cqw,\s*24px\)/);
        // Regras gerais de sprite/impacto/efeito (maximizado) preservam os pisos atuais
        expect(CSS).toMatch(/\.scene-sprite--p1\s*\{[^}]*width:\s*clamp\(96px,\s*26%,\s*176px\)/);
        expect(CSS).toMatch(/\.impact-anchor\s*\{[^}]*width:\s*clamp\(64px,\s*19%,\s*128px\)/);
    });

    it('modo compacto oculta a HUD integrada e reduz os sprites', () => {
        expect(CSS).toMatch(/\.battle-scene-root--compact\s+\.scene-hud-layer\s*\{\s*display:\s*none/);
        expect(CSS).toMatch(/\.battle-scene-root--compact\s+\.scene-sprite--p1\s*\{/);
        expect(CSS).toMatch(/\.battle-scene-root--compact\s+\.scene-sprite--p2\s*\{/);
        // HUD só é renderizada no modo maximizado
        expect(SCENE_SOURCE).toContain('{isMaximized && hudP1 &&');
        expect(SCENE_SOURCE).toContain('{isMaximized && hudP2 &&');
        expect(SCENE_SOURCE).toContain('data-scene-layer="hud"');
    });

    it('sprites nos cards têm largura aproximada de 160px (10rem)', () => {
        // Busca pela classe w-40 h-40 (160px) usada no PokemonCard
        const pokemonCardSource = readFileSync(join(process.cwd(), 'components/PokemonCard.tsx'), 'utf-8');
        expect(pokemonCardSource).toContain('w-40 h-40');
    });

    it('modo maximizado preserva o palco grande com HUD completo', () => {
        expect(CSS).toMatch(/\.battle-scene-root--maximized\s*\{\s*max-width:\s*56rem/);
        expect(CSS).toMatch(/\.scene-stage--maximized\s*\{[^}]*min-height:\s*clamp\(/);
        expect(STYLES_SOURCE).toContain('scene-stage--maximized');
        expect(STYLES_SOURCE).toContain('battle-scene-root--maximized');
    });

    it('traz keyframes próprios para ataque físico, especial, impacto, desmaio e troca', () => {
        expect(CSS).toMatch(/@keyframes\s+attack-physical-p1/);
        expect(CSS).toMatch(/@keyframes\s+attack-physical-p2/);
        expect(CSS).toMatch(/@keyframes\s+fx-travel-p1/);
        expect(CSS).toMatch(/@keyframes\s+fx-travel-p2/);
        expect(CSS).toMatch(/@keyframes\s+fx-beam-p1/);
        expect(CSS).toMatch(/@keyframes\s+fx-beam-p2/);
        expect(CSS).toMatch(/@keyframes\s+impact-burst-pop/);
        expect(CSS).toMatch(/@keyframes\s+impact-crit-label/);
        expect(CSS).toMatch(/@keyframes\s+faint-drop/);
        expect(CSS).toMatch(/@keyframes\s+switch-exit-p1/);
        expect(CSS).toMatch(/@keyframes\s+switch-enter/);
    });

    it('a barra de HP não usa transition de width (evita animar para cima em perda)', () => {
        const hpFillRule = /\.hp-fill\s*\{([^}]*)\}/.exec(CSS)?.[1] ?? '';
        expect(hpFillRule).not.toMatch(/transition\s*:/);
        expect(CSS).toMatch(/\.hp-ghost\s*\{/);
    });

    it('respeita prefers-reduced-motion no CSS da cena', () => {
        expect(CSS).toMatch(/prefers-reduced-motion:\s*reduce/);
        expect(SCENE_SOURCE).not.toContain('Math.random');
    });
});

describe('TurnAnimator — metadados para o redesign', () => {
    const makeStep = (overrides: Partial<TurnStepResult> & Pick<TurnStepResult, 'state'>): TurnStepResult => ({
        logs: [],
        phase: 'before-action',
        ...overrides,
    });

    const runAnimation = async (promise: Promise<void>) => {
        await vi.runAllTimersAsync();
        await promise;
    };

    it('anota classe, tipo e nome do golpe físico/especial no passo de ataque', async () => {
        vi.useFakeTimers();
        try {
            const move = createMove({ name: 'flamethrower', displayName: 'Lança-Chamas', damageClass: 'special', type: 'fire' });
            const p1 = createPokemon({ id: 11, name: 'Atacante', selectedMove: move });
            const p2 = createPokemon({ id: 12, name: 'Alvo' });
            const state = createBattleState([p1], [p2]);
            const uiActions = { setAnimationState: vi.fn() };
            const step = makeStep({ state, phase: 'before-action', activeActorId: 11, actionType: 'move' });

            await runAnimation(TurnAnimator.processStep(step, uiActions, 1));

            expect(uiActions.setAnimationState.mock.calls[0][0]).toMatchObject({
                id: 11,
                type: 'attack',
                moveClass: 'special',
                moveType: 'fire',
                moveName: 'flamethrower',
            });
        } finally {
            vi.useRealTimers();
        }
    });

    it('propaga critical do evento de dano (e da linha de crítico) para a animação de dano', async () => {
        vi.useFakeTimers();
        try {
            const move = createMove({ name: 'flamethrower', displayName: 'Lança-Chamas', damageClass: 'special', type: 'fire' });
            const p1 = createPokemon({ id: 21, name: 'Atacante', selectedMove: move });
            const p2 = createPokemon({ id: 22, name: 'Alvo', hp: 200, maxHP: 200 });
            const state = createBattleState([p1], [p2]);
            const logs = [];
            logMoveUsed(logs, p1, move, state);
            logDirectDamage(logs, p2, 90, true);
            logCriticalHit(logs, p2);

            const uiActions = { setAnimationState: vi.fn() };
            const step = makeStep({ state, phase: 'after-action', logs, targetId: 22, damageDealt: true });

            await runAnimation(TurnAnimator.processStep(step, uiActions, 1));

            const damageState = uiActions.setAnimationState.mock.calls
                .map(call => call[0])
                .find(value => value?.type === 'damage');
            expect(damageState).toMatchObject({
                id: 22,
                type: 'damage',
                critical: true,
                moveClass: 'special',
                moveType: 'fire',
            });
        } finally {
            vi.useRealTimers();
        }
    });

    it('não marca critical quando o dano é normal e mantém a assinatura mínima', async () => {
        vi.useFakeTimers();
        try {
            const p1 = createPokemon({ id: 31, name: 'Atacante' });
            const p2 = createPokemon({ id: 32, name: 'Alvo', hp: 200, maxHP: 200 });
            const state = createBattleState([p1], [p2]);
            const logs = [];
            logDirectDamage(logs, p2, 12, false);

            const uiActions = { setAnimationState: vi.fn() };
            const step = makeStep({ state, phase: 'after-action', logs, targetId: 32, damageDealt: true });

            await runAnimation(TurnAnimator.processStep(step, uiActions, 1));

            const damageState = uiActions.setAnimationState.mock.calls
                .map(call => call[0])
                .find(value => value?.type === 'damage');
            expect(damageState).toEqual({ id: 32, type: 'damage' });
        } finally {
            vi.useRealTimers();
        }
    });
});
