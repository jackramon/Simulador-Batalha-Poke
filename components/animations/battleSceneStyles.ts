/**
 * Helpers visuais da cena de batalha (somente apresentação).
 *
 * Layout e composição vivem em `battleScene.css`; aqui ficam os construtores de
 * classes/atributos e os estilos derivados do estado semântico (classe do golpe,
 * crítico, lado). Nenhum valor é consumido pelo motor.
 */

export const SCENE_LAYER_ORDER = ['scenery', 'ground', 'pokemon', 'effects', 'hud', 'controls'] as const;
export type SceneLayer = (typeof SCENE_LAYER_ORDER)[number];

export const getSceneRootClass = (isMaximized: boolean): string =>
    `battle-scene-root ${isMaximized ? 'battle-scene-root--maximized' : 'battle-scene-root--compact'}`;

export const getStageClass = (isMaximized: boolean): string =>
    `scene-stage ${isMaximized ? 'scene-stage--maximized' : 'scene-stage--compact'}`;

export type AttackVisualKind = 'physical' | 'special' | 'status' | null;

export const resolveAttackKind = (
    animationType: string | null | undefined,
    moveClass: string | undefined,
): AttackVisualKind => {
    if (animationType !== 'attack') return null;
    if (moveClass === 'physical') return 'physical';
    if (moveClass === 'special') return 'special';
    if (moveClass === 'status') return 'status';
    return 'special';
};

export const getSpriteClass = (params: {
    side: 'p1' | 'p2';
    phase: string;
    attackKind: AttackVisualKind;
    animationClass?: string;
    fainting?: boolean;
}): string => {
    const classes = ['scene-sprite', `scene-sprite--${params.side}`];
    if (params.fainting) classes.push('scene-sprite--fainting');
    if (params.animationClass) classes.push(params.animationClass);
    return classes.join(' ').trim();
};

/** Posição percentual dos sprites (mantida em CSS; usada apenas como referência). */
export const SPRITE_ANCHORS = {
    p1: { left: '26%', top: '64%' },
    p2: { left: '74%', top: '36%' },
} as const;

export interface SunPosition {
    /** Turnos restantes do clima, limitados à janela da travessia (1–5). */
    remaining: number;
    /** Etapa da travessia: 1 (nasce à direita) a 5 (se põe à esquerda). */
    stage: number;
    centerX: number;
    centerY: number;
}

const SUN_TRACK: ReadonlyArray<{ stage: number; centerX: number; centerY: number }> = [
    { stage: 1, centerX: 88, centerY: 14 },
    { stage: 2, centerX: 72, centerY: 20 },
    { stage: 3, centerX: 56, centerY: 22 },
    { stage: 4, centerX: 40, centerY: 20 },
    { stage: 5, centerX: 24, centerY: 14 },
];

/**
 * Trajetória do Sol Forte: o contador de turnos restantes do clima
 * (weatherTurns) vai de 5 a 1 ao longo da batalha; o sol nasce no canto
 * superior direito na primeira etapa e se põe no canto superior esquerdo na
 * última. Valores acima de 5 (Rocha de Calor, 8 turnos) ficam na primeira
 * posição; ausentes/inválidos caem na última, como os consumidores antigos.
 * Função pura de apresentação — nenhum valor entra no motor ou no replay.
 */
export const getSunPosition = (weatherTurns?: number): SunPosition => {
    const finite = typeof weatherTurns === 'number' && Number.isFinite(weatherTurns) ? weatherTurns : 1;
    const remaining = Math.min(5, Math.max(1, Math.round(finite)));
    const point = SUN_TRACK[5 - remaining];
    return { remaining, stage: point.stage, centerX: point.centerX, centerY: point.centerY };
};
