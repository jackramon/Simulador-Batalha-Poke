import React from 'react';
import { getSunPosition } from './battleSceneStyles';

export interface WeatherLayerProps {
    weather: string;
    isMaximized: boolean;
    /** Movimento reduzido: os efeitos ambientes ficam estáticos (sem keyframes). */
    reducedMotion: boolean;
    /** Turnos restantes do clima: posiciona o sol na travessia (só apresentação). */
    weatherTurns?: number;
}

const SAND_STYLE: React.CSSProperties = {
    backgroundImage: 'url("data:image/svg+xml,%3Csvg viewBox=\'0 0 200 200\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'noiseFilter\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.8\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23noiseFilter)\' opacity=\'0.5\'/%3E%3C/svg%3E")',
    backgroundSize: '200px 200px',
};

/**
 * Camada de clima: cada clima tem leitura própria (sol, chuva, neve/granizo,
 * areia) sem cobrir sprites ou competir com ataques (a cena reduz a opacidade
 * ambiente durante animações). Decorativa: `aria-hidden` e pointer-events none.
 */
export const WeatherLayer: React.FC<WeatherLayerProps> = ({ weather, isMaximized, reducedMotion, weatherTurns }) => {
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
        case 'sand':
            return (
                <div className={`weather-layer weather-sand ${motionClass}`} aria-hidden="true">
                    <div className="weather-sand-haze" />
                    <div className={`weather-sand-noise ${reducedMotion ? '' : 'animate-sand'}`} style={SAND_STYLE} />
                    <div className="weather-sand-streaks" />
                </div>
            );
        case 'hail':
        case 'snow':
            return (
                <div className={`weather-layer weather-${weather} ${motionClass}`} aria-hidden="true">
                    <div className="weather-cold-haze" />
                    <div
                        className={`weather-snow-field ${reducedMotion ? '' : 'animate-snow'}`}
                        style={{ animationDuration: isMaximized || reducedMotion ? '3.5s' : '1.5s' }}
                    />
                    {weather === 'hail' && <div className="weather-hail-streaks" />}
                </div>
            );
        default:
            return (
                <div className={`weather-layer weather-clear ${motionClass}`} aria-hidden="true">
                    <div className="weather-cloud weather-cloud--a" />
                    <div className="weather-cloud weather-cloud--b" />
                </div>
            );
    }
};
