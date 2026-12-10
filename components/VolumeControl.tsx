
import React, { useState, useEffect, useRef } from 'react';
import AudioManager from '../services/audio/AudioManager';

interface VolumeControlProps {
    type?: 'master' | 'music';
    label?: string;
}

export const VolumeControl: React.FC<VolumeControlProps> = ({ type = 'master', label }) => {
    const isMusic = type === 'music';
    const nomeCanal = label || (isMusic ? 'Música' : 'Efeitos Sonoros');
    const rotuloSilenciar = isMusic ? 'Silenciar música' : 'Silenciar efeitos sonoros';
    const rotuloReativar = isMusic ? 'Reativar música' : 'Reativar efeitos sonoros';

    // Estado inicial sempre espelhado no AudioManager (fonte única, já persistido).
    const [volume, setVolume] = useState(
        isMusic ? AudioManager.getMusicVolume() : AudioManager.getMasterVolume()
    );
    const [isMuted, setIsMuted] = useState(volume === 0);
    const [isExpanded, setIsExpanded] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    /** Aplica um volume arbitrário vindo do slider: 0 silencia, acima de 0 reativa. */
    const aplicarVolume = (novo: number) => {
        const valor = Number.isFinite(novo) ? Math.max(0, Math.min(100, Math.round(novo))) : 0;
        setVolume(valor);
        setIsMuted(valor === 0);
        if (isMusic) {
            AudioManager.setMusicVolume(valor);
        } else {
            AudioManager.setMasterVolume(valor);
        }
    };

    /** Um clique silencia; o segundo restaura o último volume não zero do canal. */
    const handleToggleMute = () => {
        const novo = isMusic ? AudioManager.alternarMudoMusic() : AudioManager.alternarMudoMaster();
        setVolume(novo);
        setIsMuted(novo === 0);
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        aplicarVolume(parseInt(e.target.value, 10));
    };

    // Fecha o controle ao clicar fora dele
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsExpanded(false);
            }
        };

        if (isExpanded) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isExpanded]);

    const getIcon = () => {
        if (volume === 0) return isMusic ? '🔕' : '🔇';
        if (volume < 50) return isMusic ? '🎵' : '🔉';
        return isMusic ? '🎶' : '🔊';
    };

    const getMuteIcon = () => {
        if (isMuted) return isMusic ? '🔕' : '🔇';
        return isMusic ? '🎵' : '🔊';
    };

    return (
        <div
            ref={containerRef}
            className={`flex items-center bg-white/90 backdrop-blur-sm border border-gray-200 shadow-sm transition-all duration-300 ease-out z-50 ${isExpanded ? 'w-auto px-3 py-2 gap-2 rounded-2xl' : 'w-auto h-10 px-1 gap-1 rounded-full hover:scale-105'}`}
        >
            <button
                type="button"
                aria-label={isMuted ? rotuloReativar : rotuloSilenciar}
                aria-pressed={isMuted}
                title={isMuted ? rotuloReativar : rotuloSilenciar}
                className="text-lg leading-none select-none focus:outline-none flex items-center justify-center w-8 h-8 rounded-full hover:bg-gray-100"
                onClick={handleToggleMute}
            >
                <span aria-hidden="true">{getMuteIcon()}</span>
            </button>

            <button
                type="button"
                aria-label={isMusic ? 'Controle de volume da música' : 'Controle de volume dos efeitos sonoros'}
                aria-expanded={isExpanded}
                title={nomeCanal}
                className="text-lg leading-none select-none focus:outline-none flex items-center justify-center w-8 h-8 rounded-full hover:bg-gray-100"
                onClick={() => setIsExpanded(prev => !prev)}
            >
                <span aria-hidden="true">{getIcon()}</span>
            </button>
            
            {isExpanded && (
                <div className="flex flex-col w-32 animate-fade-in origin-left whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    {label && <span className="text-[8px] font-black text-gray-500 uppercase leading-none mb-1 ml-1">{label}</span>}
                    <div className="flex items-center gap-2">
                        <input 
                            type="range" 
                            min="0" 
                            max="100" 
                            value={volume} 
                            aria-label={type === 'music' ? 'Volume da música' : 'Volume dos efeitos sonoros'}
                            onChange={handleChange}
                            className="flex-1 min-w-0 h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                        />
                        <span className="text-xs font-mono font-bold text-gray-600 w-6 text-right">{volume}%</span>
                    </div>
                </div>
            )}
        </div>
    );
};
