import React from 'react';
import { SideHazards } from '../../../types';

interface ScreensProps {
  hazards?: SideHazards;
}


export const Screens: React.FC<ScreensProps> = ({ hazards }) => {
  if (!hazards) return null;

  const hasReflect = hazards.reflect > 0;
  const hasLightScreen = hazards.lightScreen > 0;
  const hasAuroraVeil = hazards.auroraVeil > 0;

  if (!hasReflect && !hasLightScreen && !hasAuroraVeil) return null;

  return (
    <>
      <div className="absolute inset-0 pointer-events-none z-20 flex items-center justify-center">
        {hasReflect && (
          <div className="screen-wall screen-reflect">
            <div className="screen-honeycomb" />
          </div>
        )}
        {hasLightScreen && (
          <div className="screen-wall screen-light-screen">
            <div className="screen-honeycomb" />
          </div>
        )}
        {hasAuroraVeil && (
          <div className="screen-wall screen-aurora-veil">
            <div className="screen-honeycomb" />
          </div>
        )}
      </div>
    </>
  );
};
