import { useCallback, useEffect, useState } from 'react';

/**
 * Hook da Web Fullscreen API (sem hacks de CSS, zoom ou posição fixa).
 *
 * - Detecta suporte por `document.fullscreenEnabled` (com fallback webkit) ou
 *   pela presença de `requestFullscreen`/`webkitRequestFullscreen`.
 * - `isFullscreen` deriva de `document.fullscreenElement` e é mantido
 *   sincronizado pelos eventos `fullscreenchange`/`fullscreenerror`
 *   (e pelos equivalentes webkit legados).
 * - Falhas e recusas (NotAllowedError, API ausente) nunca propagam: a
 *   aplicação segue intacta e um toast pt-BR é emitido pelo padrão
 *   `show-toast` já usado no restante da interface.
 * - Nenhum estado é persistido em localStorage.
 */

type FullscreenDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void>;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void>;
};

const getFullscreenElement = (): Element | null => {
  if (typeof document === 'undefined') return null;
  const doc = document as FullscreenDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
};

const getRequestFullscreen = (): (() => Promise<void>) | null => {
  if (typeof document === 'undefined') return null;
  const el = document.documentElement as FullscreenElement;
  if (typeof el.requestFullscreen === 'function') return () => el.requestFullscreen();
  if (typeof el.webkitRequestFullscreen === 'function') return () => el.webkitRequestFullscreen!();
  return null;
};

export const isFullscreenSupported = (): boolean => {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  const flag = doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled;
  if (flag === false) return false;
  return flag === true || getRequestFullscreen() !== null;
};

const notificarFalha = (detail: string) => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('show-toast', { detail }));
};

export function useFullscreen() {
  const [isSupported] = useState<boolean>(() => isFullscreenSupported());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => getFullscreenElement() !== null);

  useEffect(() => {
    if (!isSupported) return undefined;
    const sync = () => setIsFullscreen(getFullscreenElement() !== null);
    const doc = document as FullscreenDocument;
    doc.addEventListener('fullscreenchange', sync);
    doc.addEventListener('fullscreenerror', sync);
    doc.addEventListener('webkitfullscreenchange', sync as EventListener);
    return () => {
      doc.removeEventListener('fullscreenchange', sync);
      doc.removeEventListener('fullscreenerror', sync);
      doc.removeEventListener('webkitfullscreenchange', sync as EventListener);
    };
  }, [isSupported]);

  const toggleFullscreen = useCallback(async () => {
    if (!isSupported) return;
    const entrando = getFullscreenElement() === null;
    try {
      if (entrando) {
        const request = getRequestFullscreen();
        if (!request) throw new Error('requestFullscreen indisponível');
        await request();
      } else {
        const doc = document as FullscreenDocument;
        const exit = doc.exitFullscreen?.bind(doc) ?? doc.webkitExitFullscreen?.bind(doc);
        if (!exit) throw new Error('exitFullscreen indisponível');
        await exit();
      }
    } catch {
      // Entrada/saída negada ou API indisponível: a UI permanece estável.
      notificarFalha(entrando ? 'Não foi possível ativar a tela cheia.' : 'Não foi possível sair da tela cheia.');
    }
  }, [isSupported]);

  return { isSupported, isFullscreen, toggleFullscreen };
}
