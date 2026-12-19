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
