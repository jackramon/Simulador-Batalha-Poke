import React from 'react';
import { getSandWhirlPosition, getSunPosition } from './battleSceneStyles';

/** Quantidade de nuvens do Céu Limpo dividida em três faixas de profundidade. */
const CLEAR_CLOUD_COUNT = 9;

/** PRNG determinístico xorshift32 local à visualização (não toca o PRNG da batalha). */
const createCloudRandom = (seed: number) => {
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

interface ClearCloudSpec {
    depth: 'far' | 'mid' | 'near';
    top: string;
    width: string;
    height: string;
    opacity: number;
    animationDelay: string;
    animationDuration: string;
    from: string;
    mid: string;
    to: string;
    touch: string;
}

/**
 * Nuvens do Céu Limpo: cada uma cruza o céu inteiro da esquerda para a
 * direita em CSS puro (sem timer, sem sorteio em tempo real), com faixa
 * vertical, atraso e duração próprios. As profundidades dividem o conjunto:
 * nuvens distantes são pequenas, altas e lentas; as próximas, grandes, baixas
 * e rápidas. Atrasos negativos (0 a −a duração) espalham as nuvens pelo céu
 * já na montagem, então nenhuma nasce visivelmente na borda.
 */
const buildClearClouds = (): ClearCloudSpec[] => {
    const random = createCloudRandom(0x5eedc1ea);
    return Array.from({ length: CLEAR_CLOUD_COUNT }, (_, index) => {
        const depth = index < 3 ? 'far' : index < 6 ? 'mid' : 'near';
        const width = depth === 'far'
            ? round(17 + random() * 9, 1)
            : depth === 'mid'
                ? round(24 + random() * 11, 1)
                : round(32 + random() * 10, 1);
        const height = round(width * (0.3 + random() * 0.08), 1);
        const top = depth === 'far'
            ? round(1 + random() * 8, 1)
            : depth === 'mid'
                ? round(9 + random() * 8, 1)
                : round(17 + random() * 7, 1);
        const duration = depth === 'far'
            ? round(78 + random() * 34, 1)
            : depth === 'mid'
                ? round(56 + random() * 26, 1)
                : round(42 + random() * 18, 1);
        const delay = round(-(random() * duration), 1);
        const opacity = round(
            depth === 'far' ? 0.58 + random() * 0.14 : depth === 'mid' ? 0.72 + random() * 0.14 : 0.82 + random() * 0.13,
            2,
        );
        // A nuvem começa fora do palco à esquerda e termina fora à direita:
        // largura em % do palco somada à margem; o ponto médio fica levemente
        // abaixo da metade para a deriva vertical parecer natural.
        const from = round(-(width + 6), 1);
        const to = round(100 + width * 0.35, 1);
        const mid = round((from + to) / 2 + (random() * 8 - 4), 1);
        // Posição parada do movimento reduzido: espalhada pelo céu inteiro.
        const touch = round(4 + index * 9.5 + random() * 5, 1);
        return {
            depth,
            top: `${top}%`,
            width: `${width}%`,
            height: `${height}%`,
            opacity,
            animationDelay: `${delay}s`,
            animationDuration: `${duration}s`,
            from: `${from}%`,
            mid: `${mid}%`,
            to: `${to}%`,
            touch: `${touch}%`,
        };
    });
};

const CLEAR_CLOUDS: ClearCloudSpec[] = buildClearClouds();

export interface WeatherLayerProps {
    weather: string;
    isMaximized: boolean;
    /** Movimento reduzido: os efeitos ambientes ficam estáticos (sem keyframes). */
    reducedMotion: boolean;
    /** Turnos restantes do clima: posiciona o sol na travessia (só apresentação). */
    weatherTurns?: number;
}

/**
 * Camada de clima: cada clima tem leitura própria (sol, chuva, neve/granizo,
 * areia) sem cobrir sprites ou competir com ataques (a cena reduz a opacidade
 * ambiente durante animações). Decorativa: `aria-hidden` e pointer-events none.
 */
export const WeatherLayer: React.FC<WeatherLayerProps> = ({ weather, reducedMotion, weatherTurns }) => {
    const motionClass = reducedMotion ? 'weather--static' : '';

    switch (weather) {
        case 'rain':
            // Chuva de tempestade: as nuvens escuras ficam no céu (atrás dos Pokémon); as
            // gotas e os relâmpagos vivem em WeatherForeground, à frente dos sprites.
            return (
                <div className={`weather-layer weather-rain ${motionClass}`} aria-hidden="true">
                    <div className="weather-storm-sky" />
                    <div className="weather-cloud-band" />
                    <div className="weather-storm-clouds">
                        <div className={`weather-storm-cloud weather-storm-cloud--a ${reducedMotion ? '' : 'animate-storm-cloud'}`} />
                        <div className={`weather-storm-cloud weather-storm-cloud--b ${reducedMotion ? '' : 'animate-storm-cloud-slow'}`} />
                        <div className={`weather-storm-cloud weather-storm-cloud--c ${reducedMotion ? '' : 'animate-storm-cloud'}`} />
                        <div className={`weather-storm-cloud weather-storm-cloud--d ${reducedMotion ? '' : 'animate-storm-cloud-slow'}`} />
                    </div>
                    <div className="weather-rain-sheen" />
                </div>
            );
        case 'sun': {
            // Sol Forte: o disco atravessa o céu conforme os turnos restantes
            // caem (nasce à direita, se põe à esquerda); raios finos giram ao
            // redor dele e o céu azul clareia perto da sua posição atual.
            const sun = getSunPosition(weatherTurns);
            const sunStyle = {
                '--sun-x': `${sun.centerX}%`,
                '--sun-y': `${sun.centerY}%`,
            } as React.CSSProperties;
            return (
                <div className={`weather-layer weather-sun ${motionClass}`} aria-hidden="true" style={sunStyle}>
                    <div className="weather-sun-sky" />
                    <div
                        className="weather-sun-carrier"
                        data-sun-remaining={sun.remaining}
                        data-sun-stage={sun.stage}
                        style={{ left: `${sun.centerX}%`, top: `${sun.centerY}%` }}
                    >
                        <div className={`weather-sun-glow ${reducedMotion ? '' : 'animate-pulse-slow'}`} />
                        <div className={`weather-sun-rays ${reducedMotion ? '' : 'animate-sun-rays'}`} />
                        <div className="weather-sun-disc" />
                    </div>
                </div>
            );
        }
        case 'sand': {
            // Tempestade de Areia ao fundo: céu ocre empoeirado e um redemoinho
            // ao longe que gira no próprio eixo e atravessa a tela da esquerda
            // para a direita conforme os turnos restantes caem — no mesmo
            // sentido dos grãos (WeatherForeground, à frente dos Pokémon).
            const whirl = getSandWhirlPosition(weatherTurns);
            return (
                <div className={`weather-layer weather-sand ${motionClass}`} aria-hidden="true">
                    <div className="weather-sand-sky" />
                    <div className="weather-sand-haze" />
                    <div
                        className="weather-sand-whirl-carrier"
                        data-sand-whirl-remaining={whirl.remaining}
                        data-sand-whirl-stage={whirl.stage}
                        style={{ left: `${whirl.centerX}%`, top: `${whirl.centerY}%` }}
                    >
                        <div className={`weather-sand-whirl-funnel ${reducedMotion ? '' : 'animate-sand-whirl'}`}>
                            <div className={`weather-sand-whirl-bands ${reducedMotion ? '' : 'animate-sand-whirl-bands'}`} />
                        </div>
                        <div className="weather-sand-whirl-base" />
                    </div>
                </div>
            );
        }
        case 'hail':
        case 'snow':
            // Neve ao fundo: só a névoa fria; os flocos vivem em
            // WeatherForeground. Granizo ao fundo: névoa fria sob um céu
            // mais escuro (data-weather no palco); as pedras e gotas vivem
            // em WeatherForeground, à frente dos Pokémon.
            return (
                <div className={`weather-layer weather-${weather} ${motionClass}`} aria-hidden="true">
                    <div className="weather-cold-haze" />
                </div>
            );
        default:
            // Céu Limpo: nuvens brancas cruzam o céu azul da esquerda para a
            // direita em movimento contínuo e suave (CSS puro, durações de
            // dezenas de segundos), com variação determinística por nuvem.
            // Atrasos negativos distintos posicionam cada nuvem já na
            // montagem; no movimento reduzido elas ficam paradas, espalhadas.
            return (
                <div className={`weather-layer weather-clear ${motionClass}`} aria-hidden="true">
                    {CLEAR_CLOUDS.map((cloud, index) => (
                        <div
                            key={`clear-cloud-${index}`}
                            data-cloud-depth={cloud.depth}
                            className={`weather-cloud ${reducedMotion ? '' : 'animate-clear-cloud'}`}
                            style={{
                                top: cloud.top,
                                width: cloud.width,
                                height: cloud.height,
                                opacity: cloud.opacity,
                                animationDelay: cloud.animationDelay,
                                animationDuration: cloud.animationDuration,
                                ['--cloud-from' as string]: cloud.from,
                                ['--cloud-mid' as string]: cloud.mid,
                                ['--cloud-to' as string]: cloud.to,
                                ['--cloud-touch' as string]: cloud.touch,
                                ['--cloud-drift' as string]: `${(index % 3) - 1}%`,
                            } as React.CSSProperties}
                        />
                    ))}
                </div>
            );
    }
};
