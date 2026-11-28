import { useSyncExternalStore } from 'react';
import {
  getReducedMotionServerSnapshot,
  getReducedMotionSnapshot,
  subscribeReducedMotion,
} from '../utils/motionPreference';

/** Reage em tempo real à preferência prefers-reduced-motion do usuário. */
export const usePrefersReducedMotion = (): boolean => useSyncExternalStore(
  subscribeReducedMotion,
  getReducedMotionSnapshot,
  getReducedMotionServerSnapshot,
);
