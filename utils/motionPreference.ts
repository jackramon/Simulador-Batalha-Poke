export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const getMediaQueryList = (): MediaQueryList | null => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  return window.matchMedia(REDUCED_MOTION_QUERY);
};

/** Preferência do usuário por movimento reduzido; falso quando a API não existe. */
export const prefersReducedMotion = (): boolean => getMediaQueryList()?.matches ?? false;

/** Zera atrasos não essenciais quando o usuário pede movimento reduzido. */
export const getMotionAwareDelay = (delay: number): number => (prefersReducedMotion() ? 0 : delay);

/** Assinatura para usePrefersReducedMotion (mudanças do sistema em tempo real). */
export const subscribeReducedMotion = (onChange: () => void): (() => void) => {
  const mediaQuery = getMediaQueryList();
  if (!mediaQuery) return () => {};
  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', onChange);
    return () => mediaQuery.removeEventListener('change', onChange);
  }
  mediaQuery.addListener(onChange);
  return () => mediaQuery.removeListener(onChange);
};

export const getReducedMotionSnapshot = (): boolean => prefersReducedMotion();
export const getReducedMotionServerSnapshot = (): boolean => false;
