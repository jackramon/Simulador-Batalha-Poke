import React from 'react';
import { getSandWhirlPosition, getSunPosition } from './battleSceneStyles';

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
