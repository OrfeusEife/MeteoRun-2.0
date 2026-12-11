import { useEffect, useState } from 'react';
import type { MobileViewMode } from '../types/meteo';

// Covers smartphones (< 640px) and tablets (640px - 1023px)
const COMPACT_DEVICE_QUERY = '(max-width: 1023px)';

export function useIsNarrowViewport(): boolean {
  const [isCompactDevice, setIsCompactDevice] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(COMPACT_DEVICE_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(COMPACT_DEVICE_QUERY);
    const update = () => setIsCompactDevice(mql.matches);
    update();
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', update);
      return () => mql.removeEventListener('change', update);
    }
    mql.addListener(update);
    return () => mql.removeListener(update);
  }, []);

  return isCompactDevice;
}

export function resolveMobileUiActive(pref: MobileViewMode, isCompactViewport: boolean): boolean {
  if (pref === 'always') return true;
  if (pref === 'off') return false;
  return isCompactViewport;
}
