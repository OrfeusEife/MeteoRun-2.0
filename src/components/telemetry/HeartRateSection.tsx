import { useEffect, useMemo, useState } from 'react';
import { Check, Edit2, FileUp, HeartPulse, RotateCcw } from 'lucide-react';
import type { CustomHrZone, RunnerProfile, RunnerRun } from '../../types/meteo';
import { calculateDefaultHrZones, calculateTrainingZones, secondsToTimeString } from '../../utils/runnerMath';
import { HR_ZONE_COLORS, buildTelemetrySeries, getZoneForHr } from './telemetryUtils';

type HrXAxisMode = 'km' | 'sec';

interface HeartRateSectionProps {
  run: RunnerRun;
  profile: RunnerProfile;
  zones: ReturnType<typeof calculateTrainingZones>;
  inspectedKm: number | null;
  onInspectKm: (km: number | null) => void;
  onOpenImport: () => void;
  onSaveProfile: (p: RunnerProfile) => void;
}

export function HeartRateSection({
  run,
  profile,
  zones,
  inspectedKm,
  onInspectKm,
  onOpenImport,
  onSaveProfile,
}: HeartRateSectionProps) {
  const series = useMemo(() => buildTelemetrySeries(run), [run]);

  const hasKmAxis = series.some((p) => p.km !== undefined && p.km > 0);
  const hasEle = series.some((p) => p.ele !== undefined);
  const hasPace = series.some((p) => p.paceSec !== undefined && p.paceSec > 0);

  const [xAxisMode, setXAxisMode] = useState<HrXAxisMode>('km');
  const [showElevation, setShowElevation] = useState(true);
  const [showPace, setShowPace] = useState(true);
  const [localHoverIdx, setLocalHoverIdx] = useState<number | null>(null);
  const [editingZones, setEditingZones] = useState(false);
  const [draftZones, setDraftZones] = useState<CustomHrZone[]>(() =>
    profile.customHrZones?.length === 5
      ? profile.customHrZones
      : calculateDefaultHrZones(profile.hrRest, profile.hrMax)
  );

  useEffect(() => {
    setXAxisMode(hasKmAxis ? 'km' : 'sec');
    setLocalHoverIdx(null);
  }, [run.id, hasKmAxis]);

  if (series.length < 2) {
    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <HeartPulse className="h-3.5 w-3.5 text-rose-500" />
          Wykres tętna (HR) i tempa
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs text-[var(--text-muted)]">
          <span>
            {run.avgHr
              ? `Zapisano jedynie wartość zbiorczą (${run.avgHr} bpm) — brak krzywej tętna w czasie.`
              : 'Brak zarejestrowanych danych tętna dla tego treningu.'}
          </span>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-1.5 font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          >
            <FileUp className="h-3.5 w-3.5 text-[var(--accent)]" />
            Importuj .GPX / .TCX / .FIT
          </button>
        </div>
      </div>
    );
  }

  const hrs = series.map((p) => p.hr);
  const minHr = Math.min(...hrs);
  const maxHr = Math.max(...hrs);
  const avgHr = run.avgHr || Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length);

  const yMin = Math.max(60, Math.floor((minHr - 8) / 10) * 10);
  const yMax = Math.min(225, Math.ceil((maxHr + 6) / 10) * 10);
  const ySpan = Math.max(yMax - yMin, 20);

  const useKm = xAxisMode === 'km' && hasKmAxis;
  const maxXVal = useKm
    ? Math.max(...series.map((p) => p.km || 0), 0.1)
    : Math.max(...series.map((p) => p.sec), 10);

  const width = 640;
  const height = 204;
  const padL = 38;
  const padR = 30;
  const padT = 16;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const eles = series.map((p) => p.ele).filter((e): e is number => e !== undefined);
  const minEle = eles.length > 0 ? Math.min(...eles) : 0;
  const maxEle = eles.length > 0 ? Math.max(...eles) : 100;
  const eleSpan = Math.max(maxEle - minEle, 5);

  const paces = series.map((p) => p.paceSec).filter((p): p is number => p !== undefined && p > 0);
  const fastestPace = paces.length > 0 ? Math.min(...paces) : 240;
  const slowestPace = paces.length > 0 ? Math.max(...paces) : 420;
  const paceSpan = Math.max(slowestPace - fastestPace, 25);

  const coords = series.map((p, idx) => {
    const xRaw = useKm ? p.km || 0 : p.sec;
    const x = padL + (xRaw / maxXVal) * plotW;
    const y = padT + ((yMax - p.hr) / ySpan) * plotH;
    const eleY =
      p.ele !== undefined ? padT + plotH - ((p.ele - minEle) / eleSpan) * (plotH * 0.42) : null;
    // Faster pace (lower paceSec) renders higher on chart inside upper-middle band
    const paceY =
      p.paceSec !== undefined && p.paceSec > 0
        ? padT + ((p.paceSec - fastestPace) / paceSpan) * (plotH * 0.72) + plotH * 0.08
        : null;
    return { x, y, eleY, paceY, point: p, idx };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const eleCoords = coords.filter((c): c is typeof c & { eleY: number } => c.eleY !== null);
  const eleAreaPath =
    hasEle && showElevation && eleCoords.length >= 2
      ? `${eleCoords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.eleY.toFixed(1)}`).join(' ')} L ${eleCoords[eleCoords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${eleCoords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const paceCoords = coords.filter((c): c is typeof c & { paceY: number } => c.paceY !== null);
  const paceLinePath =
    hasPace && showPace && paceCoords.length >= 2
      ? paceCoords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.paceY.toFixed(1)}`).join(' ')
      : '';

  const zoneCounts = [0, 0, 0, 0, 0];
  for (const p of series) {
    const z = getZoneForHr(p.hr, zones);
    const zIdx = Number(z.id.replace('Z', '')) - 1;
    if (zIdx >= 0 && zIdx < 5) zoneCounts[zIdx]++;
  }

  // Synchronize cursor from either direct chart hover OR external inspectedKm (Splits / RouteMap)
  let resolvedIdx = localHoverIdx;
  if (resolvedIdx === null && inspectedKm !== null && hasKmAxis) {
    let bestD = Infinity;
    for (let i = 0; i < series.length; i++) {
      if (series[i].km === undefined) continue;
      const d = Math.abs((series[i].km as number) - inspectedKm);
      if (d < bestD) {
        bestD = d;
        resolvedIdx = i;
      }
    }
  }

  const active = resolvedIdx !== null ? coords[resolvedIdx] : null;
  const activeZone = active ? getZoneForHr(active.point.hr, zones) : null;

  const handlePointerInspect = (clientX: number, rect: DOMRect) => {
    const relX = ((clientX - rect.left) / Math.max(rect.width, 1)) * width;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const d = Math.abs(coords[i].x - relX);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    setLocalHoverIdx(bestIdx);
    const kmVal = coords[bestIdx]?.point.km;
    if (kmVal !== undefined) onInspectKm(kmVal);
  };

  const yTicks = [yMin, Math.round((yMin + yMax) / 2), yMax];
  const xTickFracs = [0, 0.25, 0.5, 0.75, 1];
  const isCustomZones = profile.customHrZones?.length === 5;

  const hrToGradPos = (hrVal: number) => Math.max(0, Math.min(1, (yMax - hrVal) / ySpan));
  const topZoneColor = getZoneForHr(yMax, zones).color;
  const bottomZoneColor = getZoneForHr(yMin, zones).color;
  const zoneGradStops: { offset: number; color: string }[] = [{ offset: 0, color: topZoneColor }];
  for (let i = zones.length - 1; i >= 1; i--) {
    const threshold = zones[i].hrMin;
    if (threshold < yMax && threshold > yMin) {
      const p = hrToGradPos(threshold);
      zoneGradStops.push({ offset: Math.max(0, p - 0.004), color: HR_ZONE_COLORS[i] });
      zoneGradStops.push({ offset: Math.min(1, p + 0.004), color: HR_ZONE_COLORS[i - 1] });
    }
  }
  zoneGradStops.push({ offset: 1, color: bottomZoneColor });

  const visibleZoneBands = zones
    .map((z, idx) => {
      const bandLow = idx === 0 ? yMin : Math.max(yMin, z.hrMin);
      const bandHigh = idx === zones.length - 1 ? yMax : Math.min(yMax, zones[idx + 1].hrMin);
      if (bandHigh <= bandLow) return null;
      const topY = padT + ((yMax - bandHigh) / ySpan) * plotH;
      const botY = padT + ((yMax - bandLow) / ySpan) * plotH;
      return {
        id: z.id,
        color: HR_ZONE_COLORS[idx] as string,
        y: topY,
        h: Math.max(0, botY - topY),
      };
    })
    .filter((b): b is { id: typeof zones[number]['id']; color: string; y: number; h: number } => b !== null);

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
            <HeartPulse className="h-3.5 w-3.5 text-rose-500" />
            Wykres tętna (HR){hasPace && showPace ? ' i tempa' : ''}
          </span>
          <span className="font-mono-num text-xs text-[var(--text-secondary)]">
            Min <strong className="text-[var(--text-primary)]">{minHr}</strong> · Śr.{' '}
            <strong className="text-[var(--text-primary)]">{avgHr}</strong> · Maks.{' '}
            <strong className="text-[var(--text-primary)]">{maxHr} bpm</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {active && activeZone ? (
            <span className="font-mono-num mr-1 text-xs font-semibold text-[var(--text-primary)]">
              {active.point.km !== undefined ? `${active.point.km.toFixed(2)} km · ` : ''}
              {secondsToTimeString(active.point.sec)} ·{' '}
              <strong style={{ color: activeZone.color }}>
                {active.point.hr} bpm ({activeZone.id})
              </strong>
              {active.point.paceSec ? ` · ${secondsToTimeString(active.point.paceSec)}/km` : ''}
              {active.point.ele !== undefined ? ` · ${Math.round(active.point.ele)} m` : ''}
            </span>
          ) : (
            <span className="mr-1 text-xs text-[var(--text-muted)]">Najedź na wykres, tabelę lub mapę</span>
          )}

          {hasPace && (
            <button
              type="button"
              onClick={() => setShowPace((v) => !v)}
              className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                showPace
                  ? 'border-sky-500/60 bg-sky-500/12 text-sky-600 dark:text-sky-400'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)]'
              }`}
            >
              Tempo
            </button>
          )}

          {hasEle && (
            <button
              type="button"
              onClick={() => setShowElevation((v) => !v)}
              className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                showElevation
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)]'
              }`}
            >
              Wysokość
            </button>
          )}

          {hasKmAxis && (
            <div className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setXAxisMode('km')}
                className={`rounded px-2 py-0.5 font-semibold whitespace-nowrap ${
                  xAxisMode === 'km' ? 'bg-[var(--accent)] text-[var(--accent-contrast)]' : 'text-[var(--text-muted)]'
                }`}
              >
                km
              </button>
              <button
                type="button"
                onClick={() => setXAxisMode('sec')}
                className={`rounded px-2 py-0.5 font-semibold whitespace-nowrap ${
                  xAxisMode === 'sec' ? 'bg-[var(--accent)] text-[var(--accent-contrast)]' : 'text-[var(--text-muted)]'
                }`}
              >
                czas
              </button>
            </div>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-48 w-full touch-none select-none overflow-visible"
        onMouseMove={(e) => handlePointerInspect(e.clientX, e.currentTarget.getBoundingClientRect())}
        onTouchMove={(e) => {
          if (e.touches[0]) handlePointerInspect(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
        }}
        onMouseLeave={() => {
          setLocalHoverIdx(null);
          onInspectKm(null);
        }}
        role="img"
        aria-label="Wykres tętna, tempa i wysokości podczas biegu"
      >
        <defs>
          <linearGradient
            id={`hrLineGrad_${run.id}`}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1={padT}
            x2="0"
            y2={padT + plotH}
          >
            {zoneGradStops.map((s, idx) => (
              <stop key={idx} offset={`${(s.offset * 100).toFixed(2)}%`} stopColor={s.color} stopOpacity="1" />
            ))}
          </linearGradient>
          <linearGradient
            id={`hrAreaGrad_${run.id}`}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1={padT}
            x2="0"
            y2={padT + plotH}
          >
            {zoneGradStops.map((s, idx) => (
              <stop
                key={idx}
                offset={`${(s.offset * 100).toFixed(2)}%`}
                stopColor={s.color}
                stopOpacity={0.28 - s.offset * 0.14}
              />
            ))}
          </linearGradient>
        </defs>

        {visibleZoneBands.map((b) => (
          <rect
            key={b.id}
            x={padL}
            y={b.y}
            width={plotW}
            height={b.h}
            fill={b.color}
            fillOpacity="0.06"
          />
        ))}

        {yTicks.map((tick) => {
          const ty = padT + ((yMax - tick) / ySpan) * plotH;
          return (
            <g key={tick}>
              <line x1={padL} y1={ty} x2={width - padR} y2={ty} stroke="var(--border-subtle)" strokeWidth="1" />
              <text
                x={padL - 6}
                y={ty + 3}
                textAnchor="end"
                fontSize="10"
                fill="var(--text-muted)"
                fontFamily="var(--font-mono)"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {zones.slice(1).map((z, idx) => {
          if (z.hrMin <= yMin || z.hrMin >= yMax) return null;
          const zy = padT + ((yMax - z.hrMin) / ySpan) * plotH;
          return (
            <g key={z.id}>
              <line
                x1={padL}
                y1={zy}
                x2={width - padR}
                y2={zy}
                stroke={HR_ZONE_COLORS[idx + 1]}
                strokeOpacity="0.45"
                strokeDasharray="3 4"
                strokeWidth="1"
              />
              <text
                x={width - padR + 4}
                y={zy + 3}
                fontSize="9"
                fontWeight="700"
                fill={HR_ZONE_COLORS[idx + 1]}
                fontFamily="var(--font-mono)"
              >
                {z.id}
              </text>
            </g>
          );
        })}

        {eleAreaPath && <path d={eleAreaPath} fill="var(--text-muted)" fillOpacity="0.14" />}

        <path d={areaPath} fill={`url(#hrAreaGrad_${run.id})`} />
        <path
          d={linePath}
          fill="none"
          stroke={`url(#hrLineGrad_${run.id})`}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />

        {paceLinePath && (
          <path
            d={paceLinePath}
            fill="none"
            stroke="#0284c7"
            strokeOpacity="0.8"
            strokeWidth="1.5"
            strokeDasharray="4 3"
            strokeLinejoin="round"
          />
        )}

        {xTickFracs.map((f) => {
          const x = padL + f * plotW;
          const label = useKm
            ? `${(f * maxXVal).toFixed(1)} km`
            : secondsToTimeString(Math.round(f * maxXVal));
          return (
            <text
              key={f}
              x={x}
              y={height - 6}
              textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}
              fontSize="10"
              fill="var(--text-muted)"
              fontFamily="var(--font-mono)"
            >
              {label}
            </text>
          );
        })}

        {active && (
          <g>
            <line
              x1={active.x}
              y1={padT}
              x2={active.x}
              y2={padT + plotH}
              stroke="var(--text-secondary)"
              strokeDasharray="2 2"
              strokeWidth="1"
            />
            {showPace && active.paceY !== null && (
              <circle
                cx={active.x}
                cy={active.paceY}
                r="3.2"
                fill="#0284c7"
                stroke="var(--surface-solid)"
                strokeWidth="1.5"
              />
            )}
            <circle
              cx={active.x}
              cy={active.y}
              r="4.5"
              fill={activeZone?.color || '#16a34a'}
              stroke="var(--surface-solid)"
              strokeWidth="2"
            />
          </g>
        )}
      </svg>

      {/* Time in HR Zones distribution bar + inline Zone Editor */}
      <div className="mt-2.5 border-t border-[var(--border-subtle)] pt-2.5">
        <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--surface-solid)]">
          {zoneCounts.map((cnt, i) => {
            const pct = (cnt / series.length) * 100;
            if (pct <= 0) return null;
            return (
              <div
                key={i}
                style={{ width: `${pct}%`, backgroundColor: HR_ZONE_COLORS[i] }}
                title={`Z${i + 1}: ${Math.round(pct)}%`}
              />
            );
          })}
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="font-mono-num flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
            {zones.map((z, i) => {
              const pct = Math.round((zoneCounts[i] / series.length) * 100);
              return (
                <span key={z.id} className="inline-flex items-center gap-1" title={`${z.name}: ${z.hrMin}–${z.hrMax} bpm`}>
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: HR_ZONE_COLORS[i] }} aria-hidden="true" />
                  <span>{z.id}</span>
                  <span className="text-[var(--text-muted)]">({z.hrMin}–{z.hrMax})</span>
                  <strong className="text-[var(--text-primary)]">{pct}%</strong>
                </span>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              setDraftZones(
                profile.customHrZones?.length === 5
                  ? profile.customHrZones.map((z) => ({ ...z }))
                  : calculateDefaultHrZones(profile.hrRest, profile.hrMax)
              );
              setEditingZones((v) => !v);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] whitespace-nowrap shrink-0"
          >
            <Edit2 className="h-3 w-3 text-[var(--accent)]" />
            {editingZones ? 'Ukryj edycję stref' : `Edytuj strefy HR${isCustomZones ? ' (własne)' : ''}`}
          </button>
        </div>

        {editingZones && (
          <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Własne progi tętna Z1–Z5 (bpm)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const sanitized = draftZones.map((z) => {
                      const zMin = Math.max(40, Math.min(230, Math.round(z.hrMin || 100)));
                      const zMax = Math.max(zMin, Math.min(235, Math.round(z.hrMax || zMin + 10)));
                      return { id: z.id, hrMin: zMin, hrMax: zMax };
                    });
                    onSaveProfile({ ...profile, customHrZones: sanitized });
                    setEditingZones(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] whitespace-nowrap"
                >
                  <Check className="h-3 w-3" />
                  Zapisz strefy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSaveProfile({ ...profile, customHrZones: undefined });
                    setEditingZones(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3" />
                  Przywróć Karvonen
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {draftZones.map((z, idx) => (
                <div
                  key={z.id}
                  className="flex flex-col gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-muted)]/60 p-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono-num font-bold" style={{ color: HR_ZONE_COLORS[idx] }}>
                      {z.id}
                    </span>
                    <span className="truncate text-[var(--text-muted)]">{zones[idx]?.name}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={40}
                      max={230}
                      value={z.hrMin}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10) || 0;
                        setDraftZones((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, hrMin: val } : item))
                        );
                      }}
                      aria-label={`${z.id} min bpm`}
                      className="font-mono-num w-full rounded border border-[var(--border-strong)] bg-[var(--surface-solid)] px-1.5 py-1 text-center text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <span className="text-xs text-[var(--text-muted)]">–</span>
                    <input
                      type="number"
                      min={40}
                      max={235}
                      value={z.hrMax}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10) || 0;
                        setDraftZones((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, hrMax: val } : item))
                        );
                      }}
                      aria-label={`${z.id} max bpm`}
                      className="font-mono-num w-full rounded border border-[var(--border-strong)] bg-[var(--surface-solid)] px-1.5 py-1 text-center text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
