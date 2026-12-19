import { CSSProperties } from 'react';

/** Ataque físico: avanço até o alvo, contato e recuo (keyframes em battleScene.css). */
export const getPhysicalAttackAnimation = (isPlayer: boolean): { className: string; style: CSSProperties } => {
    return { className: isPlayer ? 'anim-physical-p1' : 'anim-physical-p2', style: {} };
};
