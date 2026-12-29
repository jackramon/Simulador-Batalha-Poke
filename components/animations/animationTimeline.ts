/**
 * Timeline coordenada da cena de batalha.
 *
 * Fonte única das durações e das fases usadas pelo TurnAnimator, pelos
 * componentes visuais (AttackEffect/ImpactEffect/HealthBar/SwitchTransition/
 * FaintTransition) e pelo CSS consolidado (`battleScene.css`). Os valores são
 * apenas apresentação: nada aqui altera motor, PRNG, replay ou regras.
 */

export const ATTACK_PHASE_MS = 620;
export const DAMAGE_PHASE_MS = 1300;
export const DAMAGE_FLASH_MS = 360;

// HP: atraso curto depois do impacto, descida progressiva e ghost bar atrasada.
export const HP_DROP_DELAY_MS = 160;
export const HP_ANIM_MS = 620;
export const HP_GHOST_DELAY_MS = 420;
export const HP_GHOST_MS = 520;
export const HP_TICK_MS = 20;

// Troca e desmaio.
export const SWITCH_EXIT_MS = 480;
export const SWITCH_THROW_MS = 600;
export const SWITCH_ENTER_MS = 420;
export const FAINT_MS = 1100;
export const CRITICAL_BADGE_MS = 900;

// Mega Evolução (só apresentação): feixes → casulo (troca no pico) → explosão.
export const MEGA_BEAMS_MS = 600;
export const MEGA_COCOON_MS = 1000;
export const MEGA_BURST_MS = 800;
export const MEGA_TOTAL_MS = MEGA_BEAMS_MS + MEGA_COCOON_MS + MEGA_BURST_MS;
export const MEGA_SWAP_AT_MS = MEGA_BEAMS_MS + MEGA_COCOON_MS;
/** Acima desta velocidade de replay a Mega é troca direta, sem animação. */
export const MEGA_HIGH_SPEED_THRESHOLD = 2;

export type PhysicalAttackStepName = 'windup' | 'advance' | 'contact' | 'recoil' | 'settle';

export interface AttackTimelineStep<Phase extends string> {
    /** Fração normalizada (0–1) da duração total da fase de ataque. */
    at: number;
    phase: Phase;
}

/**
 * Ataque físico: antecipação → avanço até o alvo → contato → recuo → acomodação.
 * O contato acontece antes do recuo e o impacto/HP entram na fase de dano.
 */
export const PHYSICAL_ATTACK_STEPS: AttackTimelineStep<PhysicalAttackStepName>[] = [
    { at: 0, phase: 'windup' },
    { at: 0.14, phase: 'advance' },
    { at: 0.45, phase: 'contact' },
    { at: 0.56, phase: 'recoil' },
    { at: 0.9, phase: 'settle' },
];

export type SpecialAttackStepName = 'charge' | 'travel' | 'impact';

/**
 * Ataque especial: carga curta no atacante → projétil/feixe viaja até o alvo →
 * impacto (a explosão/rajada no alvo abre a fase de dano).
 */
export const SPECIAL_ATTACK_STEPS: AttackTimelineStep<SpecialAttackStepName>[] = [
    { at: 0, phase: 'charge' },
    { at: 0.28, phase: 'travel' },
    { at: 0.88, phase: 'impact' },
];

/** Curva de desaceleração usada na interpolação do HP. */
export const easeOutCubic = (t: number): number => {
    const clamped = Math.min(1, Math.max(0, t));
    return 1 - Math.pow(1 - clamped, 3);
};

/** Interpola o HP entre dois valores, sempre respeitando os limites. */
export const interpolateHp = (from: number, to: number, progress: number): number => {
    const eased = easeOutCubic(progress);
    return from + (to - from) * eased;
};
