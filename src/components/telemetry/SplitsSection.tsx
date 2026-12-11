import { FileUp, Timer } from 'lucide-react';
import type { LapSplit } from '../../types/meteo';
import { calculateTrainingZones, secondsToTimeString } from '../../utils/runnerMath';
import { getZoneForHr } from './telemetryUtils';

interface SplitsSectionProps {
  splits: LapSplit[];
  avgPaceSec: number;
  zones: ReturnType<typeof calculateTrainingZones>;
  inspectedKm: number | null;
  onInspectKm: (km: number | null) => void;
  onOpenImport: () => void;
}

export function SplitsSection({
  splits,
  avgPaceSec,
  zones,
  inspectedKm,
  onInspectKm,
  onOpenImport,
}: SplitsSectionProps) {
  if (!splits || splits.length === 0) {
    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <Timer className="h-3.5 w-3.5 text-[var(--accent)]" />
          Międzyczasy (na km)
        </div>
        <div className="flex flex-col items-start gap-2.5 py-4 text-xs text-[var(--text-muted)]">
          <span>Brak zapisanych międzyczasów dla tego biegu.</span>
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

  const validPaces = splits.map((s) => s.paceSec).filter((p) => p > 0);
  const fastestPace = validPaces.length > 0 ? Math.min(...validPaces) : 0;
  const slowestPace = validPaces.length > 0 ? Math.max(...validPaces) : 0;
  const paceSpan = Math.max(slowestPace - fastestPace, 25);
  const hasAnyHr = splits.some((s) => s.avgHr && s.avgHr > 30);
  const hasAnyElev = splits.some((s) => s.elevationGain !== undefined);

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <Timer className="h-3.5 w-3.5 text-[var(--accent)]" />
          Międzyczasy ({splits.length} {splits.length === 1 ? 'odcinek' : 'odcinków'})
        </div>
        <div className="font-mono-num flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
          {fastestPace > 0 && (
            <span>
              Najszybszy: <strong className="text-[var(--accent)]">{secondsToTimeString(fastestPace)}/km</strong>
            </span>
          )}
          {avgPaceSec > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Śr.: <strong className="text-[var(--text-primary)]">{secondsToTimeString(avgPaceSec)}/km</strong>
              </span>
            </>
          )}
        </div>
      </div>

      <div
        className="thin-scroll max-h-[340px] overflow-x-auto overflow-y-auto rounded-lg border border-[var(--border-subtle)]"
        onMouseLeave={() => onInspectKm(null)}
      >
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-[var(--surface-solid)] text-xs font-semibold text-[var(--text-muted)]">
            <tr className="border-b border-[var(--border-subtle)]">
              <th className="py-2 px-2.5">Km</th>
              <th className="py-2 px-2 text-right">Czas</th>
              <th className="py-2 px-2">Tempo</th>
              {hasAnyHr && <th className="py-2 px-2 text-right">Śr. HR</th>}
              {hasAnyElev && <th className="py-2 px-2.5 text-right">+/- m</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)] font-mono-num">
            {splits.map((s, idx) => {
              const prevMarker = idx === 0 ? 0 : splits[idx - 1].kmMarker;
              const isSyncedActive =
                inspectedKm !== null && inspectedKm >= prevMarker - 0.02 && inspectedKm <= s.kmMarker + 0.02;
              const midKm = prevMarker + (s.kmMarker - prevMarker) * 0.5;

              const isFastest = s.paceSec > 0 && s.paceSec === fastestPace && splits.length > 1;
              const speedRatio =
                s.paceSec > 0 && slowestPace > fastestPace
                  ? 1 - (s.paceSec - fastestPace) / paceSpan
                  : 0.7;
              const barWidthPct = Math.round(38 + Math.max(0, Math.min(1, speedRatio)) * 62);
              const zone = s.avgHr ? getZoneForHr(s.avgHr, zones) : null;
              const isOddRow = idx % 2 === 1;

              return (
                <tr
                  key={`${s.kmMarker}_${idx}`}
                  onMouseEnter={() => onInspectKm(midKm)}
                  onClick={() => onInspectKm(isSyncedActive ? null : midKm)}
                  className={`cursor-pointer transition-colors ${
                    isSyncedActive
                      ? 'bg-[var(--accent-soft)]'
                      : isOddRow
                      ? 'bg-[var(--surface-solid)]/85 hover:bg-[var(--accent-soft)]/45'
                      : 'bg-[var(--surface-muted)]/55 hover:bg-[var(--accent-soft)]/45'
                  }`}
                >
                  <td className={`py-2 px-2.5 font-semibold ${isFastest || isSyncedActive ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'}`}>
                    {Number.isInteger(s.kmMarker) ? s.kmMarker : s.kmMarker.toFixed(2)}
                  </td>
                  <td className="py-2 px-2 text-right text-[var(--text-secondary)]">
                    {secondsToTimeString(s.sec)}
                  </td>
                  <td className="py-2 px-2">
                    <div className="flex items-center gap-2">
                      <span className={`w-[62px] shrink-0 font-semibold ${isFastest ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'}`}>
                        {s.paceSec > 0 ? `${secondsToTimeString(s.paceSec)}/km` : '—'}
                      </span>
                      <div className="hidden h-1.5 min-w-[56px] flex-1 overflow-hidden rounded-full bg-[var(--surface-solid)]/90 sm:block">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${barWidthPct}%`,
                            backgroundColor: isFastest ? 'var(--accent)' : 'var(--text-muted)',
                            opacity: isFastest ? 1 : 0.45,
                          }}
                        />
                      </div>
                    </div>
                  </td>
                  {hasAnyHr && (
                    <td className="py-2 px-2 text-right">
                      {s.avgHr ? (
                        <span className="inline-flex items-center gap-1 text-[var(--text-primary)]">
                          <span>{s.avgHr}</span>
                          {zone && (
                            <span className="text-xs font-semibold" style={{ color: zone.color }}>
                              {zone.id}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                  )}
                  {hasAnyElev && (
                    <td className="py-2 px-2.5 text-right text-[var(--text-secondary)]">
                      {s.elevationGain !== undefined ? `+${s.elevationGain}m` : '—'}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
