import { CSSProperties } from 'react';


export const getBounceAnimation = (isCharging: boolean, isAttacking: boolean, isPlayer: boolean) => {
  if (isAttacking) {
    // Turno 2: Atacando (Caindo e quicando)
    if (isCharging) {
      return { className: isPlayer ? 'animate-bounce-crash-right' : 'animate-bounce-crash-left' };
    }
    // Turno 1: Iniciando o golpe (Saltando)
    return { className: 'animate-bounce-up' };
  }

  // Estado contínuo de carregamento (No ar)
  if (isCharging) {
    return {
      style: {
        transform: 'translateY(-150%) scale(0.9)',
        opacity: 0,
        transition: 'transform 0.5s, opacity 0.5s'
      } as CSSProperties
    };
  }

  return {};
};