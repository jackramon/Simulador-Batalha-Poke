import React from 'react';

export interface WeatherLayerProps {
    weather: string;
    isMaximized: boolean;
    /** Movimento reduzido: os efeitos ambientes ficam estáticos (sem keyframes). */
    reducedMotion: boolean;
}

const RAIN_STYLE: React.CSSProperties = {
    backgroundImage: `linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)`,
    backgroundSize: '20px 30px, 30px 20px',
    backgroundRepeat: 'repeat',
};

const RAIN_FAST_STYLE: React.CSSProperties = {
    backgroundImage: `linear-gradient(90deg, rgba(255,255,255,0.8) 2px, transparent 2px), linear-gradient(90deg, rgba(255,255,255,0.7) 2px, transparent 2px)`,
    backgroundSize: '40px 60px, 50px 50px',
    backgroundRepeat: 'repeat',
    filter: 'drop-shadow(0 0 1px rgba(255,255,255,0.4))',
};

const SAND_STYLE: React.CSSProperties = {
    backgroundImage: 'url("data:image/svg+xml,%3Csvg viewBox=\'0 0 200 200\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'noiseFilter\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.8\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23noiseFilter)\' opacity=\'0.5\'/%3E%3C/svg%3E")',
    backgroundSize: '200px 200px',
};

/**
 * Camada de clima: cada clima tem leitura própria (sol, chuva, neve/granizo,
 * areia) sem cobrir sprites ou competir com ataques (a cena reduz a opacidade
 * ambiente durante animações). Decorativa: `aria-hidden` e pointer-events none.
 */
export const WeatherLayer: React.FC<WeatherLayerProps> = ({ weather, isMaximized, reducedMotion }) => {
    const motionClass = reducedMotion ? 'weather--static' : '';

    switch (weather) {
        case 'rain':
            return (
                <div className={`weather-layer weather-rain ${motionClass}`} aria-hidden="true">
                    <div className="weather-cloud-band" />
                    <div className="weather-rain-field weather-rain-field--slow">
                        <div className={`weather-rain-sheet ${reducedMotion ? '' : 'animate-rain-slow'}`} style={RAIN_STYLE} />
                    </div>
                    <div className="weather-rain-field weather-rain-field--fast">
                        <div className={`weather-rain-sheet ${reducedMotion ? '' : 'animate-rain-fast'}`} style={RAIN_FAST_STYLE} />
                    </div>
                    <div className="weather-rain-sheen" />
                </div>
            );
        case 'sun':
            return (
                <div className={`weather-layer weather-sun ${motionClass}`} aria-hidden="true">
                    <div className={`weather-sun-glow ${reducedMotion ? '' : 'animate-pulse-slow'}`} />
                    <div className="weather-sun-disc" />
                    <div className="weather-sun-rays" />
                </div>
            );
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
