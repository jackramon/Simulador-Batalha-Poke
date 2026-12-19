
import { CSSProperties } from 'react';


export const getFlinchAnimation = (isPlayer: boolean) => {
  return { className: isPlayer ? 'anim-flinch-p1' : 'anim-flinch-p2' };
};
