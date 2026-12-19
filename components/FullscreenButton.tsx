import React from 'react';
import { useFullscreen } from '../hooks/useFullscreen';

/**
 * Botão de tela cheia pela Web Fullscreen API.
 * Mesma linha de controles do tema e do áudio (App.tsx e BattleLayout.tsx).
 * Não renderiza nada quando a API não existe ou está desabilitada.
 */
export const FullscreenButton: React.FC = () => {
  const { isSupported, isFullscreen, toggleFullscreen } = useFullscreen();

  if (!isSupported) return null;

  const label = isFullscreen ? 'Sair da tela cheia' : 'Entrar em tela cheia';

  return (
    <button
      type="button"
      data-fullscreen-toggle=""
      onClick={() => { void toggleFullscreen(); }}
      aria-pressed={isFullscreen}
      aria-label={label}
      title={label}
      className="w-10 h-10 flex items-center justify-center rounded-full bg-white/90 dark:bg-slate-700 backdrop-blur-sm border border-gray-200 dark:border-slate-600 shadow-sm hover:scale-110 transition-transform text-gray-700 dark:text-slate-100"
    >
      {isFullscreen ? (
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="4 14 10 14 10 20" />
          <polyline points="20 10 14 10 14 4" />
          <line x1="14" y1="10" x2="21" y2="3" />
          <line x1="3" y1="21" x2="10" y2="14" />
        </svg>
      ) : (
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="15 3 21 3 21 9" />
          <polyline points="9 21 3 21 3 15" />
          <line x1="21" y1="3" x2="14" y2="10" />
          <line x1="3" y1="21" x2="10" y2="14" />
        </svg>
      )}
    </button>
  );
};
