import { useEffect, useState } from 'react';
import { Cloud } from 'lucide-react';
import {
  GOOGLE_WEATHER_ICONS,
  MAKIN_ICONS,
  METEOCONS_ICONS,
  TOMORROW_ICONS,
  YRNO_ICONS,
} from '../constants/weather';
import type { IconSetMode } from '../types/meteo';
import { getIconFileForCondition } from '../utils/runnerMath';

interface WeatherIconProps {
  code: number;
  isDay: boolean;
  cdnUrl?: string;
  text?: string;
  mode: IconSetMode;
  size?: number;
  className?: string;
}

function getExternalPackUrl(mode: IconSetMode, code: number, isDay: boolean, text: string, cdnUrl: string): string | null {
  const tl = (text || '').toLowerCase();
  const isFogOrSmog =
    tl.includes('zadymien') ||
    tl.includes('smoke') ||
    tl.includes('haze') ||
    tl.includes('smog') ||
    tl.includes('mgł') ||
    tl.includes('fog');

  if (mode === 'google') {
    const entry = isFogOrSmog
      ? { day: 'haze_fog_dust_smoke.svg', night: 'haze_fog_dust_smoke.svg' }
      : GOOGLE_WEATHER_ICONS[code] || GOOGLE_WEATHER_ICONS[1000];
    const file = isDay ? entry.day : entry.night;
    return `https://raw.githubusercontent.com/bignutty/google-weather-icons/main/icons/weather/flat/${file}`;
  }

  if (mode === 'meteocons') {
    const entry = isFogOrSmog
      ? { day: 'fog-day.svg', night: 'fog-night.svg' }
      : METEOCONS_ICONS[code] || METEOCONS_ICONS[1000];
    const file = isDay ? entry.day : entry.night;
    return `https://cdn.jsdelivr.net/npm/@bybas/weather-icons@2.0.0/production/fill/all/${file}`;
  }

  if (mode === 'meteocons-line') {
    const entry = isFogOrSmog
      ? { day: 'fog-day.svg', night: 'fog-night.svg' }
      : METEOCONS_ICONS[code] || METEOCONS_ICONS[1000];
    const file = isDay ? entry.day : entry.night;
    return `https://cdn.jsdelivr.net/npm/@bybas/weather-icons@2.0.0/production/line/all/${file}`;
  }

  if (mode === 'yrno') {
    const entry = isFogOrSmog ? { day: 'fog.svg', night: 'fog.svg' } : YRNO_ICONS[code] || YRNO_ICONS[1000];
    const file = isDay ? entry.day : entry.night;
    return `https://cdn.jsdelivr.net/gh/metno/weathericons@main/weather/svg/${file}`;
  }

  if (mode === 'tomorrow') {
    const entry = isFogOrSmog
      ? { day: '20000_fog_large@2x.png', night: '20000_fog_large@2x.png' }
      : TOMORROW_ICONS[code] || TOMORROW_ICONS[1000];
    const file = isDay ? entry.day : entry.night;
    return `https://cdn.jsdelivr.net/gh/Tomorrow-IO-API/tomorrow-weather-codes@master/V2_icons/large/png/${file}`;
  }

  if (mode === 'makin') {
    const entry = isFogOrSmog
      ? { day: 'fog-day.svg', night: 'fog-night.svg' }
      : MAKIN_ICONS[code] || MAKIN_ICONS[1000];
    const file = isDay ? entry.day : entry.night;
    return `https://cdn.jsdelivr.net/gh/Makin-Things/weather-icons@master/animated/${file}`;
  }

  if (mode === 'api' && cdnUrl) {
    let formattedCdn = cdnUrl.startsWith('//') ? `https:${cdnUrl}` : cdnUrl;
    if (formattedCdn.includes('/64x64/')) {
      formattedCdn = formattedCdn.replace('/64x64/', '/128x128/');
    }
    return formattedCdn;
  }

  return null;
}

export function WeatherIcon({
  code,
  isDay,
  cdnUrl = '',
  text = '',
  mode,
  size = 64,
  className = '',
}: WeatherIconProps) {
  const [fallbackLevel, setFallbackLevel] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    setFallbackLevel(0);
  }, [code, isDay, mode, cdnUrl]);

  const iconFiles = getIconFileForCondition(code, text);
  const fileName = isDay ? iconFiles.day : iconFiles.night;
  const baseUrl = import.meta.env.BASE_URL || './';
  const localPath = `${baseUrl}weather-icons/${isDay ? 'day' : 'night'}/${fileName}`;
  const defaultLocalPath = `${baseUrl}weather-icons/${isDay ? 'day' : 'night'}/143.svg`;

  const externalUrl = getExternalPackUrl(mode, code, isDay, text, cdnUrl);

  let src = localPath;
  if (externalUrl && fallbackLevel === 0) {
    src = externalUrl;
  } else if (fallbackLevel === 1) {
    src = externalUrl ? localPath : defaultLocalPath;
  }

  if (fallbackLevel >= 2) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] ${className}`}
        style={{ width: size, height: size }}
        aria-label={text || 'Ikona pogody'}
      >
        <Cloud className="h-1/2 w-1/2" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={text || 'Ikona pogody'}
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      onError={() => setFallbackLevel((prev) => (prev < 2 ? ((prev + 1) as 0 | 1 | 2) : 2))}
      className={`object-contain select-none ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
