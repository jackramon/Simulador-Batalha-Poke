import React, { useId } from 'react';
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';
import type { MegaAnimationPhase } from '../../types';
import './megaEffect.css';

/**
 * Animação de transformação da Mega Evolução sobre o sprite do Pokémon —
 * o MESMO componente nos dois lugares, como o `TeraEffect`: na cena de
 * batalha (`variant="scene"`, dentro de `.scene-sprite-art`) e no centro do
 * card (`variant="card"`, círculo com `overflow: hidden`, versão reduzida).
 *
 * Sequência (~2,4 s, ritmada pelo `TurnAnimator` via `phase`): feixes
 * arco-íris convergindo → casulo/esfera de luz com faixas coloridas girando
 * (o sprite vira silhueta branca e cresce — classes aplicadas pelo pai) →
 * explosão de partículas revelando a forma Mega (a troca da imagem acontece
 * no pai, só nesta fase) com o símbolo Mega em hélice de DNA arco-íris.
 *
 * Só apresentação: nenhum timer próprio, PRNG ou regra é tocado — não há
 * timers aqui, então desmontar no meio não deixa nada pendurado. O dono do
 * ritmo é o `TurnAnimator`, que limpa o estado mesmo em caso de falha/abort.
 */

export type { MegaAnimationPhase };

export interface MegaEffectProps {
    /** Fase corrente da sequência; sem fase, o efeito não renderiza. */
    phase?: MegaAnimationPhase | null;
    variant?: 'scene' | 'card';
}

/** Feixes determinísticos (ângulo/cor/atraso fixos, sem sorteio). */
const BEAMS = [
    { angle: -38, color: '#f87171', delay: 0 },
    { angle: -18, color: '#fb923c', delay: 0.08 },
    { angle: 4, color: '#facc15', delay: 0.16 },
    { angle: 26, color: '#4ade80', delay: 0.24 },
    { angle: 48, color: '#38bdf8', delay: 0.32 },
    { angle: 68, color: '#a78bfa', delay: 0.4 },
];

/** Faixas do casulo: anéis inclinados girando em sentidos/durações próprias. */
const COCOON_BANDS = [
    { tilt: -24, duration: 1.6, reverse: false },
    { tilt: 18, duration: 2.3, reverse: true },
    { tilt: 0, duration: 1.1, reverse: false },
];

/** Partículas da explosão: posições determinísticas em volta do centro. */
const BURST_PARTICLES = [
    { left: 12, top: 18, size: 8, delay: 0 },
    { left: 28, top: 6, size: 6, delay: 0.06 },
    { left: 50, top: 10, size: 9, delay: 0.12 },
    { left: 72, top: 6, size: 6, delay: 0.18 },
    { left: 88, top: 20, size: 8, delay: 0.24 },
    { left: 8, top: 52, size: 6, delay: 0.1 },
    { left: 92, top: 55, size: 7, delay: 0.2 },
    { left: 22, top: 84, size: 7, delay: 0.14 },
    { left: 50, top: 90, size: 8, delay: 0.22 },
    { left: 78, top: 82, size: 6, delay: 0.28 },
];

/**
 * Símbolo Mega: hélice de DNA arco-íris em SVG — duas fitas onduladas ligadas
 * por degraus coloridos, com o losango característico no topo.
 */
const MegaSymbol: React.FC<{ gradientId: string }> = ({ gradientId }) => (
    <svg className="mega-symbol-svg" viewBox="0 0 60 84" aria-hidden="true" focusable="false">
        <defs>
            <linearGradient id={gradientId} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#f87171" />
                <stop offset="25%" stopColor="#fb923c" />
                <stop offset="45%" stopColor="#facc15" />
                <stop offset="65%" stopColor="#4ade80" />
                <stop offset="82%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#a78bfa" />
            </linearGradient>
        </defs>
        <path d="M30 4 L40 14 L30 24 L20 14 Z" fill={`url(#${gradientId})`} />
        <path
            d="M18 24 C36 34, 24 44, 42 54 C50 58, 48 66, 42 74"
            fill="none" stroke="#f87171" strokeWidth="4" strokeLinecap="round"
        />
        <path
            d="M42 24 C24 34, 36 44, 18 54 C10 58, 12 66, 18 74"
            fill="none" stroke="#38bdf8" strokeWidth="4" strokeLinecap="round"
        />
        <path d="M22 30 L38 30" stroke="#fb923c" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M26 40 L34 40" stroke="#facc15" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M26 50 L34 50" stroke="#4ade80" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M22 60 L38 60" stroke="#a78bfa" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M26 70 L34 70" stroke="#f472b6" strokeWidth="3.4" strokeLinecap="round" />
    </svg>
);

export const MegaEffect: React.FC<MegaEffectProps> = ({ phase = null, variant = 'scene' }) => {
    const reducedMotion = usePrefersReducedMotion();
    const gradientId = `mega-dna-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

    if (!phase) return null;

    const rootClass = [
        'mega-effect',
        `mega-effect--${variant}`,
        `mega-effect--${phase}`,
        reducedMotion ? 'mega-effect--static' : '',
    ].filter(Boolean).join(' ');

    return (
        <span
            className={rootClass}
            data-mega-effect=""
            data-mega-phase={phase}
            data-mega-variant={variant}
            aria-hidden="true"
        >
            {phase === 'beams' && BEAMS.map((beam, i) => (
                <span
                    key={i}
                    className="mega-beam"
                    style={{
                        '--mega-beam-color': beam.color,
                        transform: `translate(-50%, -100%) rotate(${beam.angle}deg)`,
                        animationDelay: `${beam.delay}s`,
                    } as React.CSSProperties}
                />
            ))}

            {phase === 'cocoon' && (
                <>
                    <span className="mega-cocoon">
                        <span className="mega-cocoon-core" />
                    </span>
                    {COCOON_BANDS.map((band, i) => (
                        <span
                            key={i}
                            className={`mega-cocoon-band${band.reverse ? ' mega-cocoon-band--reverse' : ''}`}
                            style={{
                                '--mega-band-tilt': `${band.tilt}deg`,
                                animationDuration: `${band.duration}s`,
                            } as React.CSSProperties}
                        />
                    ))}
                </>
            )}

            {phase === 'burst' && (
                <>
                    <span className="mega-burst-flash" />
                    {BURST_PARTICLES.map((p, i) => (
                        <span
                            key={i}
                            className="mega-burst-particle"
                            style={{
                                '--mega-particle-left': `${p.left}%`,
                                '--mega-particle-top': `${p.top}%`,
                                '--mega-particle-size': `${p.size}px`,
                                animationDelay: `${p.delay}s`,
                            } as React.CSSProperties}
                        />
                    ))}
                    <span className="mega-symbol" data-mega-symbol="">
                        <MegaSymbol gradientId={gradientId} />
                    </span>
                </>
            )}
        </span>
    );
};
