import React from 'react';

export interface WeatherForegroundProps {
    weather: string;
    /** Movimento reduzido: gotas e relâmpagos ficam estáticos (sem keyframes). */
    reducedMotion: boolean;
}

/**
 * Climas em primeiro plano, à frente dos Pokémon: chuva de tempestade
 * (gotas e relâmpagos) e grãos de areia. Tudo é CSS puro (nenhum timer,
 * nenhum sorteio em tempo real): as posições e durações são derivadas de
 * uma função determinística, então o replay de um turno com clima é
 * idêntico ao vivo.
 */
const DROP_COUNT = 28;
const LIGHTNING_COUNT = 3;
const GRAIN_COUNT = 72;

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

interface DropSpec {
    left: string;
    animationDelay: string;
    animationDuration: string;
    opacity: number;
    height: string;
    width: string;
    drift: string;
}

interface LightningSpec {
    left: string;
    animationDelay: string;
    animationDuration: string;
    scale: number;
    tilt: number;
}

interface GrainSpec {
    left: string;
    top: string;
    animationDelay: string;
    animationDuration: string;
    opacity: number;
    width: string;
    height: string;
    travel: string;
    drift: string;
}

const buildDrops = (): DropSpec[] => {
    const random = createVisualRandom(0x5eed1234);
    return Array.from({ length: DROP_COUNT }, (_, index) => {
        // Espalha as colunas em faixas iguais com jitter para nunca sobrepor o left
        const band = (index / DROP_COUNT) * 100;
        const left = round(Math.min(99.5, band + random() * (100 / DROP_COUNT)), 3);
        const duration = round(0.55 + random() * 0.65, 3);
        const delay = round(-(random() * 2.4), 3);
        return {
            left: `${left}%`,
            animationDelay: `${delay}s`,
            animationDuration: `${duration}s`,
            opacity: round(0.28 + random() * 0.4, 2),
            height: `${round(14 + random() * 14, 1)}px`,
            width: `${round(1 + random() * 0.8, 2)}px`,
            drift: `${round(-6 - random() * 8, 2)}px`,
        };
    });
};

const buildLightnings = (): LightningSpec[] => {
    const random = createVisualRandom(0xc10d5e7);
    return Array.from({ length: LIGHTNING_COUNT }, (_, index) => {
        const left = round(12 + index * 30 + random() * 16, 2);
        const duration = round(7.5 + index * 2.6 + random() * 3.1, 2);
        const delay = round(-(random() * duration), 2);
        return {
            left: `${left}%`,
            animationDelay: `${delay}s`,
            animationDuration: `${duration}s`,
            scale: round(0.78 + random() * 0.42, 2),
            tilt: round(-8 + random() * 16, 1),
        };
    });
};

const buildGrains = (): GrainSpec[] => {
    const random = createVisualRandom(0x5eed42d);
    return Array.from({ length: GRAIN_COUNT }, (_, index) => {
        // Grade jitterada 8 colunas × 9 linhas: cada grão ocupa uma célula
        // própria na tela, então nenhuma posição se repete e a distribuição
        // cobre o palco inteiro com o dobro de grãos.
        const col = index % 8;
        const row = Math.floor(index / 8);
        const next = random();
        // Espelho no teto: 97 - next*11 mantém a grade em 8 colunas sem que
        // as janelas das células vizinhas se sobreponham (colisões de arredondamento).
        const left = round(2 + col * 12 + (1 - next) * 11, 3);
        const rowNext = random();
        // Espelho no teto vertical: 96 - rowNext*10 mantém as 9 linhas sem
        // colisão de arredondamento entre janelas vizinhas (11 de pitch).
        const top = round(2 + row * 11 + (1 - rowNext) * 10, 3);
        const duration = round(0.7 + random() * 0.9, 3);
        // Atraso único por célula, por construção: faixa de 0,12s exclusiva
        // por linha (9 linhas × 0,12 = 1,08s < 2s) e deslocamento de coluna
        // de 0,01s — nenhuma faixa se sobrepõe, então os 72 atrasos são
        // distintos sem sorteio contínuo sujeito a colisão de arredondamento.
        const delayBand = Math.floor(index / 8) * 0.12 + (index % 8) * 0.01;
        const delay = round(-(delayBand + random() * 0.005), 3);
        return {
            left: `${left}%`,
            top: `${top}%`,
            animationDelay: `${delay}s`,
            animationDuration: `${duration}s`,
            opacity: round(0.3 + random() * 0.45, 2),
            width: `${round(2 + random() * 3, 1)}px`,
            height: `${round(1 + random() * 1.4, 1)}px`,
            travel: `${round(90 + random() * 160, 1)}px`,
            drift: `${round(-14 + random() * 28, 1)}px`,
        };
    });
};

const DROPS: DropSpec[] = buildDrops();
const LIGHTNINGS: LightningSpec[] = buildLightnings();
const GRAINS: GrainSpec[] = buildGrains();

/** Traçado do relâmpago em SVG (coordenadas em viewBox 0 0 60 160). */
const BOLT_POINTS = '34,4 18,62 33,60 21,112 31,109 17,156';

export const WeatherForeground: React.FC<WeatherForegroundProps> = ({ weather, reducedMotion }) => {
    if (weather === 'sand') {
        // Grãos de areia à frente dos Pokémon: cruzam a cena da esquerda para
        // a direita (mesmo sentido do redemoinho ao fundo), pequenos e
        // translúcidos para não esconder sprites, terreno ou cenário.
        return (
            <div
                className={`weather-foreground weather-foreground--sand ${reducedMotion ? 'weather--static' : ''}`}
                aria-hidden="true"
                data-weather-foreground="sand"
            >
                {GRAINS.map((grain, index) => (
                    <span
                        key={`grain-${index}`}
                        className="weather-sand-grain"
                        style={{
                            left: grain.left,
                            top: grain.top,
                            width: grain.width,
                            height: grain.height,
                            opacity: grain.opacity,
                            animationDelay: grain.animationDelay,
                            animationDuration: grain.animationDuration,
                            ['--grain-travel' as string]: grain.travel,
                            ['--grain-drift' as string]: grain.drift,
                        } as React.CSSProperties}
                    />
                ))}
            </div>
        );
    }

    if (weather !== 'rain') return null;

    return (
        <div
            className={`weather-foreground weather-foreground--rain ${reducedMotion ? 'weather--static' : ''}`}
            aria-hidden="true"
            data-weather-foreground="rain"
        >
            <div className="weather-storm-flash" />
            {LIGHTNINGS.map((bolt, index) => (
                <div
                    key={`bolt-${index}`}
                    className="weather-lightning"
                    style={{
                        left: bolt.left,
                        animationDelay: bolt.animationDelay,
                        animationDuration: bolt.animationDuration,
                        transform: `rotate(${bolt.tilt}deg) scale(${bolt.scale})`,
                    }}
                >
                    <svg className="weather-lightning-bolt" viewBox="0 0 60 160" role="presentation" focusable="false">
                        <polyline points={BOLT_POINTS} />
                    </svg>
                </div>
            ))}
            {DROPS.map((drop, index) => (
                <span
                    key={`drop-${index}`}
                    className="weather-drop"
                    style={{
                        left: drop.left,
                        height: drop.height,
                        width: drop.width,
                        opacity: drop.opacity,
                        animationDelay: drop.animationDelay,
                        animationDuration: drop.animationDuration,
                        ['--drop-drift' as string]: drop.drift,
                    } as React.CSSProperties}
                />
            ))}
        </div>
    );
};
