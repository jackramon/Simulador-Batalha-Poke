import { CSSProperties } from 'react';


export const getFlyAnimation = (isCharging: boolean, isAttacking: boolean, isPlayer: boolean) => {
  if (isAttacking) {
    // Turno 2: Atacando (Descendo do céu)
    if (isCharging) {
      return { className: isPlayer ? 'animate-fly-crash-right' : 'animate-fly-crash-left' };
    }
    // Turno 1: Iniciando o golpe (Subindo)
    return { className: 'animate-fly-up' };
  }

  // Estado contínuo de carregamento (Voando alto)
  if (isCharging) {
    return {
      style: {
        transform: 'translateY(-150%) scale(0.5)',
        opacity: 0,
        transition: 'transform 0.5s, opacity 0.5s'
      } as CSSProperties
    };
  }

  return {};
};