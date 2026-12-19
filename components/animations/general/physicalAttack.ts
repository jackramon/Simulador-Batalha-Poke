import { CSSProperties } from 'react';


export const getPhysicalAttackAnimation = (isPlayer: boolean): { className: string; style: CSSProperties } => {
  return { className: isPlayer ? 'animate-lunge-right' : 'animate-lunge-left', style: {} };
};