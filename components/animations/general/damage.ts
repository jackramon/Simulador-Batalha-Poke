import { CSSProperties } from 'react';

/** Dano no alvo: tremor/faísca; o crítico usa uma variante mais intensa. */
export const getDamageAnimation = (critical = false): { className: string; style: CSSProperties } => {
    return {
        className: critical ? 'anim-damage-flash anim-damage-crit' : 'anim-damage-flash',
        style: {},
    };
};
