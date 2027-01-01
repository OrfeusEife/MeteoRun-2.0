import {
  CloudSun,
  Compass,
  Droplets,
  Eye,
  Gauge,
  Moon,
  Sun,
  Thermometer,
  Wind,
} from 'lucide-react';
import type {
  IconSetMode,
  WeatherApiResponse,
  WeatherMainWidgetId,
  WeatherTelemetryWidgetId,
} from '../types/meteo';
import {
  DEFAULT_WEATHER_MAIN_ORDER,
  DEFAULT_WEATHER_TELEMETRY_ORDER,
  moveArrayItem,
  reorderArrayById,
} from '../utils/layoutOrder';
import {
  formatLocationHeader,
  generateWeatherSummaryText,
  getAirQualityAssessment,
  getDewPointAnalysis,
  getPressureBiometAnalysis,
  getVisibilityAnalysis,
  getWindAnalysis,
  parseSunTime,
  translateMoon,
  translateWeatherCondition,
} from '../utils/runnerMath';
import { Precipitation24hChart, Temperature24hChart } from './Charts';
import { ReorderableBlock } from './ReorderableBlock';
import { WeatherIcon } from './WeatherIcon';

interface WeatherSectionProps {
  weather: WeatherApiResponse;
  iconMode: IconSetMode;
  splitTopMode?: boolean;
  mobileMode?: boolean;
  mainOrder?: WeatherMainWidgetId[];
  telemetryOrder?: WeatherTelemetryWidgetId[];
  editLayoutMode?: boolean;
  onChangeMainOrder?: (next: WeatherMainWidgetId[]) => void;
  onChangeTelemetryOrder?: (next: WeatherTelemetryWidgetId[]) => void;
}

const WEATHER_MAIN_LABELS: Record<WeatherMainWidgetId, string> = {
  hero: 'Aktualna pogoda i kluczowe parametry',
  hourly: 'Prognoza godzinowa (12h)',
  daily: 'Prognoza na kolejne dni',
  telemetry_grid: 'Siatka widgetów meteo (wiatr, biomet, UV, wykresy)',
};

const WEATHER_TELEMETRY_LABELS: Record<WeatherTelemetryWidgetId, string> = {
  wind_rose: 'Róża wiatrów i porywy',
  pressure: 'Ciśnienie atmosferyczne',
  day_length: 'Długość dnia',
  air_quality: 'Jakość powietrza i Smog',
  moon: 'Faza Księżyca',
  uv: 'Indeks UV i Ochrona',
  visibility: 'Widoczność i Zachmurzenie',
  precip_chart: 'Prognoza opadów (24h)',
  temp_chart: 'Prognoza temperatury (24h)',
};

export function WeatherSection({
  weather,
  iconMode,
  splitTopMode = false,
  mobileMode = false,
  mainOrder = DEFAULT_WEATHER_MAIN_ORDER,
  telemetryOrder = DEFAULT_WEATHER_TELEMETRY_ORDER,
  editLayoutMode = false,
  onChangeMainOrder,
  onChangeTelemetryOrder,
}: WeatherSectionProps) {
  const { current, forecast, location } = weather;
  const now = new Date();
  const isDay = current.is_day !== 0;
  const condText = translateWeatherCondition(current.condition.code, isDay, current.condition.text);
  const dp = current.dewpoint_c ?? Math.round(current.temp_c - (100 - current.humidity) / 5);
  const dewAnalysis = getDewPointAnalysis(dp);
  const summaryText = generateWeatherSummaryText(forecast.forecastday[0]);

  const allHours = [
    ...(forecast.forecastday[0]?.hour || []),
    ...(forecast.forecastday[1]?.hour || []),
  ];
  const next12Hours = allHours.filter((h) => new Date(h.time) >= now).slice(0, 12);
  const next24 = allHours.filter((h) => new Date(h.time) >= now).slice(0, 24);

  const astro = forecast.forecastday[0]?.astro;
  const sunrise = parseSunTime(astro?.sunrise);
  const sunset = parseSunTime(astro?.sunset);

  let sunProgress = 0;
  let dayInfo = 'Ładowanie...';
  if (sunrise.includes(':') && sunset.includes(':')) {
    const [sH, sM] = sunrise.split(':').map(Number);
    const [eH, eM] = sunset.split(':').map(Number);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const sMin = sH * 60 + sM;
    const eMin = eH * 60 + eM;
    const isNightNow = nowMin < sMin || nowMin >= eMin;
    sunProgress = !isNightNow ? ((nowMin - sMin) / Math.max(eMin - sMin, 1)) * 100 : nowMin >= eMin ? 100 : 0;
    dayInfo = isNightNow ? 'Trwa noc' : `Do zachodu: ${Math.floor((eMin - nowMin) / 60)}h ${(eMin - nowMin) % 60}m`;
  }

  const moon = translateMoon(astro?.moon_phase);
  const uv = current.uv || 0;
  const windInfo = getWindAnalysis(current.wind_degree, current.wind_kph, current.gust_kph);
  const visInfo = getVisibilityAnalysis(current.vis_km, current.cloud, isDay, current.precip_mm);
  const biometInfo = getPressureBiometAnalysis(current.pressure_mb);
  const aqi = current.air_quality?.['us-epa-index'] || 1;
  const pm25 = current.air_quality?.pm2_5;
  const pm10 = current.air_quality?.pm10;
  const airAssess = getAirQualityAssessment(aqi, pm25, pm10);

  const dewToneColor =
    dewAnalysis.tone === 'good'
      ? 'text-emerald-600 dark:text-emerald-400'
      : dewAnalysis.tone === 'ok'
      ? 'text-sky-600 dark:text-sky-400'
      : dewAnalysis.tone === 'warn'
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-red-600 dark:text-red-400';

  const locDisplay = formatLocationHeader(location);

  const heroCard = (
    <section className="meteo-card panel-enter p-5 sm:p-6">
      <div className="flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-5 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
        <div className="min-w-0 sm:hidden">
          <div className="truncate text-xs font-medium text-[var(--text-muted)]">{locDisplay.subtitle}</div>
          <h3 className="mt-0.5 break-words text-xl font-bold leading-snug tracking-tight text-[var(--text-primary)]">
            {locDisplay.title}
          </h3>
        </div>

        <div className="flex items-center justify-between gap-4 sm:min-w-0 sm:flex-1 sm:justify-start sm:gap-5">
          <div className="flex min-w-0 items-center gap-3.5 sm:flex-1 sm:gap-5">
            <div className="shrink-0">
              <WeatherIcon
                code={current.condition.code}
                isDay={isDay}
                cdnUrl={current.condition.icon}
                text={condText}
                mode={iconMode}
                size={76}
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="hidden truncate text-xs font-medium text-[var(--text-muted)] sm:block">
                {locDisplay.subtitle}
              </div>
              <h3 className="mt-0.5 hidden break-words text-2xl font-bold leading-snug tracking-tight text-[var(--text-primary)] sm:block">
                {locDisplay.title}
              </h3>
              <div className="text-sm font-semibold leading-snug text-[var(--accent)] sm:mt-1 sm:text-base">
                {condText}
              </div>
            </div>
          </div>

          <div className="shrink-0 text-right sm:hidden">
            <div className="font-mono-num whitespace-nowrap text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              {current.temp_c.toFixed(1)}°C
            </div>
            <div className="font-mono-num whitespace-nowrap text-xs text-[var(--text-muted)]">
              odczuwalna {current.feelslike_c.toFixed(1)}°C
            </div>
          </div>
        </div>

        <div className="hidden shrink-0 text-right sm:block">
          <div className="font-mono-num whitespace-nowrap text-4xl font-bold tracking-tight text-[var(--text-primary)]">
            {current.temp_c.toFixed(1)}°C
          </div>
          <div className="font-mono-num whitespace-nowrap text-xs text-[var(--text-muted)]">
            odczuwalna {current.feelslike_c.toFixed(1)}°C
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="meteo-subcard p-3.5">
          <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <Thermometer className="h-3.5 w-3.5" />
            Temperatura
          </div>
          <div className="font-mono-num mt-1.5 text-base font-bold text-[var(--text-primary)]">
            {current.temp_c.toFixed(1)}°C
          </div>
          <div className="font-mono-num text-xs text-[var(--text-muted)]">
            odcz. {current.feelslike_c.toFixed(1)}°C
          </div>
        </div>

        <div className="meteo-subcard p-3.5">
          <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <Droplets className="h-3.5 w-3.5" />
            Punkt Rosy
          </div>
          <div className="font-mono-num mt-1.5 text-base font-bold text-[var(--text-primary)]">
            {dp.toFixed(1)}°C
          </div>
          <div className={`text-xs font-semibold ${dewToneColor}`}>{dewAnalysis.status}</div>
        </div>

        <div className="meteo-subcard p-3.5">
          <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <Wind className="h-3.5 w-3.5" />
            Wiatr i porywy
          </div>
          <div className="font-mono-num mt-1.5 text-base font-bold text-[var(--text-primary)]">
            {current.wind_kph} km/h
          </div>
          <div className="font-mono-num text-xs text-[var(--text-muted)]">
            porywy {current.gust_kph || current.wind_kph} km/h
          </div>
        </div>

        <div className="meteo-subcard p-3.5">
          <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <Gauge className="h-3.5 w-3.5" />
            Ciśnienie
          </div>
          <div className="font-mono-num mt-1.5 text-base font-bold text-[var(--text-primary)]">
            {current.pressure_mb} hPa
          </div>
          <div className="font-mono-num text-xs text-[var(--text-muted)]">wilgotność {current.humidity}%</div>
        </div>
      </div>

      <div className="meteo-subcard mt-3 px-4 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
        <strong className="text-[var(--text-primary)]">Skrót pogody na dziś: </strong>
        {summaryText}
      </div>
    </section>
  );

  const hourlyCard = (
    <section id="prognoza" className="meteo-card p-5 sm:p-6">
      <h3 className="mb-4 text-base font-bold text-[var(--text-primary)]">Prognoza na najbliższe godziny</h3>
      <div className="thin-scroll flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory">
        {next12Hours.map((h) => {
          const timeLabel = new Date(h.time).toLocaleTimeString('pl-PL', {
            hour: '2-digit',
            minute: '2-digit',
          });
          const hIsDay = h.is_day !== 0;
          const hCond = translateWeatherCondition(h.condition.code, hIsDay, h.condition.text);
          return (
            <div
              key={h.time}
              className="meteo-subcard flex w-[130px] shrink-0 snap-start flex-col items-center justify-between gap-2 p-3 text-center"
            >
              <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">{timeLabel}</span>
              <WeatherIcon
                code={h.condition.code}
                isDay={hIsDay}
                cdnUrl={h.condition.icon}
                text={hCond}
                mode={iconMode}
                size={50}
              />
              <span className="line-clamp-2 min-h-[2.2em] text-xs font-medium text-[var(--text-secondary)]">
                {hCond}
              </span>
              <div className="font-mono-num text-sm font-bold text-[var(--accent)]">
                {h.temp_c.toFixed(1)}°C
              </div>
              <div className="font-mono-num text-xs text-[var(--text-muted)]">
                Wiatr {h.wind_kph} km/h
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );

  const todayDateStr = location.localtime?.slice(0, 10) || forecast.forecastday[0]?.date || '';
  const upcomingDays = forecast.forecastday.filter((d) => d.date !== todayDateStr).slice(0, 10);

  const dailyCard = (
    <section className="meteo-card p-5 sm:p-6">
      <h3 className="mb-4 text-center text-base font-bold text-[var(--text-primary)]">
        Prognoza na kolejne {upcomingDays.length} dni
      </h3>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
        {upcomingDays.map((d) => {
          const dateLabel = new Date(`${d.date}T12:00:00`).toLocaleDateString('pl-PL', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          });
          const dCond = translateWeatherCondition(d.day.condition.code, true, d.day.condition.text);
          return (
            <div
              key={d.date}
              className="meteo-subcard flex min-w-0 flex-col items-center justify-between gap-2 p-3 text-center sm:p-3.5"
            >
              <span className="whitespace-nowrap text-xs font-bold capitalize text-[var(--text-primary)] sm:text-sm">
                {dateLabel}
              </span>
              <WeatherIcon
                code={d.day.condition.code}
                isDay={true}
                cdnUrl={d.day.condition.icon}
                text={dCond}
                mode={iconMode}
                size={52}
              />
              <span className="line-clamp-2 min-h-[2.4em] text-xs font-medium leading-snug text-[var(--text-secondary)]">
                {dCond}
              </span>
              <div className="font-mono-num whitespace-nowrap text-sm font-bold text-[var(--text-primary)]">
                {d.day.maxtemp_c.toFixed(0)}°C{' '}
                <span className="font-normal text-[var(--text-muted)]">/ {d.day.mintemp_c.toFixed(0)}°C</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );

  const windRoseCard = (
    <div className="meteo-card panel-enter flex flex-col justify-between p-4">
      <div>
        <div className="mb-2.5 flex items-center justify-between">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
            <Compass className="h-4 w-4 text-[var(--accent)]" />
            Róża Wiatrów i Porywy
          </h4>
          <span className="font-mono-num text-xs font-bold text-[var(--accent)]">
            {windInfo.cardinal} · {windInfo.degree}°
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="relative flex h-20 w-20 shrink-0 items-center justify-center">
            <svg viewBox="0 0 80 80" className="h-20 w-20" aria-label={`Kierunek wiatru ${windInfo.directionNamePl}`}>
              <circle
                cx="40"
                cy="40"
                r="34"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.16"
                strokeWidth="1.5"
              />
              <circle
                cx="40"
                cy="40"
                r="24"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.1"
                strokeDasharray="2 3"
                strokeWidth="1"
              />
              <text x="40" y="13" textAnchor="middle" fontSize="8" fontWeight="700" fill="currentColor" opacity="0.65">
                N
              </text>
              <text x="69" y="43" textAnchor="middle" fontSize="8" fontWeight="700" fill="currentColor" opacity="0.65">
                E
              </text>
              <text x="40" y="73" textAnchor="middle" fontSize="8" fontWeight="700" fill="currentColor" opacity="0.65">
                S
              </text>
              <text x="11" y="43" textAnchor="middle" fontSize="8" fontWeight="700" fill="currentColor" opacity="0.65">
                W
              </text>
              <g transform={`rotate(${windInfo.degree} 40 40)`}>
                <polygon points="40,16 45,42 40,38 35,42" fill="var(--accent)" />
                <polygon points="40,62 43,43 40,46 37,43" fill="currentColor" opacity="0.3" />
                <circle cx="40" cy="40" r="3" fill="var(--surface-solid)" stroke="var(--accent)" strokeWidth="1.5" />
              </g>
            </svg>
          </div>

          <div className="min-w-0 flex-1 text-xs">
            <div className="font-semibold text-[var(--text-primary)]">{windInfo.directionNamePl}</div>
            <div className="font-mono-num mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[var(--text-secondary)]">
              <span>Stały: {current.wind_kph} km/h</span>
              <span>Porywy: {current.gust_kph || current.wind_kph} km/h</span>
            </div>
            <div className="mt-1 text-xs font-medium text-[var(--accent)]">{windInfo.statusLabel}</div>
          </div>
        </div>
      </div>

      <p className="mt-2.5 border-t border-[var(--border-subtle)] pt-2 text-xs leading-relaxed text-[var(--text-muted)]">
        {windInfo.advice}
      </p>
    </div>
  );

  const pressureMinScale = 980;
  const pressureMaxScale = 1045;
  const pressurePct = Math.max(
    4,
    Math.min(96, ((current.pressure_mb - pressureMinScale) / (pressureMaxScale - pressureMinScale)) * 100)
  );

  const pressureCard = (
    <div className="meteo-card panel-enter flex flex-col justify-between p-4">
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
            <Gauge className="h-4 w-4 text-[var(--accent)]" />
            Ciśnienie atmosferyczne
          </h4>
          <span className="font-mono-num text-xs font-bold text-[var(--accent)]">{current.pressure_mb} hPa</span>
        </div>
        <div className={`text-xs font-semibold ${biometInfo.toneClass}`}>{biometInfo.status}</div>
      </div>

      <div className="mt-3">
        <div className="relative h-2 w-full rounded-full bg-[var(--surface-muted)]">
          <div
            className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--surface-solid)] bg-[var(--accent)] shadow-xs"
            style={{ left: `${pressurePct}%` }}
          />
        </div>
        <div className="font-mono-num mt-1.5 flex justify-between text-xs text-[var(--text-muted)]">
          <span>980 hPa</span>
          <span>1013 hPa</span>
          <span>1045 hPa</span>
        </div>
      </div>
    </div>
  );

  const dayLengthCard = (
    <div className="meteo-card panel-enter flex flex-col justify-between p-4">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
          <Sun className="h-4 w-4 text-amber-500" />
          Długość dnia
        </h4>
        <span className="font-mono-num text-xs font-medium text-[var(--accent)]">{dayInfo}</span>
      </div>

      <div className="relative my-3 h-2.5 w-full rounded-full bg-gradient-to-r from-slate-800 via-amber-400 to-slate-800">
        <div
          className="h-full rounded-full bg-amber-400/70 transition-all duration-500"
          style={{ width: `${Math.max(0, Math.min(100, sunProgress))}%` }}
        />
        <div
          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-amber-400 shadow-sm transition-all duration-500"
          style={{ left: `${Math.max(0, Math.min(100, sunProgress))}%` }}
        />
      </div>

      <div className="font-mono-num flex justify-between text-xs text-[var(--text-secondary)]">
        <span>
          Wschód: <strong className="text-[var(--text-primary)]">{sunrise}</strong>
        </span>
        <span>
          Zachód: <strong className="text-[var(--text-primary)]">{sunset}</strong>
        </span>
      </div>
    </div>
  );

  const airQualityCard = (
    <div className="meteo-card panel-enter flex flex-col justify-between p-4">
      <div>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
            <Wind className="h-4 w-4 text-[var(--accent)]" />
            Jakość powietrza (model)
          </h4>
          <span className={`text-xs font-bold ${airAssess.toneClass}`}>{airAssess.label}</span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="meteo-subcard p-2">
            <div className="text-xs text-[var(--text-muted)]">US EPA AQI</div>
            <div className="font-mono-num mt-0.5 text-sm font-bold text-[var(--accent)]">{aqi} / 6</div>
            <div className={`mt-0.5 truncate text-xs font-semibold ${airAssess.toneClass}`}>Pyły i O₃</div>
          </div>
          <div className="meteo-subcard p-2">
            <div className="text-xs text-[var(--text-muted)]">PM 2.5</div>
            <div className="font-mono-num mt-0.5 text-sm font-bold text-[var(--text-primary)]">
              {pm25 !== undefined ? pm25.toFixed(1) : '—'}
            </div>
            <div className="mt-0.5 truncate text-xs text-[var(--text-muted)]">{airAssess.pm25Note}</div>
          </div>
          <div className="meteo-subcard p-2">
            <div className="text-xs text-[var(--text-muted)]">PM 10</div>
            <div className="font-mono-num mt-0.5 text-sm font-bold text-[var(--text-primary)]">
              {pm10 !== undefined ? pm10.toFixed(1) : '—'}
            </div>
            <div className="mt-0.5 truncate text-xs text-[var(--text-muted)]">{airAssess.pm10Note}</div>
          </div>
        </div>
      </div>

      <p className="mt-2.5 border-t border-[var(--border-subtle)] pt-2 text-xs leading-relaxed text-[var(--text-muted)]">
        {airAssess.guidance} (Dane modelowe chwilowe, nie oficjalny alarm RSO/GIOŚ.)
      </p>
    </div>
  );

  const moonPhaseCard = (
    <div className="meteo-card panel-enter flex flex-col justify-between p-4">
      <div>
        <h4 className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
          <Moon className="h-4 w-4 text-[var(--accent)]" />
          Faza Księżyca
        </h4>
        <div className="flex items-center gap-3">
          <span className="text-3xl leading-none" aria-hidden="true">
            {moon.icon}
          </span>
          <div className="text-sm font-semibold text-[var(--text-primary)]">{moon.name}</div>
        </div>
      </div>
      <div className="mt-3 border-t border-[var(--border-subtle)] pt-2.5">
        <div className="font-mono-num flex justify-between text-xs text-[var(--text-secondary)]">
          <span>Oświetlenie: {astro?.moon_illumination != null ? `${astro.moon_illumination}%` : '—'}</span>
          <span>Dzień cyklu: {astro?.moon_cycle_day != null ? `${astro.moon_cycle_day}/30` : '—'}</span>
        </div>
        {(astro?.moonrise || astro?.moonset) && (
          <div className="font-mono-num mt-1.5 flex justify-between text-xs text-[var(--text-muted)]">
            <span>Wschód: {parseSunTime(astro?.moonrise)}</span>
            <span>Zachód: {parseSunTime(astro?.moonset)}</span>
          </div>
        )}
      </div>
    </div>
  );

  const uvCard = (
    <div className="meteo-card panel-enter flex flex-col justify-between p-4">
      <div>
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-[var(--text-primary)]">Indeks UV i Ochrona</h4>
          <span className="font-mono-num text-sm font-bold text-[var(--accent)]">{uv} / 11+</span>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
          {uv >= 6
            ? 'Wysokie UV — użyj kremu z filtrem SPF oraz nakrycia głowy.'
            : uv >= 3
            ? 'Umiarkowane promieniowanie UV — warto założyć czapkę z daszkiem.'
            : 'Niskie promieniowanie UV — komfortowe warunki nasłonecznienia.'}
        </p>
      </div>
    </div>
  );

  const visibilityCard = (
    <div className="meteo-card panel-enter flex flex-col justify-between p-4">
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
            <Eye className="h-4 w-4 text-[var(--accent)]" />
            Widoczność i Zachmurzenie
          </h4>
          <span className={`text-xs font-semibold ${visInfo.toneClass}`}>{visInfo.headlampLabel}</span>
        </div>
        <div className="font-mono-num flex justify-between border-b border-[var(--border-subtle)] pb-1.5 text-xs text-[var(--text-secondary)]">
          <span>
            Widoczność: <strong className="text-[var(--text-primary)]">{visInfo.visLabel}</strong>
          </span>
          <span>
            Chmury: <strong className="text-[var(--text-primary)]">{visInfo.cloudLabel}</strong>
          </span>
        </div>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">{visInfo.desc}</p>
    </div>
  );

  const precipChartCard = (
    <div className="meteo-card panel-enter p-4">
      <h4 className="mb-2 text-sm font-semibold text-[var(--text-primary)]">Prognoza opadów (24h)</h4>
      <Precipitation24hChart hours={next24} />
    </div>
  );

  const tempChartCard = (
    <div className="meteo-card panel-enter p-4">
      <h4 className="mb-2 text-sm font-semibold text-[var(--text-primary)]">Prognoza temperatury (24h)</h4>
      <Temperature24hChart hours={next24} />
    </div>
  );

  const telemetryCards: Record<WeatherTelemetryWidgetId, React.ReactNode> = {
    wind_rose: windRoseCard,
    pressure: pressureCard,
    day_length: dayLengthCard,
    air_quality: airQualityCard,
    moon: moonPhaseCard,
    uv: uvCard,
    visibility: visibilityCard,
    precip_chart: precipChartCard,
    temp_chart: tempChartCard,
  };

  const renderTelemetryGrid = (isCompactRightColumn: boolean) => (
    <div
      className={
        mobileMode
          ? 'grid grid-cols-1 gap-3.5 sm:grid-cols-2'
          : isCompactRightColumn
          ? 'grid grid-cols-1 gap-4 sm:grid-cols-2'
          : 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3'
      }
    >
      {telemetryOrder.map((tid, idx) => {
        const wideClass =
          isCompactRightColumn && (tid === 'visibility' || tid === 'precip_chart' || tid === 'temp_chart')
            ? 'sm:col-span-2'
            : '';
        return (
          <ReorderableBlock
            key={tid}
            id={tid}
            group="weather-telemetry"
            label={WEATHER_TELEMETRY_LABELS[tid]}
            index={idx}
            total={telemetryOrder.length}
            editMode={editLayoutMode}
            onMove={(dir) => onChangeTelemetryOrder?.(moveArrayItem(telemetryOrder, idx, dir))}
            onDropReorder={(dragId, targetId) =>
              onChangeTelemetryOrder?.(
                reorderArrayById(
                  telemetryOrder,
                  dragId as WeatherTelemetryWidgetId,
                  targetId as WeatherTelemetryWidgetId
                )
              )
            }
            className={wideClass}
          >
            {telemetryCards[tid]}
          </ReorderableBlock>
        );
      })}
    </div>
  );

  const mainCards: Record<WeatherMainWidgetId, React.ReactNode> = {
    hero: heroCard,
    hourly: hourlyCard,
    daily: dailyCard,
    telemetry_grid: renderTelemetryGrid(false),
  };

  return (
    <div id="pogoda" className="flex flex-col gap-3.5 sm:gap-4">
      {/* Thematic Section Banner */}
      {!mobileMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-[var(--text-primary)]">
            <CloudSun className="h-4 w-4 text-[var(--accent)]" />
            Sekcja: Pogoda i Telemetria
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            Bieżące warunki, prognoza 12h / {upcomingDays.length} dni i wykresy atmosferyczne
          </span>
        </div>
      )}

      {splitTopMode && !mobileMode ? (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          {/* Left balanced column */}
          <div className="flex min-w-0 flex-col gap-4">
            {mainOrder
              .filter((id): id is Exclude<WeatherMainWidgetId, 'telemetry_grid'> => id !== 'telemetry_grid')
              .map((mid, idx, arr) => (
                <ReorderableBlock
                  key={mid}
                  id={mid}
                  group="weather-main"
                  label={WEATHER_MAIN_LABELS[mid]}
                  index={idx}
                  total={arr.length}
                  editMode={editLayoutMode}
                  onMove={(dir) => {
                    const realIdx = mainOrder.indexOf(mid);
                    onChangeMainOrder?.(moveArrayItem(mainOrder, realIdx, dir));
                  }}
                  onDropReorder={(dragId, targetId) =>
                    onChangeMainOrder?.(
                      reorderArrayById(mainOrder, dragId as WeatherMainWidgetId, targetId as WeatherMainWidgetId)
                    )
                  }
                >
                  {mainCards[mid]}
                </ReorderableBlock>
              ))}
          </div>

          {/* Right balanced telemetry column (zero vertical void) */}
          {renderTelemetryGrid(true)}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {mainOrder.map((mid, idx) => (
            <ReorderableBlock
              key={mid}
              id={mid}
              group="weather-main"
              label={WEATHER_MAIN_LABELS[mid]}
              index={idx}
              total={mainOrder.length}
              editMode={editLayoutMode}
              onMove={(dir) => onChangeMainOrder?.(moveArrayItem(mainOrder, idx, dir))}
              onDropReorder={(dragId, targetId) =>
                onChangeMainOrder?.(
                  reorderArrayById(mainOrder, dragId as WeatherMainWidgetId, targetId as WeatherMainWidgetId)
                )
              }
            >
              {mainCards[mid]}
            </ReorderableBlock>
          ))}
        </div>
      )}
    </div>
  );
}
