import { CSSProperties } from 'react';


export const getDigAnimation = (isCharging: boolean, isAttacking: boolean, isPlayer: boolean) => {
  if (isAttacking) {
    // Turno 2: Atacando (Saindo do buraco)
    if (isCharging) {
      return { className: 'animate-dig-up' };
    }
    // Turno 1: Iniciando o golpe (Entrando no buraco)
    return { className: 'animate-dig-down' };
  }

  // Estado contínuo de carregamento (Escondido no buraco)
  if (isCharging) {
    return {
      style: {
        transform: 'translateY(150%) scale(0.8)',
        opacity: 0,
        transition: 'transform 0.5s, opacity 0.5s'
      } as CSSProperties
    };
  }

  return {};
};