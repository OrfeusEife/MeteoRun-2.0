import { useState } from 'react';
import type { RunalyzeTrendPoint } from '../utils/trainingLoad';

interface TrainingLoadChartProps {
  trend: RunalyzeTrendPoint[];
}

export function TrainingLoadChart({ trend }: TrainingLoadChartProps) {
  const [daysRange, setDaysRange] = useState<60 | 90>(60);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const visible = trend.slice(-daysRange);
  const hasLoad = visible.some((p) => p.ctl > 0.3 || p.atl > 0.3 || p.dayTrimp > 0);
  if (!hasLoad || visible.length < 2) return null;

  const width = 640;
  const height = 164;
  const padL = 34;
  const padR = 14;
  const padT = 14;
  const padB = 24;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = visible.flatMap((p) => [p.ctl, p.atl, p.tsb, 0]);
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const yMin = Math.floor(Math.min(rawMin, -5) / 10) * 10;
  const yMax = Math.ceil(Math.max(rawMax, 20) / 10) * 10;
  const ySpan = Math.max(yMax - yMin, 20);

  const toY = (v: number) => padT + ((yMax - v) / ySpan) * plotH;
  const toX = (idx: number) => padL + (idx / Math.max(visible.length - 1, 1)) * plotW;

  const zeroY = toY(0);

  const ctlPath = visible
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.ctl).toFixed(1)}`)
    .join(' ');
  const atlPath = visible
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.atl).toFixed(1)}`)
    .join(' ');
  const tsbLinePath = visible
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.tsb).toFixed(1)}`)
    .join(' ');
  const tsbAreaPath = `${tsbLinePath} L ${toX(visible.length - 1).toFixed(1)} ${zeroY.toFixed(1)} L ${toX(0).toFixed(1)} ${zeroY.toFixed(1)} Z`;

  const yTicks = Array.from(new Set([yMin, 0, Math.round(yMax / 2), yMax])).sort((a, b) => a - b);
  const xTickIndices = [0, Math.floor(visible.length * 0.33), Math.floor(visible.length * 0.66), visible.length - 1];

  const activePoint = hoverIdx !== null && visible[hoverIdx] ? visible[hoverIdx] : null;
  const activeX = hoverIdx !== null ? toX(hoverIdx) : 0;

  const handleInspect = (clientX: number, rect: DOMRect) => {
    const relX = ((clientX - rect.left) / Math.max(rect.width, 1)) * width;
    const norm = Math.max(0, Math.min(1, (relX - padL) / Math.max(plotW, 1)));
    const idx = Math.round(norm * (visible.length - 1));
    setHoverIdx(idx);
  };

  return (
    <div className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold text-[var(--text-primary)]">Trend formy i obciążenia</span>
          <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-sky-500" aria-hidden="true" />
            CTL
          </span>
          <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-orange-500" aria-hidden="true" />
            ATL
          </span>
          <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            TSB
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activePoint ? (
            <span className="font-mono-num text-xs font-medium text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">{activePoint.shortDate}</strong> · CTL{' '}
              <strong className="text-sky-600 dark:text-sky-400">{Math.round(activePoint.ctl)}</strong> · ATL{' '}
              <strong className="text-orange-600 dark:text-orange-400">{Math.round(activePoint.atl)}</strong> · TSB{' '}
              <strong
                className={
                  activePoint.tsb >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }
              >
                {activePoint.tsb > 0 ? `+${Math.round(activePoint.tsb)}` : Math.round(activePoint.tsb)}
              </strong>
              {activePoint.dayTrimp > 0 ? ` · TRIMP ${activePoint.dayTrimp}` : ''}
            </span>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">Najedź na wykres, aby sprawdzić dzień</span>
          )}

          <div className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setDaysRange(60);
                setHoverIdx(null);
              }}
              className={`font-mono-num rounded px-2 py-0.5 font-semibold whitespace-nowrap ${
                daysRange === 60 ? 'bg-[var(--accent)] text-[var(--accent-contrast)]' : 'text-[var(--text-muted)]'
              }`}
            >
              60 dni
            </button>
            <button
              type="button"
              onClick={() => {
                setDaysRange(90);
                setHoverIdx(null);
              }}
              className={`font-mono-num rounded px-2 py-0.5 font-semibold whitespace-nowrap ${
                daysRange === 90 ? 'bg-[var(--accent)] text-[var(--accent-contrast)]' : 'text-[var(--text-muted)]'
              }`}
            >
              90 dni
            </button>
          </div>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-40 w-full touch-none select-none overflow-visible"
        onMouseMove={(e) => handleInspect(e.clientX, e.currentTarget.getBoundingClientRect())}
        onTouchMove={(e) => {
          if (e.touches[0]) handleInspect(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
        }}
        onMouseLeave={() => setHoverIdx(null)}
        role="img"
        aria-label="Wykres trendu CTL ATL TSB"
      >
        {yTicks.map((tick) => {
          const ty = toY(tick);
          return (
            <g key={tick}>
              <line
                x1={padL}
                y1={ty}
                x2={width - padR}
                y2={ty}
                stroke={tick === 0 ? 'var(--border-strong)' : 'var(--border-subtle)'}
                strokeDasharray={tick === 0 ? '3 3' : undefined}
                strokeWidth="1"
              />
              <text
                x={padL - 5}
                y={ty + 3}
                textAnchor="end"
                fontSize="9"
                fill="var(--text-muted)"
                fontFamily="var(--font-mono)"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* TSB (Stress Balance) subtle area & line */}
        <path d={tsbAreaPath} fill="#10b981" fillOpacity="0.12" />
        <path d={tsbLinePath} fill="none" stroke="#10b981" strokeWidth="1.5" strokeOpacity="0.85" />

        {/* CTL (42d Fitness) & ATL (7d Fatigue) */}
        <path d={ctlPath} fill="none" stroke="#0ea5e9" strokeWidth="2.2" strokeLinejoin="round" />
        <path d={atlPath} fill="none" stroke="#f97316" strokeWidth="1.8" strokeDasharray="4 2.5" strokeLinejoin="round" />

        {xTickIndices.map((idx) => (
          <text
            key={idx}
            x={toX(idx)}
            y={height - 5}
            textAnchor={idx === 0 ? 'start' : idx === visible.length - 1 ? 'end' : 'middle'}
            fontSize="9"
            fill="var(--text-muted)"
            fontFamily="var(--font-mono)"
          >
            {visible[idx]?.shortDate}
          </text>
        ))}

        {activePoint && hoverIdx !== null && (
          <g>
            <line
              x1={activeX}
              y1={padT}
              x2={activeX}
              y2={padT + plotH}
              stroke="var(--text-secondary)"
              strokeDasharray="2 2"
              strokeWidth="1"
            />
            <circle cx={activeX} cy={toY(activePoint.ctl)} r="3.5" fill="#0ea5e9" stroke="var(--surface-solid)" strokeWidth="1.5" />
            <circle cx={activeX} cy={toY(activePoint.atl)} r="3.5" fill="#f97316" stroke="var(--surface-solid)" strokeWidth="1.5" />
            <circle cx={activeX} cy={toY(activePoint.tsb)} r="3" fill="#10b981" stroke="var(--surface-solid)" strokeWidth="1.5" />
          </g>
        )}
      </svg>
    </div>
  );
}
