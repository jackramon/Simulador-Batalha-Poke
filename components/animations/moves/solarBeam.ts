import { CSSProperties } from 'react';


export const getSolarBeamAnimation = (isCharging: boolean, isAttacking: boolean, isPlayer: boolean) => {
  // Turno 1 / Estado de Carga: Brilhando (a armação nunca dispara o raio)
  if (isCharging) {
    return { className: 'animate-solar-charge' };
  }

  // Turno 2: Disparo
  if (isAttacking) {
    return { className: isPlayer ? 'animate-solar-shoot-right' : 'animate-solar-shoot-left' };
  }

  return {};
};