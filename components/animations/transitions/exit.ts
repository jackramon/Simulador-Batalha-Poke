import { CSSProperties } from 'react';


export const getExitAnimation = (isPlayer: boolean): { className: string; style: CSSProperties } => {
    return { className: isPlayer ? 'anim-exit-p1' : 'anim-exit-p2', style: {} };
};