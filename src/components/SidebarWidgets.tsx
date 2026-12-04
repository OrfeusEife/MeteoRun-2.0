import { useEffect, useState } from 'react';
import { AlertTriangle, CloudLightning, Moon, Snowflake, Sun } from 'lucide-react';
import { ALERT_SEVERITY_PL } from '../constants/weather';
import type { IconSetMode, WeatherAlert, WeatherApiResponse } from '../types/meteo';
import {
  alertMatchesLocation,
  parseSunTime,
  translateBatch,
  translateMoon,
  translateWeatherCondition,
} from '../utils/runnerMath';
import { Precipitation24hChart, Temperature24hChart } from './Charts';
import { WeatherIcon } from './WeatherIcon';

interface SidebarWidgetsProps {
  weather: WeatherApiResponse;
  iconMode: IconSetMode;
}

interface TranslatedAlertFields {
  title: string;
  desc: string;
  instr: string;
}

export function SidebarWidgets({ weather, iconMode }: SidebarWidgetsProps) {
  const { current, forecast, location, alerts } = weather;
  const now = new Date();
  const isDay = current.is_day !== 0;
  const condText = translateWeatherCondition(current.condition.code, isDay, current.condition.text);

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

  const allHours = [
    ...(forecast.forecastday[0]?.hour || []),
    ...(forecast.forecastday[1]?.hour || []),
  ];
  const next24 = allHours.filter((h) => new Date(h.time) >= now).slice(0, 24);

  const hasStorm = next24.some((h) => [1087, 1273, 1276, 1279, 1282].includes(h.condition?.code));
  const hasFrost = next24.some((h) => h.temp_c <= 1);

  // Region-filtered weather alerts + translation
  const rawAlertList = alerts?.alert || [];
  const relevantAlerts: WeatherAlert[] = rawAlertList.filter((a) => {
    const m = alertMatchesLocation(a, location);
    return m === true || m === null;
  });

  const [translations, setTranslations] = useState<Record<number, TranslatedAlertFields>>({});

  useEffect(() => {
    let active = true;
    setTranslations({});

    if (relevantAlerts.length === 0) return;

    const allTexts: string[] = [];
    const indexMap: { i: number; key: keyof TranslatedAlertFields }[] = [];

    relevantAlerts.forEach((a, i) => {
      const fields: { key: keyof TranslatedAlertFields; raw: string }[] = [
        { key: 'title', raw: a.event || a.headline || '' },
        { key: 'desc', raw: a.desc || a.note || '' },
        { key: 'instr', raw: a.instruction || '' },
      ];
      fields.forEach((f) => {
        if (f.raw && String(f.raw).trim().length >= 2) {
          allTexts.push(f.raw);
          indexMap.push({ i, key: f.key });
        }
      });
    });

    if (allTexts.length === 0) return;

    translateBatch(allTexts, 'en', 'pl').then((res) => {
      if (!active) return;
      const mapped: Record<number, TranslatedAlertFields> = {};
      relevantAlerts.forEach((_, idx) => {
        mapped[idx] = { title: '', desc: '', instr: '' };
      });
      indexMap.forEach((m, idx) => {
        mapped[m.i][m.key] = res[idx];
      });
      setTranslations(mapped);
    });

    return () => {
      active = false;
    };
  }, [weather]);

  const sevTone = (sev: string) => {
    if (sev === 'severe' || sev === 'extreme') {
      return 'border-red-500/40 bg-red-500/8 text-red-700 dark:text-red-300';
    }
    if (sev === 'minor' || sev === 'moderate') {
      return 'border-amber-500/40 bg-amber-500/8 text-amber-700 dark:text-amber-300';
    }
    return 'border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-primary)]';
  };

  return (
    <aside className="flex flex-col gap-4" id="ostrzezenia">
      {/* Teraz */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] backdrop-blur-md">
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Teraz</h3>
          <span className="max-w-[180px] truncate text-xs font-medium text-[var(--accent)]">
            {location.name}
            {location.region ? `, ${location.region}` : ''}
          </span>
        </div>

        <div className="my-2 flex justify-center">
          <WeatherIcon
            code={current.condition.code}
            isDay={isDay}
            cdnUrl={current.condition.icon}
            text={condText}
            mode={iconMode}
            size={68}
          />
        </div>

        <div className="divide-y divide-[var(--border-subtle)] text-xs">
          <div className="flex justify-between py-1.5">
            <span className="text-[var(--text-muted)]">Warunki</span>
            <span className="font-semibold text-[var(--text-primary)]">{condText}</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-[var(--text-muted)]">Temperatura</span>
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">
              {current.temp_c.toFixed(1)}°C
            </span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-[var(--text-muted)]">Wiatr</span>
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">{current.wind_kph} km/h</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-[var(--text-muted)]">Wilgotność</span>
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">{current.humidity}%</span>
          </div>
        </div>
      </div>

      {/* Długość dnia */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] backdrop-blur-md">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
            <Sun className="h-4 w-4 text-amber-500" />
            Długość dnia
          </h3>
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

      {/* Faza Księżyca */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] backdrop-blur-md">
        <h3 className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
          <Moon className="h-4 w-4 text-[var(--accent)]" />
          Faza Księżyca
        </h3>
        <div className="flex items-center gap-3">
          <span className="text-3xl leading-none" aria-hidden="true">
            {moon.icon}
          </span>
          <div className="text-sm font-semibold text-[var(--text-primary)]">{moon.name}</div>
        </div>
        <div className="font-mono-num mt-3 flex justify-between border-t border-[var(--border-subtle)] pt-2.5 text-xs text-[var(--text-secondary)]">
          <span>Wschód: {parseSunTime(astro?.moonrise)}</span>
          <span>Zachód: {parseSunTime(astro?.moonset)}</span>
        </div>
      </div>

      {/* Indeks UV */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] backdrop-blur-md">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Indeks UV i Ochrona</h3>
          <span className="font-mono-num text-sm font-bold text-[var(--accent)]">{uv} / 11+</span>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          {uv >= 6
            ? 'Wysokie UV — użyj kremu z filtrem SPF oraz nakrycia głowy.'
            : 'Umiarkowane lub niskie promieniowanie UV.'}
        </p>
      </div>

      {/* Prognoza opadów 24h */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] backdrop-blur-md">
        <h3 className="mb-2 text-sm font-semibold text-[var(--text-primary)]">Prognoza opadów (24h)</h3>
        <Precipitation24hChart hours={next24} />
      </div>

      {/* Prognoza temperatury 24h */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] backdrop-blur-md">
        <h3 className="mb-2 text-sm font-semibold text-[var(--text-primary)]">Prognoza temperatury (24h)</h3>
        <Temperature24hChart hours={next24} />
      </div>

      {/* Ostrzeżenia Meteo */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] backdrop-blur-md">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            Ostrzeżenia Meteo
          </h3>
          {relevantAlerts.length > 0 && (
            <span className="font-mono-num text-xs font-bold text-[var(--accent)]">
              {relevantAlerts.length} aktywne
            </span>
          )}
        </div>

        {relevantAlerts.length === 0 ? (
          <div className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Brak aktywnych ostrzeżeń dla tego regionu.
            {rawAlertList.length > 0 && (
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                (API zwróciło ostrzeżenia dla innych regionów — zostały ukryte)
              </div>
            )}
          </div>
        ) : (
          <div className="thin-scroll flex max-h-80 flex-col gap-2.5 overflow-y-auto pr-1">
            {relevantAlerts.map((a, idx) => {
              const tr = translations[idx];
              const sev = (a.severity || '').toLowerCase();
              const sevPl = ALERT_SEVERITY_PL[sev] || a.severity || '';
              const title = tr?.title || a.event || a.headline || 'Ostrzeżenie';
              const desc = tr?.desc || a.desc || a.note || '';
              const instr = tr?.instr || a.instruction || '';
              const origTitle = a.event || a.headline || '';
              const origDesc = a.desc || a.note || '';

              const eff = a.effective
                ? new Date(a.effective).toLocaleString('pl-PL', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '—';
              const exp = a.expires
                ? new Date(a.expires).toLocaleString('pl-PL', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '—';

              return (
                <div key={idx} className={`rounded-xl border p-3 text-xs ${sevTone(sev)}`}>
                  <div className="font-bold text-[var(--text-primary)]">{title}</div>
                  <div className="mt-0.5 font-medium opacity-90">
                    {sevPl}
                    {a.areas ? ` · ${a.areas}` : ''}
                  </div>
                  {desc && <p className="mt-1.5 whitespace-pre-line text-[var(--text-secondary)]">{desc}</p>}
                  {instr && <p className="mt-1 italic text-[var(--text-muted)]">{instr}</p>}
                  <div className="font-mono-num mt-2 flex flex-col gap-0.5 text-[11px] text-[var(--text-muted)]">
                    <span>Od: {eff}</span>
                    <span>Do: {exp}</span>
                  </div>
                  {(origDesc || origTitle) && (
                    <details className="mt-2 text-[11px] text-[var(--text-muted)]">
                      <summary className="cursor-pointer hover:text-[var(--text-primary)]">Pokaż oryginał (EN)</summary>
                      <div className="mt-1 whitespace-pre-line italic">
                        {origTitle}
                        {origDesc ? `\n${origDesc}` : ''}
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Burze & Przymrozki */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] backdrop-blur-md">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
            <CloudLightning className="h-4 w-4 text-amber-500" />
            Ostrzeżenie burzowe
          </h3>
          <p
            className={`mt-1.5 text-xs ${
              hasStorm ? 'font-bold text-red-600 dark:text-red-400' : 'text-[var(--text-secondary)]'
            }`}
          >
            {hasStorm ? 'Możliwe burze w ciągu najbliższych 24h.' : 'Brak burz w prognozie.'}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] backdrop-blur-md">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
            <Snowflake className="h-4 w-4 text-sky-500" />
            Ostrzeżenie o przymrozkach
          </h3>
          <p
            className={`mt-1.5 text-xs ${
              hasFrost ? 'font-bold text-sky-600 dark:text-sky-400' : 'text-[var(--text-secondary)]'
            }`}
          >
            {hasFrost ? 'Ryzyko przymrozków (temp. ≤ 1°C) w ciągu 24h.' : 'Brak przymrozków w prognozie.'}
          </p>
        </div>
      </div>
    </aside>
  );
}
