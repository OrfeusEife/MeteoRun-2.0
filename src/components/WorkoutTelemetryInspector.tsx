import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FileUp } from 'lucide-react';
import type { RunnerProfile, RunnerRun } from '../types/meteo';
import { calculateTrainingZones, secondsToTimeString } from '../utils/runnerMath';
import { HeartRateSection } from './telemetry/HeartRateSection';
import { RouteMapSection } from './telemetry/RouteMapSection';
import { SplitsSection } from './telemetry/SplitsSection';

interface WorkoutTelemetryInspectorProps {
  runs: RunnerRun[];
  profile: RunnerProfile;
  onOpenImport: () => void;
  onSaveProfile: (p: RunnerProfile) => void;
}

export function WorkoutTelemetryInspector({
  runs,
  profile,
  onOpenImport,
  onSaveProfile,
}: WorkoutTelemetryInspectorProps) {
  const sortedRuns = useMemo(() => {
    return [...runs]
      .filter((r) => Number(r.km) > 0)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [runs]);

  const [selectedRunId, setSelectedRunId] = useState<string>(() => {
    const preferred =
      sortedRuns.find((r) => r.trackPoints?.length || r.splits?.length || r.hrSamples?.length) || sortedRuns[0];
    return preferred?.id || '';
  });

  const [inspectedKm, setInspectedKm] = useState<number | null>(null);

  useEffect(() => {
    if (sortedRuns.length === 0) return;
    if (!sortedRuns.some((r) => r.id === selectedRunId)) {
      const preferred =
        sortedRuns.find((r) => r.trackPoints?.length || r.splits?.length || r.hrSamples?.length) || sortedRuns[0];
      setSelectedRunId(preferred.id);
    }
  }, [sortedRuns, selectedRunId]);

  useEffect(() => {
    setInspectedKm(null);
  }, [selectedRunId]);

  const currentIdx = sortedRuns.findIndex((r) => r.id === selectedRunId);
  const selectedRun = currentIdx >= 0 ? sortedRuns[currentIdx] : sortedRuns[0];

  const hrZones = useMemo(() => calculateTrainingZones(profile, { distKm: 10, sec: 3000 }), [profile]);

  if (!selectedRun) return null;

  const avgPaceSec =
    selectedRun.paceSec > 0
      ? selectedRun.paceSec
      : selectedRun.sec > 0 && selectedRun.km > 0
      ? Math.round(selectedRun.sec / selectedRun.km)
      : 0;

  const hasSplits = Boolean(selectedRun.splits && selectedRun.splits.length > 0);
  const hasMap = Boolean(selectedRun.trackPoints && selectedRun.trackPoints.length >= 2);
  const hasHr = Boolean(
    (selectedRun.hrSamples && selectedRun.hrSamples.length >= 2) ||
      (selectedRun.trackPoints && selectedRun.trackPoints.filter((p) => p.hr && p.hr > 30).length >= 2) ||
      (selectedRun.splits && selectedRun.splits.filter((s) => s.avgHr && s.avgHr > 30).length >= 2)
  );

  return (
    <div className="meteo-subcard p-4">
      <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Szczegółowa analiza wybranego treningu
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              Zsynchronizowany wykres tętna i tempa, międzyczasy na km oraz mapa trasy GPS
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentIdx <= 0}
              onClick={() => currentIdx > 0 && setSelectedRunId(sortedRuns[currentIdx - 1].id)}
              aria-label="Nowszy trening"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <select
              value={selectedRun.id}
              onChange={(e) => setSelectedRunId(e.target.value)}
              aria-label="Wybierz trening do szczegółowej analizy"
              className="font-mono-num max-w-[260px] truncate rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none sm:max-w-[340px]"
            >
              {sortedRuns.map((r) => {
                const pSec = r.paceSec > 0 ? r.paceSec : r.sec > 0 && r.km > 0 ? Math.round(r.sec / r.km) : 0;
                const tags: string[] = [];
                if (r.splits?.length) tags.push('km');
                if (r.hrSamples?.length || r.trackPoints?.some((p) => p.hr)) tags.push('HR');
                if (r.trackPoints && r.trackPoints.length >= 2) tags.push('mapa');
                const tagSuffix = tags.length > 0 ? ` [${tags.join('·')}]` : '';
                return (
                  <option key={r.id} value={r.id}>
                    {r.date} · {Number(r.km).toFixed(2)} km · {pSec > 0 ? `${secondsToTimeString(pSec)}/km` : '--:--'}
                    {r.title ? ` · ${r.title}` : ''}
                    {tagSuffix}
                  </option>
                );
              })}
            </select>
            <button
              type="button"
              disabled={currentIdx < 0 || currentIdx >= sortedRuns.length - 1}
              onClick={() =>
                currentIdx >= 0 && currentIdx < sortedRuns.length - 1 && setSelectedRunId(sortedRuns[currentIdx + 1].id)
              }
              aria-label="Starszy trening"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="font-mono-num flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-secondary)]">
          {selectedRun.title && (
            <>
              <strong className="font-sans text-[var(--text-primary)]">{selectedRun.title}</strong>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>
            Dystans: <strong className="text-[var(--text-primary)]">{Number(selectedRun.km).toFixed(2)} km</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Czas: <strong className="text-[var(--text-primary)]">{selectedRun.timeStr || '--:--'}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Tempo:{' '}
            <strong className="text-[var(--accent)]">
              {avgPaceSec > 0 ? `${secondsToTimeString(avgPaceSec)}/km` : '—'}
            </strong>
          </span>
          {selectedRun.avgHr && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                HR: <strong className="text-[var(--text-primary)]">{selectedRun.avgHr} bpm</strong>
                {selectedRun.maxHr ? ` (maks. ${selectedRun.maxHr})` : ''}
              </span>
            </>
          )}
          {selectedRun.elevGainM !== undefined && selectedRun.elevGainM > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Wznios: <strong className="text-[var(--text-primary)]">+{selectedRun.elevGainM} m</strong>
              </span>
            </>
          )}
          {selectedRun.rpe && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                RPE: <strong className="text-[var(--accent)]">{selectedRun.rpe}/10</strong>
              </span>
            </>
          )}
        </div>

        {selectedRun.notes && (
          <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs italic text-[var(--text-secondary)]">
            {selectedRun.notes}
          </p>
        )}
      </div>

      {!hasSplits && !hasHr && !hasMap && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] px-4 py-3 text-xs">
          <p className="max-w-xl leading-relaxed text-[var(--text-secondary)]">
            Ten wpis nie zawiera jeszcze zapisanych międzyczasów, próbek tętna ani śladu GPS (np. został dodany ręcznie
            lub zaimportowany wcześniej). Możesz wczytać plik{' '}
            <strong className="text-[var(--text-primary)]">.GPX, .TCX lub .FIT</strong>, aby automatycznie uzupełnić
            jego pełne dane bez dublowania kilometrażu.
          </p>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
          >
            <FileUp className="h-3.5 w-3.5" />
            Uzupełnij z pliku
          </button>
        </div>
      )}

      <div className="mt-4 flex flex-col gap-5">
        <HeartRateSection
          run={selectedRun}
          profile={profile}
          zones={hrZones}
          inspectedKm={inspectedKm}
          onInspectKm={setInspectedKm}
          onOpenImport={onOpenImport}
          onSaveProfile={onSaveProfile}
        />

        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
          <SplitsSection
            splits={selectedRun.splits || []}
            avgPaceSec={avgPaceSec}
            zones={hrZones}
            inspectedKm={inspectedKm}
            onInspectKm={setInspectedKm}
            onOpenImport={onOpenImport}
          />

          <RouteMapSection
            trackPoints={selectedRun.trackPoints || []}
            splits={selectedRun.splits || []}
            zones={hrZones}
            totalKm={Number(selectedRun.km) || 0}
            inspectedKm={inspectedKm}
            onInspectKm={setInspectedKm}
            onOpenImport={onOpenImport}
          />
        </div>
      </div>
    </div>
  );
}
