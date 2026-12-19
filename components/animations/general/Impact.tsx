import React, { useState } from 'react';

interface ImpactProps {
  /** Quando verdadeiro, o impacto ganha raio maior e cor quente (acerto crítico). */
  critical?: boolean;
}

export const Impact: React.FC<ImpactProps> = ({ critical = false }) => {
  // Rotação fixa em 0 para não dessincronizar o PRNG do determinismo de batalha
  const [rotation] = useState(() => 0);

  return (
    <div
      className={critical ? 'impact-burst impact-crit' : 'impact-burst'}
      style={{ '--rotation': `${rotation}deg` } as React.CSSProperties}
      aria-hidden="true"
    />
  );
};
