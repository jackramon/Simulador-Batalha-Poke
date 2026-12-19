import { CSSProperties } from 'react';


export const getBodySlamAnimation = (isAttacking: boolean) => {
  if (isAttacking) {
    return { className: 'animate-body-slam' };
  }
  return {};
};