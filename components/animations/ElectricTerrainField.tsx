import React from 'react';

export interface ElectricTerrainFieldProps {
    /** Presença do terreno elétrico no palco (só apresentação). */
    terrain: string;
    /** Movimento reduzido: arcos parados e sem deslizamento da grade. */
    reducedMotion: boolean;
}

/**
 * Campo Elétrico na cena de batalha: um plano inclinado em perspectiva
 * (`perspective` + `rotateX`) carrega o quadriculado amarelo com as linhas
 * convergindo para o horizonte, e pequenos arcos voltaicos crepitam e se
 * deslocam pelo campo durante toda a duração do terreno. Tudo é CSS puro
 * (nenhum timer, nenhum sorteio em tempo real): as posições, durações,
 * atrasos e viagens saem de uma função determinística, então o replay de um
 * turno com terreno elétrico é idêntico ao vivo. Só apresentação: nenhum
 * toque no motor, na IA, no PRNG da batalha, nos logs ou no replay.
 */
const ARC_COUNT = 12;

/** PRNG determinístico xorshift32 local à visualização (não toca o PRNG da batalha). */
const createVisualRandom = (seed: number) => {
    let state = seed >>> 0;
    return () => {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        state >>>= 0;
        return state / 0xffffffff;
    };
};

const round = (value: number, decimals: number) => Number(value.toFixed(decimals));

interface ArcSpec {
    left: string;
    top: string;
    animationDelay: string;
    animationDuration: string;
    opacity: number;
    travelX: string;
    travelY: string;
}

/**
 * Arcos do campo: 12 traços em 4 colunas × 3 linhas sobre a faixa do chão
 * (top 58–93%). `left` é único por construção (faixas de 24% com jitter de
 * 20%, disjointas entre colunas), duração única por faixa de índice (0,31s
 * com jitter de 0,15s) e atraso único por índice (0,17s com jitter de 0,1s) —
 * nenhuma colisão de arredondamento, mesmo com sorteio contínuo.
 */
const buildArcs = (): ArcSpec[] => {
    const random = createVisualRandom(0x5eede1ec);
    return Array.from({ length: ARC_COUNT }, (_, index) => {
        const col = index % 4;
        const row = Math.floor(index / 4);
        const left = round(2 + col * 24 + random() * 20, 3);
        const top = round(58 + row * 13 + random() * 9, 3);
        const duration = round(1.2 + index * 0.31 + random() * 0.15, 3);
        const delay = round(-(index * 0.17 + random() * 0.1), 3);
        const direction = random() < 0.5 ? -1 : 1;
        const travelX = round(direction * (6 + random() * 12), 2);
        const travelY = round(-direction * (3 + random() * 6), 2);
        return {
            left: `${left}%`,
            top: `${top}%`,
            animationDelay: `${delay}s`,
            animationDuration: `${duration}s`,
            opacity: round(0.45 + random() * 0.5, 2),
            travelX: `${travelX}px`,
            travelY: `${travelY}px`,
        };
    });
};

const ARCS: ArcSpec[] = buildArcs();

/** Traçado do arco voltaico em SVG (viewBox 0 0 40 24): zigzag fino com ponta. */
const ARC_POINTS = '1,12 7,6 13,15 19,8 25,17 31,9 39,13';

export const ElectricTerrainField: React.FC<ElectricTerrainFieldProps> = ({ terrain, reducedMotion }) => {
    if (terrain !== 'electric') return null;

    const fieldClass = [
        'electric-terrain-field',
        reducedMotion ? 'electric-terrain-field--static' : '',
        reducedMotion ? 'weather--static' : '',
    ].filter(Boolean).join(' ');

    return (
        <div className={fieldClass} data-electric-terrain-field="" aria-hidden="true">
            <div className="electric-terrain-perspective electric-terrain-perspective--tilted">
                <div className="electric-terrain-plane" data-electric-terrain-plane="" />
            </div>
            {ARCS.map((arc, index) => (
                <span
                    key={`arc-${index}`}
                    className={`electric-terrain-arc ${reducedMotion ? '' : 'animate-electric-arc'}`}
                    style={{
                        left: arc.left,
                        top: arc.top,
                        opacity: arc.opacity,
                        animationDelay: arc.animationDelay,
                        animationDuration: arc.animationDuration,
                        ['--arc-travel-x' as string]: arc.travelX,
                        ['--arc-travel-y' as string]: arc.travelY,
                    } as React.CSSProperties}
                >
                    <svg className="electric-terrain-arc-art" viewBox="0 0 40 24" role="presentation" focusable="false">
                        <polyline points={ARC_POINTS} />
                    </svg>
                </span>
            ))}
        </div>
    );
};

export default ElectricTerrainField;
