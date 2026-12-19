import { CSSProperties } from 'react';

/** Ataque especial: antecipação/carga no atacante antes do projétil ou feixe. */
export const getSpecialAttackAnimation = (isPlayer: boolean): { className: string; style: CSSProperties } => {
    return { className: isPlayer ? 'anim-cast-p1' : 'anim-cast-p2', style: {} };
};
