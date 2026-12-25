import React from 'react';

export interface MistyTerrainFieldProps {
    /** Presença do Campo de Névoa Mística no palco (só apresentação). */
    terrain: string;
    /** Movimento reduzido: fiapos parados, sem deriva nova. */
    reducedMotion: boolean;
}

/**
 * Campo de Névoa Mística na cena de batalha: névoa rosada escura derivando
 * pelo campo durante toda a duração do terreno, em duas camadas.
 *
 * - Bancada (`ground`, atrás dos Pokémon): 30 fiapos grandes e espalhados
 *   por todo o palco sobre o chão rosado.
 * - Frontal (`effects`, na frente dos Pokémon): 12 fiapos suaves de baixa
 *   opacidade — a névoa passa à frente dos sprites sem escondê-los,
 *   atrás da HUD/controles e atrás dos efeitos de golpe.
 *
 * A primeira versão (14 fiapos claros só atrás) era quase imperceptível;
 * o reforço escurece o rosa, aumenta a cobertura e adiciona a frontal.
 *
 * Tudo é CSS puro (nenhum timer, nenhum sorteio em tempo real): as
 * posições, durações, atrasos e derivas saem de uma função determinística,
 * então o replay de um turno com Campo de Névoa Mística é idêntico ao vivo.
 * Só apresentação: nenhum toque no motor, na IA, no PRNG da batalha, nos
 * logs ou no replay.
 */
const WISP_COUNT = 30;
const FRONT_COUNT = 12;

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
    peakFrontOpacity?: string;
}

/**
 * Bancada: 30 manchas em 5 colunas × 6 linhas cobrindo todo o palco
 * (top de ~20% a ~90%). `left` é único por construção (faixas de 18% com
 * jitter de 14%, disjointas entre colunas), duração única por faixa de
 * índice (0,9s com jitter de 0,4s) e atraso único por índice (0,9s com
 * jitter de 0,4s) — nenhuma colisão de arredondamento. A deriva é sempre
 * para a direita, no sentido do vento, e em unidade do contêiner (cqw)
 * para acompanhar o tamanho do palco.
 */
const buildWisps = (): WispSpec[] => {
    const random = createVisualRandom(0x1a5e1a5e);
    return Array.from({ length: WISP_COUNT }, (_, index) => {
        const col = index % 5;
        const row = Math.floor(index / 5);
        const left = round(1 + col * 18 + random() * 14, 3);
        const top = round(20 + row * 13 + random() * 8, 3);
        const duration = round(12 + index * 0.9 + random() * 0.4, 3);
        const delay = round(-(index * 0.9 + random() * 0.4), 3);
        const travelX = round(10 + random() * 13, 2);
        const travelY = round((random() - 0.5) * 4, 2);
        return {
            left: `${left}%`,
            top: `${top}%`,
            width: `${round(26 + random() * 32, 2)}%`,
            animationDelay: `${delay}s`,
            animationDuration: `${duration}s`,
            travelX: `${travelX}cqw`,
            travelY: `${travelY}cqw`,
            peakOpacity: String(round(0.55 + random() * 0.35, 2)),
        };
    });
};

/**
 * Frontal: 12 manchas em 3 colunas × 4 linhas sobre os sprites
 * (top de ~28% a ~88%), sempre suaves (`--mist-peak-front` ≤ 0,30) para a
 * névoa passar à frente sem esconder os Pokémon. Mesma unicidade por
 * construção da bancada (faixas disjointas + atraso/duração por índice).
 */
const buildFrontWisps = (): WispSpec[] => {
    const random = createVisualRandom(0x9e3779b9);
    return Array.from({ length: FRONT_COUNT }, (_, index) => {
        const col = index % 3;
        const row = Math.floor(index / 3);
        const left = round(2 + col * 30 + random() * 24, 3);
        const top = round(28 + row * 18 + random() * 10, 3);
        const duration = round(15 + index * 1.1 + random() * 0.4, 3);
        const delay = round(-(index * 1.0 + random() * 0.4), 3);
        const travelX = round(8 + random() * 10, 2);
        const travelY = round((random() - 0.5) * 3, 2);
        return {
            left: `${left}%`,
            top: `${top}%`,
            width: `${round(24 + random() * 29, 2)}%`,
            animationDelay: `${delay}s`,
            animationDuration: `${duration}s`,
            travelX: `${travelX}cqw`,
            travelY: `${travelY}cqw`,
            peakOpacity: '0',
            peakFrontOpacity: String(round(0.14 + random() * 0.16, 2)),
        };
    });
};

const WISPS: WispSpec[] = buildWisps();
const FRONT_WISPS: WispSpec[] = buildFrontWisps();

const wispStyle = (wisp: WispSpec, front: boolean): React.CSSProperties => ({
    left: wisp.left,
    top: wisp.top,
    width: wisp.width,
    animationDelay: wisp.animationDelay,
    animationDuration: wisp.animationDuration,
    ['--mist-travel-x' as string]: wisp.travelX,
    ['--mist-travel-y' as string]: wisp.travelY,
    ...(front
        ? { ['--mist-peak-front' as string]: wisp.peakFrontOpacity }
        : { ['--mist-peak' as string]: wisp.peakOpacity }),
} as React.CSSProperties);

export const MistyTerrainBackdrop: React.FC<MistyTerrainFieldProps> = ({ terrain, reducedMotion }) => {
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
                    style={wispStyle(wisp, false)}
                />
            ))}
        </div>
    );
};

/**
 * Névoa frontal do Campo de Névoa Mística: renderizar dentro da camada
 * `effects` (à frente dos Pokémon, atrás da HUD/controles e — por ficar
 * antes no DOM — atrás dos efeitos de golpe). Opacidade baixa por
 * construção para nunca esconder completamente os sprites.
 */
export const MistyTerrainFrontier: React.FC<MistyTerrainFieldProps> = ({ terrain, reducedMotion }) => {
    if (terrain !== 'misty') return null;

    const frontierClass = [
        'misty-terrain-frontier',
        reducedMotion ? 'misty-terrain-frontier--static' : '',
    ].filter(Boolean).join(' ');

    return (
        <div className={frontierClass} data-misty-terrain-frontier="" aria-hidden="true">
            {FRONT_WISPS.map((wisp, index) => (
                <span
                    key={`front-wisp-${index}`}
                    className={`misty-terrain-wisp misty-terrain-wisp--front ${reducedMotion ? '' : 'animate-mist-drift-front'}`}
                    style={wispStyle(wisp, true)}
                />
            ))}
        </div>
    );
};

/** Compatibilidade: o campo completo (bancada + frontal) sob um nome só. */
export const MistyTerrainField: React.FC<MistyTerrainFieldProps> = (props) => (
    <>
        <MistyTerrainBackdrop {...props} />
        <MistyTerrainFrontier {...props} />
    </>
);

export default MistyTerrainField;
