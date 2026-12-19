import { CSSProperties } from 'react';


export const getEntryAnimation = (isPlayer: boolean): { className: string; style: CSSProperties } => {
    return { className: 'anim-enter', style: {} };
};