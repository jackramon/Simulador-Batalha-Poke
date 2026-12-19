import { CSSProperties } from 'react';


export const getDiveAnimation = (isCharging: boolean, isAttacking: boolean, isPlayer: boolean) => {
  if (isAttacking) {
    // Turno 2: Atacando (Surgindo da água)
    if (isCharging) {
      return { className: 'animate-dive-up' };
    }
    // Turno 1: Iniciando o golpe (Mergulhando)
    return { className: 'animate-dive-down' };
  }

  // Estado contínuo de carregamento (Submerso)
  if (isCharging) {
    return {
      style: {
        transform: 'translateY(150%) scale(0.8)',
        opacity: 0.7,
        filter: 'brightness(0.8) sepia(1) hue-rotate(190deg) saturate(3)',
        transition: 'transform 0.5s, opacity 0.5s, filter 0.5s'
      } as CSSProperties
    };
  }

  return {};
};