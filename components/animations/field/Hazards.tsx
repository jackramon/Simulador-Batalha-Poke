import React from 'react';
import { SideHazards } from '../../../types';

interface HazardsProps {
  hazards?: SideHazards;
}


export const Hazards: React.FC<HazardsProps> = ({ hazards }) => {
  if (!hazards) return null;

  const hasStealthRock = hazards.stealthRock;
  const spikesCount = hazards.spikes;
  const toxicSpikesCount = hazards.toxicSpikes;
  const hasStickyWeb = hazards.stickyWeb;

  if (!hasStealthRock && spikesCount === 0 && toxicSpikesCount === 0 && !hasStickyWeb) return null;

  return (
    <>
      <div className="hazard-container">
        {hasStickyWeb && <div className="sticky-web-net" />}
        
        {hasStealthRock && (
           <>
             <div className="stealth-rock" style={{ bottom: '25%', left: '15%', animationDelay: '0s' }} />
             <div className="stealth-rock" style={{ bottom: '40%', right: '15%', animationDelay: '1.5s' }} />
             <div className="stealth-rock" style={{ bottom: '15%', left: '45%', animationDelay: '2.5s' }} />
           </>
        )}

        {spikesCount > 0 && (
            <>
                <div className="spike-layer" style={{ left: '25%' }} />
                {spikesCount >= 2 && <div className="spike-layer" style={{ right: '25%' }} />}
                {spikesCount >= 3 && <div className="spike-layer" style={{ left: '50%', transform: 'translateX(-50%)' }} />}
            </>
        )}

        {toxicSpikesCount > 0 && (
            <>
                 <div className="toxic-spike-layer" style={{ left: '35%' }} />
                 {toxicSpikesCount >= 2 && <div className="toxic-spike-layer" style={{ right: '35%' }} />}
            </>
        )}
      </div>
    </>
  );
};
