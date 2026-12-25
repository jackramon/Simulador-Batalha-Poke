import React from 'react';

export interface PsychicTerrainFieldProps {
    /** Presença do Campo Psíquico no palco (só apresentação). */
    terrain: string;
    /** Movimento reduzido: ondas paradas em anéis concêntricos, sem animação nova. */
    reducedMotion: boolean;
}

/**
 * Campo Psíquico na cena de batalha: o chão roxo continua como base,
 * mas os arcos brancos estáticos saíram. Ondas psíquicas em tons de
 * roxo e rosa nascem no centro do terreno e se expandem por todo o
 * campo durante toda a duração do terreno, na camada `ground` (atrás
 * dos Pokémon, como os demais terrenos). Tudo é CSS puro (nenhum
 * timer, nenhum sorteio em tempo real): posições, durações, atrasos,
 * cores e escalas saem de uma função determinística, então o replay de
 * um turno com Campo Psíquico é idêntico ao vivo. Só apresentação:
 * nenhum toque no motor, na IA, no PRNG da batalha, nos logs ou no
 * replay.
 */
const WAVE_COUNT = 10;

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

interface WaveSpec {
    animationDelay: string;
    animationDuration: string;
    color: string;
    startScale: string;
    endScale: string;
    peakOpacity: string;
}

const WAVE_COLORS = ['#c084fc', '#e879f9', '#f472b6', '#a78bfa', '#d8b4fe', '#ec4899', '#f0abfc', '#8b5cf6'];

/**
 * Ondas: 10 anéis ovais nascendo do mesmo centro do terreno (50% × 82%
 * do palco — centro-lateral da faixa do chão). A duração é única por
 * construção (faixas de 0,55s com jitter de 0,3s), o atraso é único por
 * índice (0,7s com jitter de 0,3s) e a escala final é única por faixa
 * (0,14 com jitter de 0,08) — nenhuma colisão de arredondamento. A
 * escala inicial fica entre 0,18 e 0,30 e a final entre 1,9 e 3,24,
 * então cada onda nasce pequena no centro e se expande por todo o
 * campo. A largura do anel é em cqw no CSS, proporcional entre palco
 * compacto e maximizado.
 */
const buildWaves = (): WaveSpec[] => {
    const random = createVisualRandom(0x951c1c5);
    return Array.from({ length: WAVE_COUNT }, (_, index) => {
        const duration = round(2.6 + index * 0.55 + random() * 0.3, 3);
        const delay = round(-(index * 0.7 + random() * 0.3), 3);
        const startScale = round(0.18 + random() * 0.12, 2);
        const endScale = round(1.9 + index * 0.14 + random() * 0.08, 2);
        return {
            animationDelay: `${delay}s`,
            animationDuration: `${duration}s`,
            color: WAVE_COLORS[Math.floor(random() * WAVE_COLORS.length) % WAVE_COLORS.length],
            startScale: String(startScale),
            endScale: String(endScale),
            peakOpacity: String(round(0.5 + random() * 0.35, 2)),
        };
    });
};

const WAVES: WaveSpec[] = buildWaves();

export const PsychicTerrainField: React.FC<PsychicTerrainFieldProps> = ({ terrain, reducedMotion }) => {
    if (terrain !== 'psychic') return null;

    const fieldClass = [
        'psychic-terrain-field',
        reducedMotion ? 'psychic-terrain-field--static' : '',
        reducedMotion ? 'weather--static' : '',
    ].filter(Boolean).join(' ');

    return (
        <div className={fieldClass} data-psychic-terrain-field="" aria-hidden="true">
            {WAVES.map((wave, index) => (
                <span
                    key={`wave-${index}`}
                    className={`psychic-terrain-wave ${reducedMotion ? '' : 'animate-psychic-wave'}`}
                    style={{
                        left: '50%',
                        top: '82%',
                        ...(reducedMotion
                            ? { transform: `translate(-50%, -50%) scale(${wave.endScale})` }
                            : {
                                animationDelay: wave.animationDelay,
                                animationDuration: wave.animationDuration,
                            }),
                        ['--psychic-wave-color' as string]: wave.color,
                        ['--psychic-wave-start' as string]: wave.startScale,
                        ['--psychic-wave-end' as string]: wave.endScale,
                        ['--psychic-peak' as string]: wave.peakOpacity,
                    } as React.CSSProperties}
                />
            ))}
        </div>
    );
};

export default PsychicTerrainField;
