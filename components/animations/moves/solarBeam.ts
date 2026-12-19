import { CSSProperties } from 'react';


export const getSolarBeamAnimation = (isCharging: boolean, isAttacking: boolean, isPlayer: boolean) => {
  if (isAttacking) {
    // Turno 2: Disparo
    return { className: isPlayer ? 'animate-solar-shoot-right' : 'animate-solar-shoot-left' };
  }

  // Turno 1 / Estado de Carga: Brilhando
  if (isCharging) {
    return { className: 'animate-solar-charge' };
  }

  return {};
};