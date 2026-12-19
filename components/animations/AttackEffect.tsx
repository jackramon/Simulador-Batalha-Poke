import React from 'react';
import type { AttackEffectDescriptor } from './attackEffects';

export interface AttackEffectProps {
    descriptor: AttackEffectDescriptor;
    isPlayer: boolean;
    reducedMotion?: boolean;
}

/**
 * Efeito de ataque especial: projétil/bola ou feixe que viaja do atacante até o
 * alvo. A aparência vem do descritor declarativo (tipo/cor/forma) e a direção
 * do lado do atacante. Sem movimento reduzido o efeito vira um marcador
 * estático no alvo (feedback essencial, sem deslocamento).
 */
export const AttackEffect: React.FC<AttackEffectProps> = ({
    descriptor,
    isPlayer,
    reducedMotion = false,
}) => {
    if (!descriptor || descriptor.kind === 'physical') return null;

    const side = isPlayer ? 'p1' : 'p2';
    const isBeam = descriptor.kind === 'beam';
    const vars = {
        '--fx-color': descriptor.color,
        '--fx-core': descriptor.coreColor,
        '--fx-particle': descriptor.particleColor,
    } as React.CSSProperties;

    return (
        <div
            className={`attack-effect attack-effect--${descriptor.kind} attack-effect--${side} attack-effect--${descriptor.shape} ${reducedMotion ? 'attack-effect--static' : ''}`}
            data-attack-effect={descriptor.kind}
            data-move-type={descriptor.type}
            data-attack-side={side}
            data-reduced-motion={reducedMotion ? 'true' : 'false'}
            style={vars}
            aria-hidden="true"
        >
            {isBeam ? (
                <span className="attack-beam-core" />
            ) : (
                <>
                    <span className="attack-orb-trail" />
                    <span className="attack-orb-core" />
                </>
            )}
        </div>
    );
};
