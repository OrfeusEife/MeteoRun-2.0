import { Droplets, Gauge, Thermometer, Timer, Wind } from 'lucide-react';
import type { IconSetMode, RunnerProfile, WeatherApiResponse } from '../types/meteo';
import {
  calculatePaceAdjustment,
  generateDetailedRunnerTip,
  generateWeatherSummaryText,
  getDewPointAnalysis,
  secondsToTimeString,
  timeStringToSeconds,
  translateWeatherCondition,
} from '../utils/runnerMath';
import { WeatherIcon } from './WeatherIcon';

interface WeatherMainProps {
  weather: WeatherApiResponse;
  profile: RunnerProfile;
  iconMode: IconSetMode;
}

export function WeatherMain({ weather, profile, iconMode }: WeatherMainProps) {
  const { current, forecast, location } = weather;
  const now = new Date();
  const isDay = current.is_day !== 0;
  const condText = translateWeatherCondition(current.condition.code, isDay, current.condition.text);

  const dp = current.dewpoint_c ?? Math.round(current.temp_c - (100 - current.humidity) / 5);
  const dewAnalysis = getDewPointAnalysis(dp);

  const dayContext = {
    chance: forecast.forecastday[0]?.day?.daily_chance_of_rain || 0,
    totalMm: forecast.forecastday[0]?.day?.totalprecip_mm || 0,
  };

  const paceAdj = calculatePaceAdjustment(
    current.temp_c,
    current.wind_kph,
    dp,
    current.precip_mm,
    current.condition.code,
    current.condition.text,
    dayContext.chance,
    dayContext.totalMm
  );

  const baseEasySec = timeStringToSeconds(profile.easyPace || '05:30');
  const tip = generateDetailedRunnerTip(
    condText,
    current.temp_c,
    current.wind_kph,
    current.precip_mm,
    dp,
    current.condition.code
  );
  const summaryText = generateWeatherSummaryText(forecast.forecastday[0]);

  const aqi = current.air_quality?.['us-epa-index'] || 1;
  const pm25 = current.air_quality?.pm2_5;
  const pm10 = current.air_quality?.pm10;

  const allHours = [
    ...(forecast.forecastday[0]?.hour || []),
    ...(forecast.forecastday[1]?.hour || []),
  ];
  const next12Hours = allHours.filter((h) => new Date(h.time) >= now).slice(0, 12);

  const dewToneColor =
    dewAnalysis.tone === 'good'
      ? 'text-emerald-600 dark:text-emerald-400'
      : dewAnalysis.tone === 'ok'
      ? 'text-sky-600 dark:text-sky-400'
      : dewAnalysis.tone === 'warn'
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-red-600 dark:text-red-400';

  return (
    <div className="flex flex-col gap-5">
      {/* Physics: Dew point + Pace Adjustment */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] backdrop-blur-md">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <Droplets className="h-4 w-4 text-[var(--accent)]" />
            Punkt Rosy i Termoregulacja
          </div>
          <div className="flex items-baseline justify-between border-b border-[var(--border-subtle)] pb-2 text-sm">
            <span className="text-[var(--text-secondary)]">Punkt rosy</span>
            <span className="font-mono-num font-bold text-[var(--text-primary)]">{dp.toFixed(1)}°C</span>
          </div>
          <div className="mt-2 flex items-baseline justify-between text-sm">
            <span className="text-[var(--text-secondary)]">Odparowywanie potu</span>
            <span className={`font-semibold ${dewToneColor}`}>{dewAnalysis.status}</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">{dewAnalysis.desc}</p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] backdrop-blur-md">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <Timer className="h-4 w-4 text-[var(--accent)]" />
            Korekta Tempa EASY
          </div>
          <div className="flex items-baseline justify-between border-b border-[var(--border-subtle)] pb-2 text-sm">
            <span className="text-[var(--text-secondary)]">Wpływ pogody</span>
            <span className="font-mono-num font-bold text-[var(--accent)]">
              {paceAdj <= 0 ? '0 s / km (Ideał)' : `+${paceAdj} s / km`}
            </span>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {paceAdj <= 0 ? (
              <>
                Warunki idealne. Trzymaj swoje tempo Easy:{' '}
                <strong className="font-mono-num text-[var(--text-primary)]">
                  {secondsToTimeString(baseEasySec)}/km
                </strong>
                .
              </>
            ) : (
              <>
                Skoryguj tempo Easy (
                <span className="font-mono-num">{secondsToTimeString(baseEasySec)}/km</span>) do:{' '}
                <strong className="font-mono-num text-[var(--text-primary)]">
                  {secondsToTimeString(baseEasySec + paceAdj)}/km
                </strong>
                .
              </>
            )}
          </p>
        </div>
      </div>

      {/* Runner Tip & Summary */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] backdrop-blur-md">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Wskazówka na dziś i regeneracja</h3>
          <p className="mt-1.5 text-sm font-medium text-[var(--accent)]">{tip.headline}</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{tip.body}</p>
          <p className="mt-2.5 border-t border-[var(--border-subtle)] pt-2 text-xs text-[var(--text-muted)]">
            <strong className="text-[var(--text-secondary)]">Regeneracja:</strong> {tip.recovery}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] backdrop-blur-md">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Skrót pogody na dziś</h3>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{summaryText}</p>
        </div>
      </div>

      {/* Current Weather Card */}
      <section
        id="pogoda"
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] backdrop-blur-md sm:p-6"
      >
        <div className="flex flex-wrap items-center gap-5 border-b border-[var(--border-subtle)] pb-5">
          <WeatherIcon
            code={current.condition.code}
            isDay={isDay}
            cdnUrl={current.condition.icon}
            text={condText}
            mode={iconMode}
            size={88}
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-[var(--text-muted)]">
              {location.country} · {location.tz_id}
            </div>
            <h2 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {location.name}
              {location.region ? `, ${location.region}` : ''}
            </h2>
            <div className="mt-1 text-base font-semibold text-[var(--accent)]">{condText}</div>
          </div>
          <div className="text-right">
            <div className="font-mono-num text-4xl font-bold tracking-tight text-[var(--text-primary)]">
              {current.temp_c.toFixed(1)}°C
            </div>
            <div className="font-mono-num text-xs text-[var(--text-muted)]">
              odczuwalna {current.feelslike_c.toFixed(1)}°C
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-3.5">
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

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <Droplets className="h-3.5 w-3.5" />
              Punkt Rosy
            </div>
            <div className="font-mono-num mt-1.5 text-base font-bold text-[var(--text-primary)]">
              {dp.toFixed(1)}°C
            </div>
            <div className={`text-xs font-semibold ${dewToneColor}`}>{dewAnalysis.status}</div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-3.5">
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

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-3.5">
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
      </section>

      {/* Air Quality */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] backdrop-blur-md sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[var(--text-primary)]">Jakość powietrza</h3>
          <span
            className={`text-xs font-semibold ${
              aqi <= 2 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {aqi <= 2 ? 'Czyste powietrze — idealne na trening tlenowy' : 'Wyczuwalny smog — odpuść ostre akcenty'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-3.5">
            <div className="text-xs text-[var(--text-muted)]">Indeks US AQI</div>
            <div className="font-mono-num mt-1 text-xl font-bold text-[var(--accent)]">{aqi} / 6</div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-3.5">
            <div className="text-xs text-[var(--text-muted)]">Pył PM 2.5</div>
            <div className="font-mono-num mt-1 text-xl font-bold text-[var(--text-primary)]">
              {pm25 !== undefined ? `${pm25.toFixed(1)} µg/m³` : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-3.5">
            <div className="text-xs text-[var(--text-muted)]">Pył PM 10</div>
            <div className="font-mono-num mt-1 text-xl font-bold text-[var(--text-primary)]">
              {pm10 !== undefined ? `${pm10.toFixed(1)} µg/m³` : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* Hourly Forecast */}
      <section
        id="prognoza"
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] backdrop-blur-md sm:p-6"
      >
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
                className="flex w-[132px] shrink-0 snap-start flex-col items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-3 text-center"
              >
                <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">{timeLabel}</span>
                <WeatherIcon
                  code={h.condition.code}
                  isDay={hIsDay}
                  cdnUrl={h.condition.icon}
                  text={hCond}
                  mode={iconMode}
                  size={52}
                />
                <span className="line-clamp-2 min-h-[2.2em] text-xs font-medium text-[var(--text-secondary)]">
                  {hCond}
                </span>
                <div className="font-mono-num text-sm font-bold text-[var(--accent)]">
                  {h.temp_c.toFixed(1)}°C
                </div>
                <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                  Wiatr {h.wind_kph} km/h
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Daily Forecast */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] backdrop-blur-md sm:p-6">
        <h3 className="mb-4 text-base font-bold text-[var(--text-primary)]">Prognoza na kolejne dni</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {forecast.forecastday.map((d) => {
            const dateLabel = new Date(d.date).toLocaleDateString('pl-PL', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
            });
            const dCond = translateWeatherCondition(d.day.condition.code, true, d.day.condition.text);
            return (
              <div
                key={d.date}
                className="flex flex-col items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-4 text-center"
              >
                <span className="text-sm font-bold capitalize text-[var(--text-primary)]">{dateLabel}</span>
                <WeatherIcon
                  code={d.day.condition.code}
                  isDay={true}
                  cdnUrl={d.day.condition.icon}
                  text={dCond}
                  mode={iconMode}
                  size={60}
                />
                <span className="line-clamp-2 min-h-[2.4em] text-xs font-medium text-[var(--text-secondary)]">
                  {dCond}
                </span>
                <div className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
                  {d.day.maxtemp_c.toFixed(0)}°C{' '}
                  <span className="font-normal text-[var(--text-muted)]">/ {d.day.mintemp_c.toFixed(0)}°C</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
