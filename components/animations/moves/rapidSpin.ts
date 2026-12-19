import { CSSProperties } from 'react';


export const getRapidSpinAnimation = (isAttacking: boolean) => {
  if (isAttacking) {
    return { className: 'animate-spin-fast' };
  }
  return {};
};