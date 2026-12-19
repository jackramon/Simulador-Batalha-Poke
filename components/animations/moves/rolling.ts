import { CSSProperties } from 'react';


export const getRollingAnimation = (isAttacking: boolean, isPlayer: boolean) => {
  if (isAttacking) {
    return { className: isPlayer ? 'animate-roll-right' : 'animate-roll-left' };
  }
  return {};
};