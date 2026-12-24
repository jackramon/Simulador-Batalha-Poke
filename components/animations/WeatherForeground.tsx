import React from 'react';

export interface WeatherForegroundProps {
    weather: string;
    /** Movimento reduzido: gotas e relâmpagos ficam estáticos (sem keyframes). */
    reducedMotion: boolean;
}

/**
 * Climas em primeiro plano, à frente dos Pokémon: chuva de tempestade
 * (gotas e relâmpagos), grãos de areia, flocos de neve e granizo. Tudo é
 * CSS puro (nenhum timer, nenhum sorteio em tempo real): as posições e
 * durações são derivadas de uma função determinística, então o replay de
 * um turno com clima é idêntico ao vivo.
 */
const DROP_COUNT = 28;
const LIGHTNING_COUNT = 3;
const GRAIN_COUNT = 72;
const FLAKE_COUNT = 36;
const HAIL_COUNT = 44;
/** Fração de pedras de gelo no granizo: mais da metade, como na chuva mista. */
const HAIL_STONE_FRACTION = 0.62;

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

interface FlakeSpec {
    left: string;
    animationDelay: string;
    animationDuration: string;
    opacity: number;
    size: string;
    /** Balanço lateral do floco durante a queda (--flake-sway). */
    sway: string;
    /** Rotação lenta do floco durante a queda (--flake-spin). */
    spin: string;
}

interface HailSpec {
    kind: 'stone' | 'drop';
    left: string;
    animationDelay: string;
    animationDuration: string;
    opacity: number;
    width: string;
    height: string;
    drift: string;
    /** Forma da pedra de gelo (clip-path); gotas ficam sem recorte. */
    clipPath: string;
    borderRadius: string;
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

const buildFlakes = (): FlakeSpec[] => {
    const random = createVisualRandom(0x5eedf1a7);
    return Array.from({ length: FLAKE_COUNT }, (_, index) => {
        // Colunas por faixa com jitter (janela menor que a faixa, espelhada
        // no teto) para nenhuma posição se repetir — mesmo molde das gotas.
        const band = (index / FLAKE_COUNT) * 100;
        const left = round(Math.min(99.5, band + (1 - random()) * (100 / FLAKE_COUNT) * 0.9), 3);
        // Atraso único por faixa: cada floco tem seu segundo de larguras de
        // faixa, derivado por construção em vez de sorteio contínuo.
        const delay = round(-(index * 0.13 + random() * 0.08), 3);
        const duration = round(5.2 + random() * 4.6, 3);
        return {
            left: `${left}%`,
            animationDelay: `${delay}s`,
            animationDuration: `${duration}s`,
            opacity: round(0.55 + random() * 0.4, 2),
            size: `${Math.round(7 + random() * 8)}px`,
            sway: `${round(8 + random() * 22, 1)}px`,
            spin: `${Math.round(90 + random() * 270)}deg`,
        };
    });
};

/** Formas das pedras de gelo do granizo (clip-path variados, nunca quadrados). */
const HAIL_STONE_CLIPS = [
    'polygon(50% 0%, 85% 30%, 70% 85%, 30% 100%, 5% 55%)',
    'polygon(20% 10%, 70% 0%, 100% 45%, 60% 100%, 10% 80%)',
    'polygon(45% 5%, 95% 20%, 80% 80%, 25% 95%, 0% 40%)',
    'polygon(10% 35%, 55% 5%, 95% 30%, 75% 90%, 30% 100%)',
    'polygon(60% 0%, 100% 35%, 85% 95%, 20% 100%, 0% 45%)',
];
const HAIL_STONE_RADII = ['28% 42% 34% 46% / 44% 32% 48% 36%', '46% 30% 52% 34% / 36% 50% 32% 48%', '34% 50% 40% 30% / 52% 34% 46% 40%'];

const buildHail = (): HailSpec[] => {
    const random = createVisualRandom(0x5eed9a11);
    return Array.from({ length: HAIL_COUNT }, (_, index) => {
        // Faixas como nas gotas, com jitter espelhado no teto da janela.
        const band = (index / HAIL_COUNT) * 100;
        const left = round(Math.min(99.5, band + (1 - random()) * (100 / HAIL_COUNT) * 0.9), 3);
        const delay = round(-(index * 0.055 + random() * 0.04), 3);
        const duration = round(0.55 + random() * 0.65, 3);
        // Pedra ou gota por sorteio do PRNG visual: com a fração a 0,62, a
        // maioria sai como pedra de gelo; o resto cai como gota de chuva.
        const isStone = random() < HAIL_STONE_FRACTION;
        if (isStone) {
            const clip = HAIL_STONE_CLIPS[Math.floor(random() * HAIL_STONE_CLIPS.length)];
            const radius = HAIL_STONE_RADII[Math.floor(random() * HAIL_STONE_RADII.length)];
            return {
                kind: 'stone',
                left: `${left}%`,
                animationDelay: `${delay}s`,
                animationDuration: `${duration}s`,
                opacity: round(0.8 + random() * 0.2, 2),
                width: `${round(4 + random() * 6, 1)}px`,
                height: `${round(4 + random() * 6, 1)}px`,
                drift: `${round(-6 - random() * 8, 2)}px`,
                clipPath: clip,
                borderRadius: radius,
            };
        }
        return {
            kind: 'drop',
            left: `${left}%`,
            animationDelay: `${delay}s`,
            animationDuration: `${duration}s`,
            opacity: round(0.28 + random() * 0.4, 2),
            width: `${round(1 + random() * 0.8, 2)}px`,
            height: `${round(14 + random() * 14, 1)}px`,
            drift: `${round(-6 - random() * 8, 2)}px`,
            clipPath: '',
            borderRadius: '999px',
        };
    });
};

const DROPS: DropSpec[] = buildDrops();
const LIGHTNINGS: LightningSpec[] = buildLightnings();
const GRAINS: GrainSpec[] = buildGrains();
const FLAKES: FlakeSpec[] = buildFlakes();
const HAIL: HailSpec[] = buildHail();

/** Traçado do relâmpago em SVG (coordenadas em viewBox 0 0 60 160). */
const BOLT_POINTS = '34,4 18,62 33,60 21,112 31,109 17,156';

/** Floco de neve em SVG: seis braços com ramificações (viewBox 0 0 24 24). */
const FLAKE_PATH = 'M12 1v22M3 5.5l18 13M21 5.5L3 18.5M12 1l-2.5 3M12 1l2.5 3M12 23l-2.5-3M12 23l2.5-3M3 5.5l3.5.5M3 5.5l.5 3.5M21 18.5l-3.5-.5M21 18.5l-.5-3.5M21 5.5l-3.5.5M21 5.5l-.5 3.5M3 18.5l3.5-.5M3 18.5l.5-3.5';

export const WeatherForeground: React.FC<WeatherForegroundProps> = ({ weather, reducedMotion }) => {
    if (weather === 'snow') {
        // Flocos de neve à frente dos Pokémon: caem devagar com balanço
        // lateral e uma rotação lenta, pequenos e translúcidos para não
        // esconder sprites, terreno ou cenário.
        return (
            <div
                className={`weather-foreground weather-foreground--snow ${reducedMotion ? 'weather--static' : ''}`}
                aria-hidden="true"
                data-weather-foreground="snow"
            >
                {FLAKES.map((flake, index) => (
                    <span
                        key={`flake-${index}`}
                        className="weather-snowflake"
                        style={{
                            left: flake.left,
                            width: flake.size,
                            height: flake.size,
                            opacity: flake.opacity,
                            animationDelay: flake.animationDelay,
                            animationDuration: flake.animationDuration,
                            ['--flake-sway' as string]: flake.sway,
                            ['--flake-spin' as string]: flake.spin,
                        } as React.CSSProperties}
                    >
                        <svg className="weather-snowflake-art" viewBox="0 0 24 24" role="presentation" focusable="false">
                            <path d={FLAKE_PATH} />
                        </svg>
                    </span>
                ))}
            </div>
        );
    }

    if (weather === 'hail') {
        // Granizo à frente dos Pokémon: o mesmo conjunto de animações da
        // chuva (queda rápida em CSS puro), mas a maioria das partículas é
        // pedra de gelo de forma variada; o resto cai como gota.
        return (
            <div
                className={`weather-foreground weather-foreground--hail ${reducedMotion ? 'weather--static' : ''}`}
                aria-hidden="true"
                data-weather-foreground="hail"
            >
                {HAIL.map((particle, index) => (
                    <span
                        key={`hail-${index}`}
                        data-hail-kind={particle.kind}
                        className={`weather-hail-particle weather-hail-particle--${particle.kind}`}
                        style={{
                            left: particle.left,
                            width: particle.width,
                            height: particle.height,
                            opacity: particle.opacity,
                            animationDelay: particle.animationDelay,
                            animationDuration: particle.animationDuration,
                            clipPath: particle.clipPath || undefined,
                            borderRadius: particle.borderRadius,
                            ['--drop-drift' as string]: particle.drift,
                        } as React.CSSProperties}
                    />
                ))}
            </div>
        );
    }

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
