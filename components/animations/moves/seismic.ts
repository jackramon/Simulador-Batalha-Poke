import { CSSProperties } from 'react';


export const getSeismicAnimation = (isAttacking: boolean) => {
  if (isAttacking) {
    return { className: 'animate-seismic' };
  }
  return {};
};