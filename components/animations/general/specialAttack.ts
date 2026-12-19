import { CSSProperties } from 'react';


export const getSpecialAttackAnimation = (isPlayer: boolean): { className: string; style: CSSProperties } => {
  return { className: isPlayer ? 'anim-special-p1' : 'anim-special-p2', style: {} };
};