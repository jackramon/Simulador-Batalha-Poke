import { CSSProperties } from 'react';


export const getStompAnimation = (isAttacking: boolean) => {
  if (isAttacking) {
    return { className: 'animate-stomp' };
  }
  return {};
};