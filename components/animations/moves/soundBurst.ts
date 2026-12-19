import { CSSProperties } from 'react';


export const getSoundBurstAnimation = (isAttacking: boolean) => {
  if (isAttacking) {
    return { className: 'animate-sound-burst' };
  }
  return {};
};