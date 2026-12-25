import React from 'react';

export interface GrassyTerrainFieldProps {
    /** Presença do Campo Gramado no palco (só apresentação). */
    terrain: string;
    /** Movimento reduzido: mudas e flores paradas, sem crescer/sumir. */
    reducedMotion: boolean;
}

/**
 * Campo Gramado na cena de batalha: o chão verde continua como base,
 * mas os círculos brancos estáticos saíram. Mudas de grama e flores em
 * SVG crescem do chão e desaparecem pelo campo durante toda a duração
 * do terreno, na camada `ground` (atrás dos Pokémon, como os demais
 * terrenos). Tudo é CSS puro (nenhum timer, nenhum sorteio em tempo
 * real): posições, durações, atrasos e cores saem de uma função
 * determinística, então o replay de um turno com Campo Gramado é
 * idêntico ao vivo. Só apresentação: nenhum toque no motor, na IA,
 * no PRNG da batalha, nos logs ou no replay.
 */
const SPROUT_COUNT = 24;
const FLOWER_COUNT = 12;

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

interface SproutSpec {
    left: string;
    top: string;
    width: string;
    animationDelay: string;
    animationDuration: string;
    color: string;
    sway: string;
}

interface FlowerSpec extends SproutSpec {
    flowerColor: string;
}

const SPROUT_COLORS = ['#15803d', '#16a34a', '#22c55e', '#166534', '#4ade80'];
const FLOWER_COLORS = ['#f472b6', '#facc15', '#ffffff', '#c084fc', '#fb7185', '#fde68a'];

/**
 * Mudas: 24 em 6 colunas × 4 linhas sobre a faixa do chão (top 58–94%).
 * `left` é único por construção (faixas de 16% com jitter de 12%,
 * disjointas entre colunas), duração única por faixa de índice (0,35s
 * com jitter de 0,3s) e atraso único por índice (0,45s com jitter de
 * 0,3s) — nenhuma colisão de arredondamento. Largura em % do contêiner
 * (o campo ocupa 100% da camada do chão), proporcional em compacto e
 * maximizado.
 */
const buildSprouts = (): SproutSpec[] => {
    const random = createVisualRandom(0x9a55a55);
    return Array.from({ length: SPROUT_COUNT }, (_, index) => {
        const col = index % 6;
        const row = Math.floor(index / 6);
        const left = round(1 + col * 16 + random() * 12, 3);
        const top = round(58 + row * 10 + random() * 6, 3);
        const duration = round(3.5 + index * 0.35 + random() * 0.3, 3);
        const delay = round(-(index * 0.45 + random() * 0.3), 3);
        return {
            left: `${left}%`,
            top: `${top}%`,
            width: `${round(2.4 + random() * 2.6, 2)}%`,
            animationDelay: `${delay}s`,
            animationDuration: `${duration}s`,
            color: SPROUT_COLORS[Math.floor(random() * SPROUT_COLORS.length) % SPROUT_COLORS.length],
            sway: `${round((random() - 0.5) * 6, 2)}deg`,
        } as SproutSpec;
    });
};

/**
 * Flores: 12 em 4 colunas × 3 linhas sobre a faixa do chão (top 60–90%),
 * com a mesma unicidade por construção das mudas. A cor da pétala vem
 * da paleta determinística — nunca de sorteio em tempo real.
 */
const buildFlowers = (): FlowerSpec[] => {
    const random = createVisualRandom(0xf10e12);
    return Array.from({ length: FLOWER_COUNT }, (_, index) => {
        const col = index % 4;
        const row = Math.floor(index / 4);
        const left = round(3 + col * 24 + random() * 18, 3);
        const top = round(60 + row * 11 + random() * 6, 3);
        const duration = round(5 + index * 0.7 + random() * 0.4, 3);
        const delay = round(-(index * 0.6 + random() * 0.4), 3);
        return {
            left: `${left}%`,
            top: `${top}%`,
            width: `${round(2 + random() * 2.4, 2)}%`,
            animationDelay: `${delay}s`,
            animationDuration: `${duration}s`,
            color: SPROUT_COLORS[Math.floor(random() * SPROUT_COLORS.length) % SPROUT_COLORS.length],
            sway: `${round((random() - 0.5) * 8, 2)}deg`,
            flowerColor: FLOWER_COLORS[Math.floor(random() * FLOWER_COLORS.length) % FLOWER_COLORS.length],
        } as FlowerSpec;
    });
};

const SPROUTS: SproutSpec[] = buildSprouts();
const FLOWERS: FlowerSpec[] = buildFlowers();

/** Muda de grama em SVG (viewBox 0 0 24 28): caule com três folhas. */
const SproutArt: React.FC = () => (
    <svg className="grassy-terrain-sprout-art" viewBox="0 0 24 28" role="presentation" focusable="false">
        <path className="grassy-stem" d="M12 28 V14" />
        <path className="grassy-leaf" d="M12 16 C6 16 3 12 2 6 C8 7 11 10 12 16 Z" />
        <path className="grassy-leaf" d="M12 14 C18 14 21 10 22 4 C16 5 13 8 12 14 Z" />
        <path className="grassy-leaf grassy-leaf--top" d="M12 12 C10 8 10 4 12 1 C14 4 14 8 12 12 Z" />
    </svg>
);

/** Flor em SVG (viewBox 0 0 24 32): caule com folha, cinco pétalas e miolo. */
const FlowerArt: React.FC = () => (
    <svg className="grassy-terrain-flower-art" viewBox="0 0 24 32" role="presentation" focusable="false">
        <path className="grassy-stem" d="M12 32 V16" />
        <path className="grassy-leaf" d="M12 24 C7 24 4 21 3 17 C8 18 11 20 12 24 Z" />
        <circle className="grassy-petal" cx="12" cy="6" r="3.4" />
        <circle className="grassy-petal" cx="6.5" cy="10" r="3.4" />
        <circle className="grassy-petal" cx="17.5" cy="10" r="3.4" />
        <circle className="grassy-petal" cx="8.5" cy="14.5" r="3.4" />
        <circle className="grassy-petal" cx="15.5" cy="14.5" r="3.4" />
        <circle className="grassy-heart" cx="12" cy="11" r="2.4" />
    </svg>
);

export const GrassyTerrainField: React.FC<GrassyTerrainFieldProps> = ({ terrain, reducedMotion }) => {
    if (terrain !== 'grassy') return null;

    const fieldClass = [
        'grassy-terrain-field',
        reducedMotion ? 'grassy-terrain-field--static' : '',
        reducedMotion ? 'weather--static' : '',
    ].filter(Boolean).join(' ');

    return (
        <div className={fieldClass} data-grassy-terrain-field="" aria-hidden="true">
            {SPROUTS.map((sprout, index) => (
                <span
                    key={`sprout-${index}`}
                    className={`grassy-terrain-sprout ${reducedMotion ? '' : 'animate-grassy-grow'}`}
                    style={{
                        left: sprout.left,
                        top: sprout.top,
                        width: sprout.width,
                        animationDelay: sprout.animationDelay,
                        animationDuration: sprout.animationDuration,
                        ['--grassy-sprout-color' as string]: sprout.color,
                        ['--grassy-sway' as string]: sprout.sway,
                    } as React.CSSProperties}
                >
                    <SproutArt />
                </span>
            ))}
            {FLOWERS.map((flower, index) => (
                <span
                    key={`flower-${index}`}
                    className={`grassy-terrain-flower ${reducedMotion ? '' : 'animate-grassy-bloom'}`}
                    style={{
                        left: flower.left,
                        top: flower.top,
                        width: flower.width,
                        animationDelay: flower.animationDelay,
                        animationDuration: flower.animationDuration,
                        ['--grassy-flower-color' as string]: flower.flowerColor,
                        ['--grassy-sprout-color' as string]: flower.color,
                        ['--grassy-sway' as string]: flower.sway,
                    } as React.CSSProperties}
                >
                    <FlowerArt />
                </span>
            ))}
        </div>
    );
};

export default GrassyTerrainField;
