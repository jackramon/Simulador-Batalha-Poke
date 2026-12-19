import React, { CSSProperties } from 'react';

interface BaseProjectileProps {
  color: string;
  coreColor: string;
  particleColor: string;
  type: 'orb' | 'blob';
  isPlayer: boolean;
}

/**
 * Projétil especial. As cores chegam via CSS custom properties
 * (definidas em battleScene.css) para manter os estilos centralizados.
 */
export const BaseProjectile: React.FC<BaseProjectileProps> = ({
  color,
  coreColor,
  particleColor,
  type,
  isPlayer
}) => {
  const style = {
    '--proj-color': color,
    '--proj-core': coreColor,
    '--proj-particle': particleColor,
  } as CSSProperties;

  const containerClass = `projectile-container ${isPlayer ? 'projectile-p1' : 'projectile-p2'}`;
  const coreClass = type === 'blob' ? 'projectile-core projectile-blob' : 'projectile-core';

  return (
    <div className={containerClass} style={style} aria-hidden="true">
      <div className={coreClass}></div>
      <div className="projectile-trail"></div>
    </div>
  );
};
