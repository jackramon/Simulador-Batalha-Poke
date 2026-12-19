import { CSSProperties } from 'react';


export const getMinimizeAnimation = (isAttacking: boolean) => {
  if (isAttacking) {
    return { className: 'animate-minimize' };
  }
  return {};
};