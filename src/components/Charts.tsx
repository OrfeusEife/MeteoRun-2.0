import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { RunnerRun, WeatherHour } from '../types/meteo';
import { parseRunDate } from '../utils/runnerMath';

interface RunTypeDonutProps {
  runs: RunnerRun[];
  baseYearlyKm: Record<number, number>;
}

export function RunTypeDonutChart({ runs, baseYearlyKm }: RunTypeDonutProps) {
  const now = new Date();
  const cy = now.getFullYear();
  const ys = new Date(cy, 0, 1);
  const ye = new Date(cy, 11, 31, 23, 59, 59);

  const tot = { easy: 0, tempo: 0, race: 0 };
  for (const r of runs) {
    const km = Number(r.km);
    if (!(km > 0)) continue;
    const dO = parseRunDate(r.date);
    if (!dO || dO < ys || dO > ye) continue;
    const t = r.type && tot[r.type] !== undefined ? r.type : 'easy';
    tot[t] += km;
  }

  const baseKm = baseYearlyKm[cy] || 0;
  const totalKm = tot.easy + tot.tempo + tot.race + baseKm;

  const segments = [
    { key: 'easy', label: 'Easy', value: tot.easy, color: '#16a34a' },
    { key: 'tempo', label: 'Tempo', value: tot.tempo, color: '#d97706' },
    { key: 'race', label: 'Start', value: tot.race, color: '#dc2626' },
    ...(baseKm > 0 ? [{ key: 'base', label: 'Bazowe', value: baseKm, color: '#7c3aed' }] : []),
  ];

  const activeSegments = segments.filter((s) => s.value > 0);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const pct = (v: number) => (totalKm <= 0 ? 0 : Math.round((v / totalKm) * 100));

  return (
    <div className="flex flex-col items-center justify-center gap-2.5">
      <div className="relative h-[142px] w-[142px]">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" role="img" aria-label="Rozkład kilometrażu w roku">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth="16"
          />
          {activeSegments.map((seg) => {
            const frac = seg.value / totalKm;
            const dash = frac * circumference;
            const gap = circumference - dash;
            const offset = -cumulativeOffset;
            cumulativeOffset += dash;
            return (
              <circle
                key={seg.key}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth="16"
                strokeDasharray={`${Math.max(dash - 1.5, 0)} ${gap + 1.5}`}
                strokeDashoffset={offset}
                strokeLinecap="butt"
                className="transition-all duration-300"
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[11px] font-medium text-[var(--text-muted)]">Rok {cy}</span>
          <span className="font-mono-num text-base font-bold text-[var(--text-primary)]">
            {totalKm === 0 ? '0 km' : `${totalKm.toFixed(1)} km`}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-medium">
        {segments.map((seg) => (
          <span key={seg.key} className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: seg.color }} aria-hidden="true" />
            <span>{seg.label}</span>
            <span className="font-mono-num text-[var(--text-primary)]">{pct(seg.value)}%</span>
          </span>
        ))}
      </div>
    </div>
  );
}

interface MileageSparklineProps {
  runs: RunnerRun[];
}

export function MileageSparklineChart({ runs }: MileageSparklineProps) {
  const [mode, setMode] = useState<'week' | 'month'>('week');
  const [offset, setOffset] = useState(0);

  const now = new Date();
  const isWeek = mode === 'week';

  let start: Date;
  let end: Date;
  let days: number;

  if (isWeek) {
    const dw = now.getDay() === 0 ? 7 : now.getDay();
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dw + 1 + offset * 7, 0, 0, 0);
    end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59);
    days = 7;
  } else {
    start = new Date(now.getFullYear(), now.getMonth() + offset, 1, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0, 23, 59, 59);
    days = end.getDate();
  }

  const mS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
  const rangeLabel = isWeek
    ? `${start.getDate()} ${mS[start.getMonth()]} – ${end.getDate()} ${mS[end.getMonth()]}`
    : `${mS[start.getMonth()]} ${start.getFullYear()}`;

  const buckets = Array.from({ length: days }, () => ({ easy: 0, tempo: 0, race: 0 }));
  for (const run of runs) {
    const km = Number(run.km);
    if (!(km > 0)) continue;
    const rd = parseRunDate(run.date);
    if (!rd || rd < start || rd > end) continue;
    const idx = isWeek ? Math.floor((rd.getTime() - start.getTime()) / 86400000) : rd.getDate() - 1;
    if (idx >= 0 && idx < days) {
      const t = run.type && buckets[idx][run.type] !== undefined ? run.type : 'easy';
      buckets[idx][t] += km;
    }
  }

  const totals = buckets.map((d) => d.easy + d.tempo + d.race);
  const rangeTotal = totals.reduce((a, b) => a + b, 0);
  const maxKm = Math.max(...totals, 0.1);
  const weekDayNames = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb', 'Nd'];

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-0.5">
          <button
            type="button"
            onClick={() => {
              setMode('week');
              setOffset(0);
            }}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
              isWeek
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Tydzień
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('month');
              setOffset(0);
            }}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
              !isWeek
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Miesiąc
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setOffset((o) => o - 1)}
            aria-label="Poprzedni okres"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono-num min-w-[112px] text-center text-xs font-medium text-[var(--text-secondary)]">
            {rangeLabel}
          </span>
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => setOffset((o) => Math.min(0, o + 1))}
            aria-label="Następny okres"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <span className="font-mono-num text-xs font-bold text-[var(--accent)]">{rangeTotal.toFixed(1)} km</span>
      </div>

      <div className="flex h-14 items-end gap-1 pt-1">
        {buckets.map((types, idx) => {
          const total = totals[idx];
          const heightPct = total > 0 ? Math.max(18, (total / maxKm) * 100) : 8;
          return (
            <div key={idx} className="group flex flex-1 flex-col items-center gap-1" title={`${total.toFixed(1)} km`}>
              <div className="flex h-10 w-full items-end justify-center">
                <div
                  className="flex w-full flex-col-reverse overflow-hidden rounded-sm transition-all"
                  style={{
                    maxWidth: isWeek ? '22px' : '10px',
                    height: `${heightPct}%`,
                  }}
                >
                  {total > 0 ? (
                    <>
                      {types.easy > 0 && (
                        <div style={{ height: `${(types.easy / total) * 100}%`, backgroundColor: '#16a34a' }} />
                      )}
                      {types.tempo > 0 && (
                        <div style={{ height: `${(types.tempo / total) * 100}%`, backgroundColor: '#d97706' }} />
                      )}
                      {types.race > 0 && (
                        <div style={{ height: `${(types.race / total) * 100}%`, backgroundColor: '#dc2626' }} />
                      )}
                    </>
                  ) : (
                    <div className="h-full w-full bg-[var(--border-subtle)]" />
                  )}
                </div>
              </div>
              {isWeek && (
                <span className="text-[10px] font-medium text-[var(--text-muted)]">{weekDayNames[idx]}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Temperature24hChart({ hours }: { hours: WeatherHour[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (!hours || hours.length === 0) {
    return <div className="py-6 text-center text-xs text-[var(--text-muted)]">Brak danych temperatury.</div>;
  }

  const width = 320;
  const height = 112;
  const padX = 12;
  const padTop = 18;
  const padBottom = 22;

  const temps = hours.map((h) => h.temp_c);
  const minT = Math.min(...temps);
  const maxT = Math.max(...temps);
  const span = Math.max(maxT - minT, 2);

  const points = hours.map((h, i) => {
    const x = padX + (i / Math.max(hours.length - 1, 1)) * (width - padX * 2);
    const y = padTop + ((maxT - h.temp_c) / span) * (height - padTop - padBottom);
    return { x, y, hour: h };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(height - padBottom).toFixed(1)} L ${points[0].x.toFixed(1)} ${(height - padBottom).toFixed(1)} Z`;

  const activePoint = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs text-[var(--text-muted)]">
        <span>
          Min / Max:{' '}
          <strong className="font-mono-num text-[var(--text-primary)]">
            {minT.toFixed(0)}° / {maxT.toFixed(0)}°C
          </strong>
        </span>
        {activePoint ? (
          <span className="font-mono-num font-semibold text-[var(--accent)]">
            {new Date(activePoint.hour.time).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })} ·{' '}
            {activePoint.hour.temp_c.toFixed(1)}°C
          </span>
        ) : (
          <span>Najedź na wykres</span>
        )}
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-28 w-full overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
        role="img"
        aria-label="Wykres temperatury 24h"
      >
        <defs>
          <linearGradient id="tempAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#tempAreaGrad)" />
        <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinejoin="round" />

        {points.map((p, i) => (
          <g key={i}>
            <rect
              x={p.x - width / hours.length / 2}
              y={0}
              width={width / hours.length}
              height={height}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(i)}
            />
            {(hoverIdx === i || i === 0 || i === points.length - 1 || i % 6 === 0) && (
              <circle
                cx={p.x}
                cy={p.y}
                r={hoverIdx === i ? 4 : 2.2}
                fill={hoverIdx === i ? 'var(--accent)' : 'var(--surface-solid)'}
                stroke="var(--accent)"
                strokeWidth="1.8"
              />
            )}
            {(i === 0 || i === 6 || i === 12 || i === 18 || i === points.length - 1) && (
              <text
                x={p.x}
                y={height - 4}
                textAnchor="middle"
                fontSize="9"
                fill="var(--text-muted)"
                fontFamily="var(--font-mono)"
              >
                {new Date(p.hour.time).getHours().toString().padStart(2, '0')}h
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function Precipitation24hChart({ hours }: { hours: WeatherHour[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (!hours || hours.length === 0) {
    return <div className="py-6 text-center text-xs text-[var(--text-muted)]">Brak danych opadów.</div>;
  }

  const maxMm = Math.max(...hours.map((h) => h.precip_mm), 0.5);
  const totalMm = hours.reduce((acc, h) => acc + h.precip_mm, 0);
  const activeHour = hoverIdx !== null ? hours[hoverIdx] : null;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-xs text-[var(--text-muted)]">
        <span>
          Suma 24h: <strong className="font-mono-num text-[var(--text-primary)]">{totalMm.toFixed(1)} mm</strong>
        </span>
        {activeHour ? (
          <span className="font-mono-num font-semibold text-[var(--accent)]">
            {new Date(activeHour.time).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })} ·{' '}
            {activeHour.precip_mm.toFixed(1)} mm
          </span>
        ) : (
          <span>{totalMm > 0.2 ? 'Spodziewane opady' : 'Brak istotnych opadów'}</span>
        )}
      </div>

      <div
        className="flex h-20 items-end gap-[2px] border-b border-[var(--border-subtle)] pb-1"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {hours.map((h, i) => {
          const pct = h.precip_mm > 0 ? Math.max(12, (h.precip_mm / maxMm) * 100) : 4;
          return (
            <div
              key={i}
              onMouseEnter={() => setHoverIdx(i)}
              className="flex h-full flex-1 items-end"
              title={`${new Date(h.time).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}: ${h.precip_mm.toFixed(1)} mm`}
            >
              <div
                className="w-full rounded-t-sm transition-opacity"
                style={{
                  height: `${pct}%`,
                  backgroundColor: h.precip_mm > 0 ? 'var(--accent)' : 'var(--border-subtle)',
                  opacity: hoverIdx === null || hoverIdx === i ? 1 : 0.45,
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between font-mono-num text-[10px] text-[var(--text-muted)]">
        <span>{new Date(hours[0].time).getHours().toString().padStart(2, '0')}h</span>
        <span>{new Date(hours[Math.floor(hours.length / 2)].time).getHours().toString().padStart(2, '0')}h</span>
        <span>{new Date(hours[hours.length - 1].time).getHours().toString().padStart(2, '0')}h</span>
      </div>
    </div>
  );
}
