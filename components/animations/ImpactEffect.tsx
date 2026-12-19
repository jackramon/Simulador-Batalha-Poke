import React from 'react';

export interface ImpactEffectProps {
    critical?: boolean;
    moveType?: string;
    reducedMotion?: boolean;
}

/**
 * Impacto centralizado no alvo. O acerto crítico usa raio maior, tom quente e
 * selo "CRÍTICO!" de curta duração; o acerto normal mantém só a explosão.
 */
export const ImpactEffect: React.FC<ImpactEffectProps> = ({
    critical = false,
    moveType = 'normal',
    reducedMotion = false,
}) => {
    return (
        <div
            className={`impact-effect ${critical ? 'impact-effect--crit' : ''} ${reducedMotion ? 'impact-effect--static' : ''}`}
            data-impact-effect=""
            data-critical={critical ? 'true' : 'false'}
            data-move-type={moveType}
            data-reduced-motion={reducedMotion ? 'true' : 'false'}
            aria-hidden="true"
        >
            <span className="impact-ring" />
            <span className="impact-star" />
            <span className="impact-core" />
            {critical && <span className="impact-crit-label">CRÍTICO!</span>}
        </div>
    );
};
