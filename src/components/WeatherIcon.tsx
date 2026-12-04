import { useState } from 'react';
import { Cloud } from 'lucide-react';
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

  const iconFiles = getIconFileForCondition(code, text);
  const fileName = isDay ? iconFiles.day : iconFiles.night;
  const baseUrl = import.meta.env.BASE_URL || './';
  const localPath = `${baseUrl}weather-icons/${isDay ? 'day' : 'night'}/${fileName}`;
  const defaultLocalPath = `${baseUrl}weather-icons/${isDay ? 'day' : 'night'}/143.svg`;

  let formattedCdn = cdnUrl ? (cdnUrl.startsWith('//') ? `https:${cdnUrl}` : cdnUrl) : '';
  if (formattedCdn.includes('/64x64/')) {
    formattedCdn = formattedCdn.replace('/64x64/', '/128x128/');
  }

  let src = localPath;
  if (mode === 'api' && formattedCdn && fallbackLevel === 0) {
    src = formattedCdn;
  } else if (fallbackLevel === 1) {
    src = mode === 'api' ? localPath : defaultLocalPath;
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
