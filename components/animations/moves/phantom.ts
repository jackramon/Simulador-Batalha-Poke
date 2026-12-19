import { CSSProperties } from 'react';


export const getPhantomAnimation = (isCharging: boolean, isAttacking: boolean) => {
  // Turno de ataque (ou Teleport)
  if (isAttacking) {
    return { className: 'animate-phantom-fade' };
  }

  // Estado de carregamento (Phantom Force / Shadow Force) - Fica invisível/fantasma
  if (isCharging) {
    return {
      style: {
        opacity: 0.2,
        filter: 'grayscale(1) blur(1px)',
        transition: 'opacity 0.5s, filter 0.5s'
      } as CSSProperties
    };
  }

  return {};
};