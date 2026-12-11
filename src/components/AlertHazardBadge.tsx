import {
  Car,
  CloudFog,
  CloudHail,
  CloudLightning,
  CloudRain,
  Factory,
  Flame,
  ShieldAlert,
  Snowflake,
  ThermometerSnowflake,
  ThermometerSun,
  Waves,
  Wind,
} from 'lucide-react';
import type { RegionalAlertCategory, RegionalAlertSeverity } from '../types/meteo';

export type AlertHazardKind =
  | 'storm'
  | 'ice'
  | 'snow'
  | 'cold'
  | 'heat'
  | 'wind'
  | 'rain'
  | 'fog'
  | 'hydro'
  | 'air'
  | 'road'
  | 'fire'
  | 'general';

interface HazardVisual {
  kind: AlertHazardKind;
  label: string;
}

export function classifyAlertHazard(text: string, category?: RegionalAlertCategory): HazardVisual {
  const src = String(text || '').toLowerCase();

  if (category === 'air' || /\b(smog|pm10|pm2\.?5|aqi|ozon)\b|jakoś[cć]\s+powietrz|pył\s+zawiesz/i.test(src)) {
    return { kind: 'air', label: 'Jakość powietrza / Smog' };
  }
  if (/burz|nawałnic|wyładowa|piorun|thunder|lightning|storm|grad|hail|trąb|tornado|squall/i.test(src)) {
    return { kind: 'storm', label: 'Burze / Wyładowania' };
  }
  if (/oblodz|gołoled|marznąc|szadź|szron|ślis|ice|freezing|black ice|sleet/i.test(src)) {
    return { kind: 'ice', label: 'Oblodzenie / Gołoledź' };
  }
  if (/śnieg|śnież|zawie|zamie|blizzard|snow/i.test(src)) {
    return { kind: 'snow', label: 'Opady śniegu / Zawieje' };
  }
  if (/mróz|mroz|przymroz|nisk.*temp|low temp|cold|frost|chill|arktycz/i.test(src)) {
    return { kind: 'cold', label: 'Mróz / Przymrozki' };
  }
  if (/upał|upal|wysok.*temp|high temp|heat|gorąc|skwar/i.test(src)) {
    return { kind: 'heat', label: 'Upał / Wysoka temperatura' };
  }
  if (/pożar|ogień|fire|wildfire/i.test(src)) {
    return { kind: 'fire', label: 'Zagrożenie pożarowe' };
  }
  if (
    category === 'hydro' ||
    /powódź|powodzi|wezbran|stan.*wód|alarmow.*wod|ostrzegawcz.*wod|flood|hydro|zator|roztop/i.test(src)
  ) {
    return { kind: 'hydro', label: 'Zagrożenie hydrologiczne' };
  }
  if (/wiatr|wichur|poryw|gale|wind/i.test(src)) {
    return { kind: 'wind', label: 'Silny wiatr' };
  }
  if (/deszcz|ulew|opad|rain|downpour|precipitation/i.test(src)) {
    return { kind: 'rain', label: 'Intensywne opady deszczu' };
  }
  if (/mgł|widzialnoś|widocznoś|fog|mist|visibility/i.test(src)) {
    return { kind: 'fog', label: 'Gęsta mgła' };
  }
  if (category === 'road' || /drog|ruch\s+drog|autostrad|objazd|zamknięt.*drog|road|traffic/i.test(src)) {
    return { kind: 'road', label: 'Utrudnienia drogowe' };
  }

  return { kind: 'general', label: 'Komunikat ostrzegawczy' };
}

export function mapWeatherApiSeverity(raw?: string): RegionalAlertSeverity {
  const s = String(raw || '').toLowerCase();
  if (s === 'extreme' || s === 'severe') return 'high';
  if (s === 'moderate') return 'medium';
  if (s === 'minor') return 'low';
  return 'info';
}

const SEVERITY_BOX_STYLES: Record<
  RegionalAlertSeverity,
  {
    box: string;
    triangleFill: string;
    triangleOuterStroke: string;
    markFill: string;
  }
> = {
  high: {
    box: 'border-red-500/50 bg-red-500/15 text-red-600 dark:text-red-400',
    triangleFill: '#dc2626',
    triangleOuterStroke: '#ffffff',
    markFill: '#ffffff',
  },
  medium: {
    box: 'border-orange-500/50 bg-orange-500/15 text-orange-600 dark:text-orange-400',
    triangleFill: '#f97316',
    triangleOuterStroke: '#ffffff',
    markFill: '#ffffff',
  },
  low: {
    box: 'border-yellow-500/60 bg-yellow-400/20 text-yellow-700 dark:border-yellow-400/50 dark:bg-yellow-400/15 dark:text-yellow-300',
    triangleFill: '#facc15',
    triangleOuterStroke: '#ca8a04',
    markFill: '#0f172a',
  },
  info: {
    box: 'border-sky-500/45 bg-sky-500/12 text-sky-600 dark:text-sky-400',
    triangleFill: '#0284c7',
    triangleOuterStroke: '#ffffff',
    markFill: '#ffffff',
  },
};

function renderPhenomenonIcon(kind: AlertHazardKind) {
  const cls = 'h-5 w-5';
  switch (kind) {
    case 'storm':
      return <CloudLightning className={cls} />;
    case 'ice':
      return <CloudHail className={cls} />;
    case 'snow':
      return <Snowflake className={cls} />;
    case 'cold':
      return <ThermometerSnowflake className={cls} />;
    case 'heat':
      return <ThermometerSun className={cls} />;
    case 'wind':
      return <Wind className={cls} />;
    case 'rain':
      return <CloudRain className={cls} />;
    case 'fog':
      return <CloudFog className={cls} />;
    case 'hydro':
      return <Waves className={cls} />;
    case 'air':
      return <Factory className={cls} />;
    case 'road':
      return <Car className={cls} />;
    case 'fire':
      return <Flame className={cls} />;
    default:
      return <ShieldAlert className={cls} />;
  }
}

interface AlertHazardBadgeProps {
  text: string;
  category?: RegionalAlertCategory;
  severity: RegionalAlertSeverity;
}

export function AlertHazardBadge({ text, category, severity }: AlertHazardBadgeProps) {
  const { kind, label } = classifyAlertHazard(text, category);
  const style = SEVERITY_BOX_STYLES[severity];

  return (
    <div
      className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border shadow-2xs ${style.box}`}
      title={`Znak ostrzegawczy: ${label}`}
      aria-label={`Znak ostrzegawczy: ${label}`}
    >
      {renderPhenomenonIcon(kind)}

      {/* Corner warning triangle sign matched to warning degree */}
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="absolute -top-1.5 -right-1.5 h-4 w-4 drop-shadow-xs"
      >
        <path
          d="M12 2.2 22 20H2L12 2.2Z"
          fill={style.triangleFill}
          stroke={style.triangleOuterStroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M12 8.8v5.2"
          stroke={style.markFill}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="12" cy="17" r="1.15" fill={style.markFill} />
      </svg>
    </div>
  );
}
