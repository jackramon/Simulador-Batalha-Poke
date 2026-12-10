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

    // Identidade visual (hotfix UX-03.1): o mudo é uma AÇÃO DE ESTADO com texto
    // (MUDO/ATIVAR) e cor própria quando silenciado; o botão do slider é um
    // IDENTIFICADOR NEUTRO de volume (🎚 VOL + percentual). Nenhum dos dois depende
    // apenas de emoji: os textos permanecem distintos com qualquer renderização de fonte.
    const classeMudo = isMuted
        ? 'bg-rose-700 text-white border-rose-700 hover:bg-rose-800 dark:bg-rose-900 dark:text-rose-100 dark:border-rose-600 dark:hover:bg-rose-800'
        : 'bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200 dark:bg-amber-900/40 dark:text-amber-100 dark:border-amber-600/70 dark:hover:bg-amber-900/60';

    return (
        <div
            ref={containerRef}
            data-audio-controls=""
            data-audio-channel={type}
            className="relative z-50 flex flex-col items-center gap-0.5"
        >
            {/* Rótulo compacto e permanente do canal (hotfix UX-03.1): visível
                recolhido, expandido, na tela inicial e na batalha, nos dois temas.
                Não depende de tooltip nem do dropdown e nunca é truncado. */}
            {label && (
                <span
                    data-audio-label={type}
                    className="px-1.5 py-0.5 rounded-full bg-indigo-700 text-white dark:bg-indigo-200 dark:text-indigo-950 text-[9px] font-black uppercase tracking-wide leading-none select-none"
                >
                    {label}
                </span>
            )}

            <div
                className={`relative flex items-center bg-white/90 dark:bg-slate-800/90 backdrop-blur-sm border border-gray-200 dark:border-slate-600 shadow-sm transition-all duration-300 ease-out z-50 ${isExpanded ? 'w-auto h-10 px-1 gap-1 rounded-2xl' : 'w-auto h-10 px-1 gap-1 rounded-full hover:scale-105'}`}
            >
                <button
                    type="button"
                    aria-label={isMuted ? rotuloReativar : rotuloSilenciar}
                    aria-pressed={isMuted}
                    title={isMuted ? rotuloReativar : rotuloSilenciar}
                    className={`h-8 px-1 rounded-full border flex items-center justify-center gap-0.5 text-[9px] font-black uppercase leading-none select-none focus:outline-none transition-colors ${classeMudo}`}
                    onClick={handleToggleMute}
                >
                    <span aria-hidden="true" className="text-xs">{isMuted ? '🔇' : '⛔'}</span>
                    <span>{isMuted ? 'ATIVAR' : 'MUDO'}</span>
                </button>

                <button
                    type="button"
                    aria-label={isMusic ? 'Controle de volume da música' : 'Controle de volume dos efeitos sonoros'}
                    aria-expanded={isExpanded}
                    title={nomeCanal}
                    className="h-8 px-1 rounded-full border bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200 dark:bg-slate-700 dark:border-slate-500 dark:text-slate-100 dark:hover:bg-slate-600 flex items-center justify-center gap-0.5 text-[9px] font-black uppercase leading-none select-none focus:outline-none transition-colors"
                    onClick={() => setIsExpanded(prev => !prev)}
                >
                    <span aria-hidden="true" className="text-xs">🎚</span>
                    <span>VOL</span>
                    <span className="tabular-nums">{volume}%</span>
                </button>

                {isExpanded && (
                    <div className="absolute right-0 top-full mt-2 z-50 flex flex-col w-32 animate-fade-in origin-right whitespace-nowrap rounded-xl border border-gray-200 dark:border-slate-600 bg-white/95 dark:bg-slate-800/95 backdrop-blur-sm shadow-sm px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-2">
                            <input
                                type="range"
                                min="0"
                                max="100"
                                value={volume}
                                aria-label={type === 'music' ? 'Volume da música' : 'Volume dos efeitos sonoros'}
                                onChange={handleChange}
                                className="flex-1 min-w-0 h-1.5 bg-gray-200 dark:bg-slate-600 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                            />
                            <span className="text-xs font-mono font-bold text-gray-600 dark:text-slate-300 w-6 text-right">{volume}%</span>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};