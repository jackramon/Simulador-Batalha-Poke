import React from 'react';

export interface MistyTerrainFieldProps {
    /** Presença do Campo de Névoa Mística no palco (só apresentação). */
    terrain: string;
    /** Movimento reduzido: fiapos parados, sem deriva nova. */
    reducedMotion: boolean;
}

/**
 * Campo de Névoa Mística na cena de batalha: sobre o chão rosado, os fiapos
 * de névoa rosa derivam pelo campo durante toda a duração do terreno.
 * Tudo é CSS puro (nenhum timer, nenhum sorteio em tempo real): as
 * posições, durações, atrasos e derivas saem de uma função determinística,
 * então o replay de um turno com Campo de Névoa Mística é idêntico ao vivo.
 * Só apresentação: nenhum toque no motor, na IA, no PRNG da batalha, nos
 * logs ou no replay.
 */
const WISP_COUNT = 14;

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

interface WispSpec {
    left: string;
    top: string;
    width: string;
    animationDelay: string;
    animationDuration: string;
    travelX: string;
    travelY: string;
    peakOpacity: string;
}

/**
 * Fiapos do campo: 14 manchas em 4 colunas × 4 linhas (as duas últimas da
 * grade, mais baixas) sobre a faixa do chão e do horizonte (top 45–95%).
 * `left` é único por construção (faixas de 23% com jitter de 19%, disjointas
 * entre colunas), duração única por faixa de índice (1,3s com jitter de 0,6s)
 * e atraso único por índice (1,1s com jitter de 0,5s) — nenhuma colisão de
 * arredondamento. A deriva é sempre para a direita, no sentido do vento, e
 * em unidade do contêiner (cqw) para acompanhar o tamanho do palco.
 */
const buildWisps = (): WispSpec[] => {
    const random = createVisualRandom(0x1a5e1a5e);
    return Array.from({ length: WISP_COUNT }, (_, index) => {
        const col = index % 4;
        const row = Math.floor(index / 4);
        const left = round(1 + col * 23 + random() * 19, 3);
        const top = round(45 + row * 11 + random() * 7, 3);
        const duration = round(13 + index * 1.3 + random() * 0.6, 3);
        const delay = round(-(index * 1.1 + random() * 0.5), 3);
        const travelX = round(9 + random() * 11, 2);
        const travelY = round((random() - 0.5) * 3, 2);
        return {
            left: `${left}%`,
            top: `${top}%`,
            width: `${round(18 + random() * 24, 2)}%`,
            animationDelay: `${delay}s`,
            animationDuration: `${duration}s`,
            travelX: `${travelX}cqw`,
            travelY: `${travelY}cqw`,
            peakOpacity: String(round(0.3 + random() * 0.45, 2)),
        };
    });
};

const WISPS: WispSpec[] = buildWisps();

export const MistyTerrainField: React.FC<MistyTerrainFieldProps> = ({ terrain, reducedMotion }) => {
    if (terrain !== 'misty') return null;

    const fieldClass = [
        'misty-terrain-field',
        reducedMotion ? 'misty-terrain-field--static' : '',
        reducedMotion ? 'weather--static' : '',
    ].filter(Boolean).join(' ');

    return (
        <div className={fieldClass} data-misty-terrain-field="" aria-hidden="true">
            {WISPS.map((wisp, index) => (
                <span
                    key={`wisp-${index}`}
                    className={`misty-terrain-wisp ${reducedMotion ? '' : 'animate-mist-drift'}`}
                    style={{
                        left: wisp.left,
                        top: wisp.top,
                        width: wisp.width,
                        animationDelay: wisp.animationDelay,
                        animationDuration: wisp.animationDuration,
                        ['--mist-travel-x' as string]: wisp.travelX,
                        ['--mist-travel-y' as string]: wisp.travelY,
                        ['--mist-peak' as string]: wisp.peakOpacity,
                    } as React.CSSProperties}
                />
            ))}
        </div>
    );
};

export default MistyTerrainField;
