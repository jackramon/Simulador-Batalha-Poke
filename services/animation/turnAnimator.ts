
import { TurnStepResult } from '../engine/coordinator';
import { prefersReducedMotion } from '../../utils/motionPreference';
import {
    findDirectDamageEvent,
    findMoveUsedEvent,
    readResidualAnimationLog,
    readStatusBlockLog,
} from '../../utils/battleLogEvents';
import {
    ATTACK_PHASE_MS, DAMAGE_PHASE_MS,
    MEGA_BEAMS_MS, MEGA_BURST_MS, MEGA_COCOON_MS, MEGA_HIGH_SPEED_THRESHOLD,
} from '../../components/animations/animationTimeline';
import type { BattleAnimationState, BattleLogStatus, MegaAnimationPhase, Pokemon } from '../../types';
import AudioManager from '../audio/AudioManager';
import { getTwoTurnPhase } from '../engine/twoTurn';

// Interface para as ações de UI necessárias pelo animador
// Isso mantém o animador desacoplado da implementação específica do React
export interface AnimationUIActions {
    setAnimationState: (state: BattleAnimationState | null) => void;
}

const MOVE_CLASSES = new Set(['physical', 'special', 'status']);

const normalizeMoveClass = (value: string | undefined): BattleAnimationState['moveClass'] => {
    if (value && MOVE_CLASSES.has(value)) return value as BattleAnimationState['moveClass'];
    return undefined;
};

/** Teto do pré-carregamento da sprite Mega: imagem travada não pode travar a batalha. */
const MEGA_PRELOAD_TIMEOUT_MS = 3000;

/**
 * Pré-carrega as três URLs da forma Mega antes de qualquer frame da animação,
 * para a troca no pico do casulo não piscar. Resolve `false` em erro, timeout
 * ou abort — qualquer falha vira troca direta (comportamento atual), nunca
 * bloqueio do turno.
 */
const preloadMegaSprites = (urls: string[], signal?: AbortSignal): Promise<boolean> => new Promise(resolve => {
    if (typeof Image === 'undefined' || urls.some(url => !url)) {
        resolve(false);
        return;
    }
    let settled = false;
    let remaining = urls.length;
    const timer = setTimeout(() => finish(false), MEGA_PRELOAD_TIMEOUT_MS);
    const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        resolve(ok && !signal?.aborted);
    };
    const onAbort = () => finish(false);
    signal?.addEventListener('abort', onAbort, { once: true });
    for (const url of urls) {
        const img = new Image();
        img.onload = () => { remaining -= 1; if (remaining <= 0) finish(true); };
        img.onerror = () => finish(false);
        img.src = url;
    }
});

/** Fases da transformação Mega: feixes convergindo → casulo de luz → explosão. */
const MEGA_PHASES: Array<[MegaAnimationPhase, number]> = [
    ['beams', MEGA_BEAMS_MS],
    ['cocoon', MEGA_COCOON_MS],
    ['burst', MEGA_BURST_MS],
];

const findActor = (step: TurnStepResult, actorId: number): Pokemon | null => {
    if (step.state.currentPokemon1?.id === actorId) return step.state.currentPokemon1;
    if (step.state.currentPokemon2?.id === actorId) return step.state.currentPokemon2;
    return null;
};

// Atrasos visuais por impedimento de movimento — iguais aos do caminho legado por texto.
const STATUS_BLOCK_DELAYS: Record<BattleLogStatus, number> = {
    paralysis: 1000,
    sleep: 1200,
    freeze: 1000,
    confusion: 1200,
    infatuation: 1200,
    flinch: 800,
};

export class TurnAnimator {
    /**
     * Processa um passo do turno e executa animações visuais apropriadas.
     * Retorna uma Promise que resolve quando a animação termina.
     * GARANTIA: Sempre resolve, nunca rejeita ou trava, para não bloquear o loop do jogo.
     *
     * Prioriza os metadados semânticos de `LogEntry.event` e usa a interpretação de
     * texto apenas como fallback de logs antigos (sem metadados).
     */
    static async processStep(
        step: TurnStepResult,
        uiActions: AnimationUIActions,
        playbackSpeed: number = 1,
        signal?: AbortSignal,
    ): Promise<void> {
        const isActive = () => !signal?.aborted;
        const setAnimation = (value: Parameters<AnimationUIActions['setAnimationState']>[0]) => {
            if (isActive()) uiActions.setAnimationState(value);
        };
        const wait = (delay: number): Promise<boolean> => {
            if (!isActive()) return Promise.resolve(false);
            return new Promise(resolve => {
                const finish = (completed: boolean) => {
                    clearTimeout(timer);
                    signal?.removeEventListener('abort', onAbort);
                    resolve(completed && isActive());
                };
                const onAbort = () => finish(false);
                const timer = setTimeout(() => finish(true), delay);
                signal?.addEventListener('abort', onAbort, { once: true });
            });
        };
        try {
            if (!isActive()) return;
            // Movimento reduzido: conclui o passo imediatamente, sem atrasos nem escrita visual.
            if (prefersReducedMotion()) return;
            const active1 = step.state.currentPokemon1;
            const active2 = step.state.currentPokemon2;

            // --- FASE: ANTES DA AÇÃO (Animação de Ataque ou Falha por Status) ---
            if (step.phase === 'before-action') {
                const moveUsedEvent = findMoveUsedEvent(step.logs);
                const isMoveAction = step.actionType === 'move' || (step.actionType === undefined && moveUsedEvent !== null);
                const actorId = step.activeActorId ?? moveUsedEvent?.actorId ?? null;
                if (isMoveAction && actorId) {
                    const actor = findActor(step, actorId);
                    const selected = actor?.selectedMove ?? null;
                    const moveClass = moveUsedEvent?.moveClass ?? normalizeMoveClass(selected?.damageClass);
                    const moveType = moveUsedEvent?.moveType ?? selected?.type;
                    const moveName = moveUsedEvent?.moveName ?? selected?.name;
                    // O turno de recarga/descanso (Hiper Raio etc.) não é ataque:
                    // o Pokémon apenas passa a vez, sem animação de ataque nem de impacto.
                    if (moveName === 'recharge') return;
                    // --- MEGA EVOLUÇÃO (só visual, antes do golpe) ---
                    // A metadata vem do passo before-action do coordenador e
                    // espelha as guardas do motor; a execução (e a troca real
                    // de sprite/stats/habilidade) só acontece depois, quando o
                    // loop do turno retoma o generator. Como cada passo é
                    // aguardado, dois Megas no mesmo turno animam um de cada
                    // vez, na ordem em que a lógica resolve as ações. E como o
                    // turno está em resolução (waitingForAction), a entrada do
                    // jogador já está travada — e este bloco sempre destrava:
                    // qualquer falha (preload, SFX, abort) cai para a troca
                    // direta e o passo continua, nunca trava a batalha.
                    // Replay em velocidade alta: troca direta, sem animação.
                    const mega = step.megaEvolution;
                    let playedMegaUrls: BattleAnimationState['megaSpriteUrls'];
                    if (mega && mega.actorId === actorId && playbackSpeed < MEGA_HIGH_SPEED_THRESHOLD) {
                        try {
                            const megaSpriteUrls = {
                                spriteUrl: mega.spriteUrl,
                                backSpriteUrl: mega.backSpriteUrl,
                                pixelSpriteUrl: mega.pixelSpriteUrl,
                            };
                            const preloaded = await preloadMegaSprites(
                                [mega.spriteUrl, mega.backSpriteUrl, mega.pixelSpriteUrl],
                                signal,
                            );
                            if (!isActive()) return;
                            if (preloaded) {
                                playedMegaUrls = megaSpriteUrls;
                                try { AudioManager.playSfx('mega-evolution'); } catch { /* SFX nunca bloqueia o turno */ }
                                for (const [megaPhase, duration] of MEGA_PHASES) {
                                    setAnimation({ id: actorId, type: 'mega', megaPhase, megaSpriteUrls });
                                    if (!await wait(duration / playbackSpeed)) return;
                                }
                                setAnimation(null);
                            }
                            // Sem preload: troca direta atual (a execução aplica a Mega em seguida).
                        } catch {
                            setAnimation(null);
                        }
                    }
                    // Sob recuo (flinch) o golpe é bloqueado na execução
                    // (preMoveValidation): sem animação de ataque — apenas a de
                    // recuo, detectada pelo impedimento de status logo abaixo.
                    // No passo vivo do coordenador o recuo ainda está em
                    // `actor.isFlinched`; o log estruturado cobre passos que já
                    // o trazem no próprio passo.
                    const flinched = actor?.isFlinched === true || step.logs.some(logEntry => {
                        const block = readStatusBlockLog(logEntry);
                        return block?.type === 'flinch' && block.targetId === actorId;
                    });
                    if (!flinched) {
                        const attackState: BattleAnimationState = { id: actorId, type: 'attack' };
                        if (moveClass) attackState.moveClass = moveClass;
                        if (moveType) attackState.moveType = moveType;
                        if (moveName) attackState.moveName = moveName;
                        // Movimentos de dois turnos: o primeiro turno só carrega (sem dano/deslocamento),
                        // a liberação acontece no turno seguinte (chargingMove já armado no estado).
                        const chargePhase = getTwoTurnPhase(actor, moveName, step.state);
                        if (chargePhase) attackState.chargePhase = chargePhase;
                        // Logo após a Mega animada, o estado pré-execução ainda é o
                        // Pokémon base: carregar a forma Mega no estado de ataque
                        // mantém a imagem revelada até o motor aplicar a evolução
                        // (sem piscar de volta para a sprite base).
                        if (playedMegaUrls) {
                            attackState.megaSpriteUrls = playedMegaUrls;
                            attackState.megaPhase = 'burst';
                        }
                        setAnimation(attackState);
                        if (!await wait(ATTACK_PHASE_MS / playbackSpeed)) return;
                        setAnimation(null);
                    }
                }
            }

            // --- DETECÇÃO DE INTERRUPÇÃO POR STATUS (Paralisia/Sono/Congelamento/Confusão/Paixão/Recuo) ---
            // Metadados primeiro; o texto é apenas fallback de logs antigos.
            let statusInterruption = false;

            for (const log of step.logs) {
                let animType: 'paralysis' | 'sleep' | 'freeze' | 'confusion' | 'infatuation' | 'flinch' | null = null;
                let delay = 1000;
                let victimId: number | null = step.activeActorId ?? null;

                if (log.event) {
                    // Metadado presente: prevalece sobre o texto, mesmo quando o texto é ambíguo.
                    const structured = readStatusBlockLog(log);
                    if (!structured) continue;
                    animType = structured.type;
                    delay = STATUS_BLOCK_DELAYS[structured.type];
                    victimId = structured.targetId;
                } else {
                    // Fallback legado: interpretação do texto em português (e inglês histórico).
                    // Paralisia
                    if (log.message.includes('está paralisado e não pode se mover') || log.message.includes('is paralyzed! can\'t move')) {
                        animType = 'paralysis';
                        delay = 1000;
                    }
                    // Sono
                    else if (log.message.includes('está dormindo') || log.message.includes('is fast asleep')) {
                        animType = 'sleep';
                        delay = 1200;
                    }
                    // Congelamento
                    else if (log.message.includes('está congelado') || log.message.includes('is frozen solid')) {
                        animType = 'freeze';
                        delay = 1000;
                    }
                    // Confusão
                    else if (log.message.includes('está confuso') || log.message.includes('is confused') || log.message.includes('se feriu na confusão') || log.message.includes('hurt itself in confusion')) {
                        animType = 'confusion';
                        delay = 1200;
                    }
                    // Paixão (Infatuation)
                    else if (log.message.includes('está apaixonado') || log.message.includes('is in love') || log.message.includes('imobilizado pelo amor')) {
                        animType = 'infatuation';
                        delay = 1200;
                    }
                    // Recuo (Flinch)
                    else if (log.message.includes('recuou e não atacou') || log.message.includes('flinched and couldn\'t move')) {
                        animType = 'flinch';
                        delay = 800; // Recuo é um pouco mais rápido
                    }

                    if (!animType) continue;

                    // Tenta identificar quem sofreu o status pelo nome, quando o passo não traz o ator.
                    if (!victimId) {
                        if (active1 && log.message.includes(active1.name)) victimId = active1.id;
                        else if (active2 && log.message.includes(active2.name)) victimId = active2.id;
                    }
                }

                if (animType && victimId !== null) {
                    setAnimation({ id: victimId, type: animType });
                    if (!await wait(delay / playbackSpeed)) return;
                    setAnimation(null);
                    statusInterruption = true;
                    break; // Anima apenas uma vez por passo para não travar
                }
            }

            // --- FASE: APÓS AÇÃO (Animação de Dano) ---
            // Só anima dano se não foi um turno de interrupção por status (evita conflito visual)
            if (step.phase === 'after-action' && !statusInterruption) {
                const damageEvent = findDirectDamageEvent(step.logs);
                const targetId = step.targetId ?? damageEvent?.targetId ?? null;
                const hasDamage = step.damageDealt === true || damageEvent !== null;
                if (hasDamage && targetId !== null) {
                    const moveUsedEvent = findMoveUsedEvent(step.logs);
                    const critical = damageEvent?.critical === true
                        || step.logs.some(entry => entry.event?.kind === 'critical-hit')
                        || step.logs.some(entry => !entry.event && entry.message.includes('Um acerto crítico'));
                    const damageState: BattleAnimationState = { id: targetId, type: 'damage' };
                    if (critical) damageState.critical = true;
                    if (moveUsedEvent?.moveClass) damageState.moveClass = moveUsedEvent.moveClass;
                    if (moveUsedEvent?.moveType) damageState.moveType = moveUsedEvent.moveType;
                    if (moveUsedEvent?.moveName) damageState.moveName = moveUsedEvent.moveName;
                    setAnimation(damageState);
                    if (!await wait(DAMAGE_PHASE_MS / playbackSpeed)) return;
                    setAnimation(null);
                } else {
                    // Pequeno delay para leitura se não houver dano
                    if (!await wait(800 / playbackSpeed)) return;
                }
            }

            // --- FASE: FIM DO TURNO (Dano Residual / Status) ---
            else if (step.phase === 'turn-end') {
                for (const log of step.logs) {
                    let targetId: number | null = null;
                    let animType: 'poison' | 'burn' | null = null;

                    if (log.event) {
                        // Metadado presente: prevalece sobre o texto (mesmo quando não é residual).
                        const structured = readResidualAnimationLog(log);
                        if (!structured) continue;
                        targetId = structured.targetId;
                        animType = structured.type;
                    } else {
                        // Fallback legado por texto: "sofreu ... dano devido a ..."
                        if (log.message.includes('sofreu') && log.message.includes('dano devido')) {
                            if (log.message.includes('Veneno') || log.message.includes('Tóxico')) {
                                animType = 'poison';
                            } else if (log.message.includes('Queimadura')) {
                                animType = 'burn';
                            }

                            if (animType) {
                                // Tenta identificar o alvo pelo nome no log
                                if (active1 && log.message.includes(active1.name)) targetId = active1.id;
                                else if (active2 && log.message.includes(active2.name)) targetId = active2.id;
                            }
                        }
                    }

                    if (targetId !== null && animType) {
                        setAnimation({ id: targetId, type: animType });
                        if (!await wait(1000 / playbackSpeed)) return;
                        setAnimation(null);
                    }
                }
            }
        } catch (error) {
            console.error("Erro no TurnAnimator:", error);
            // Fallback: garante que o estado de animação seja limpo se algo der errado
            setAnimation(null);
        }
    }
}
