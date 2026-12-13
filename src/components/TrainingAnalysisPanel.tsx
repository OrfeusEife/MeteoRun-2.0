import { useMemo, useState } from 'react';
import { Activity, BarChart3, ChevronDown, ChevronUp, Compass, FileUp, HelpCircle, Layers, Lightbulb, Plus } from 'lucide-react';
import type { RunnerProfile, RunnerRecords, RunnerRun } from '../types/meteo';
import { parseRunDate, secondsToTimeString } from '../utils/runnerMath';
import {
  buildTrainingLoadSummary,
  calculateRunalyzeAnalysis,
  calculateWeeklyTrainingModel,
  getRaceVdot,
  MIN_HISTORY_DAYS,
} from '../utils/trainingLoad';
import { TrainingLoadChart } from './TrainingLoadChart';
import { WorkoutTelemetryInspector } from './WorkoutTelemetryInspector';

interface TrainingAnalysisPanelProps {
  runs: RunnerRun[];
  profile: RunnerProfile;
  records?: RunnerRecords;
  onOpenAddRun: () => void;
  onOpenImport: () => void;
  onSaveProfile: (p: RunnerProfile) => void;
}

const WEEKDAY_PL = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];

function formatCommaNum(n: number, decimals = 2): string {
  return n.toFixed(decimals).replace('.', ',');
}

export function TrainingAnalysisPanel({
  runs,
  profile,
  records,
  onOpenAddRun,
  onOpenImport,
  onSaveProfile,
}: TrainingAnalysisPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [showExplanations, setShowExplanations] = useState(false);

  const stats = useMemo(() => {
    const validRuns = runs
      .map((r) => ({
        run: r,
        km: Number(r.km) || 0,
        sec: Number(r.sec) || 0,
        dateObj: parseRunDate(r.date),
      }))
      .filter((x) => x.km > 0);

    const totalRuns = validRuns.length;
    const totalKm = validRuns.reduce((s, x) => s + x.km, 0);
    const totalSec = validRuns.reduce((s, x) => s + (x.sec > 0 ? x.sec : 0), 0);
    const pacedKm = validRuns.reduce((s, x) => s + (x.sec > 0 ? x.km : 0), 0);
    const avgPaceSec = pacedKm > 0 ? Math.round(totalSec / pacedKm) : 0;
    const avgDistKm = totalRuns > 0 ? totalKm / totalRuns : 0;

    // 30-day pace progression
    const nowMs = Date.now();
    const d30 = 30 * 86400000;
    let recentKm = 0;
    let recentSec = 0;
    let prevKm = 0;
    let prevSec = 0;

    let hrSumWeighted = 0;
    let hrKm = 0;
    let maxHrPeak = 0;
    let hrCount = 0;

    let cadSum = 0;
    let cadCount = 0;

    let totalElev = 0;
    let maxElev = 0;
    let elevCount = 0;

    const weekdayCounts = new Array<number>(7).fill(0);

    for (const item of validRuns) {
      const { run, km, sec, dateObj } = item;

      if (run.avgHr && run.avgHr > 30) {
        hrSumWeighted += run.avgHr * km;
        hrKm += km;
        hrCount++;
        if (run.maxHr && run.maxHr > maxHrPeak) maxHrPeak = run.maxHr;
        else if (run.avgHr > maxHrPeak) maxHrPeak = run.avgHr;
      }

      if (run.avgCadence && run.avgCadence > 0) {
        cadSum += run.avgCadence;
        cadCount++;
      }

      if (run.elevGainM !== undefined && run.elevGainM >= 0) {
        totalElev += run.elevGainM;
        if (run.elevGainM > maxElev) maxElev = run.elevGainM;
        elevCount++;
      }

      if (dateObj) {
        weekdayCounts[dateObj.getDay()]++;
        const ageMs = nowMs - dateObj.getTime();
        if (sec > 0 && ageMs >= 0) {
          if (ageMs <= d30) {
            recentKm += km;
            recentSec += sec;
          } else if (ageMs <= d30 * 2) {
            prevKm += km;
            prevSec += sec;
          }
        }
      }
    }

    const recentPace = recentKm > 0 ? Math.round(recentSec / recentKm) : 0;
    const prevPace = prevKm > 0 ? Math.round(prevSec / prevKm) : 0;
    const paceDeltaSec = recentPace > 0 && prevPace > 0 ? recentPace - prevPace : null;

    const avgHr = hrKm > 0 ? Math.round(hrSumWeighted / hrKm) : null;
    const hrMaxRef = profile.hrMax || 185;
    const avgHrPct = avgHr ? Math.round((avgHr / hrMaxRef) * 100) : null;
    const avgCadence = cadCount > 0 ? Math.round(cadSum / cadCount) : null;

    let topDayName = '—';
    let topDayCount = 0;
    weekdayCounts.forEach((cnt, dayIdx) => {
      if (cnt > topDayCount) {
        topDayCount = cnt;
        topDayName = WEEKDAY_PL[dayIdx];
      }
    });

    return {
      totalRuns,
      avgPaceSec,
      avgDistKm,
      recentPace,
      paceDeltaSec,
      avgHr,
      avgHrPct,
      maxHrPeak,
      hrCount,
      avgCadence,
      totalElev,
      maxElev,
      elevCount,
      topDayName,
      topDayCount,
    };
  }, [runs, profile.hrMax]);

  const { metrics: runalyze, trend: runalyzeTrend } = useMemo(
    () => calculateRunalyzeAnalysis(runs, profile, 90),
    [runs, profile]
  );

  const weeklyModel = useMemo(
    () => calculateWeeklyTrainingModel(runs, profile),
    [runs, profile]
  );

  // Intensity distribution from time in heart-rate zones over the last 30 days (not from run-type labels).
  const intensity30 = useMemo(() => calculateWeeklyTrainingModel(runs, profile, 30), [runs, profile]);
  const raceVdot = useMemo(() => getRaceVdot(runs, records), [runs, records]);
  const enoughHistory = runalyze.hasEnoughHistory;
  const vo2Range = useMemo(() => {
    const lo = runalyze.vo2maxLow;
    const hi = runalyze.vo2maxHigh;
    if (lo === null || hi === null) return null;
    const l = Math.round(lo);
    const h = Math.round(hi);
    return { text: l === h ? `≈ ${l}` : `≈ ${l}–${h}`, rangeOnly: l === h ? `≈ ${l}` : `${l}–${h}` };
  }, [runalyze.vo2maxLow, runalyze.vo2maxHigh]);

  const loadSummary = useMemo(
    () => buildTrainingLoadSummary(runalyze, weeklyModel),
    [runalyze, weeklyModel]
  );

  const summaryToneClasses = {
    emerald: {
      text: 'text-emerald-700 dark:text-emerald-400',
      dot: 'bg-emerald-500',
    },
    sky: {
      text: 'text-sky-700 dark:text-sky-400',
      dot: 'bg-sky-500',
    },
    amber: {
      text: 'text-amber-700 dark:text-amber-400',
      dot: 'bg-amber-500',
    },
    rose: {
      text: 'text-rose-700 dark:text-rose-400',
      dot: 'bg-rose-500',
    },
    neutral: {
      text: 'text-[var(--text-primary)]',
      dot: 'bg-[var(--text-muted)]',
    },
  }[loadSummary.tone];

  const easyPct30 = intensity30.lowPct;
  const hardPct30 = intensity30.totalMin > 0 ? 100 - intensity30.lowPct : 0;
  const polarizationNote =
    intensity30.totalMin === 0
      ? 'Brak biegów z ostatnich 30 dni.'
      : !intensity30.usesHrData
      ? 'Brak danych tętna: rozkład oszacowany z tempa i typu biegu (orientacyjnie).'
      : hardPct30 <= 5
      ? `Prawie wyłącznie Z1–Z2: solidna baza tlenowa${enoughHistory ? ', ale bez akcentów. Dodaj jeden bieg tempowy lub interwały.' : '.'}`
      : hardPct30 <= 25
      ? 'Blisko modelu 80/20: większość czasu spokojnie, resztę mocniej.'
      : hardPct30 <= 40
      ? 'Sporo pracy w Z3 i wyżej: pilnuj regeneracji po mocniejszych dniach.'
      : 'Dużo pracy w Z3 i wyżej: dorzuć spokojne biegi w Z2.';
  const polarizationSource = intensity30.totalMin === 0 ? '' : intensity30.usesHrSamples ? 'z próbek tętna' : intensity30.usesHrData ? 'ze średniego tętna biegów' : 'z tempa i typu biegu';

  const acStatusText =
    runalyze.acStatus === 'optimal'
      ? 'W normie (optimum 0,80–1,30)'
      : runalyze.acStatus === 'under'
      ? 'Niskie obciążenie (< 0,80)'
      : runalyze.acStatus === 'high'
      ? 'Wysokie przeciążenie (> 1,30)'
      : 'Brak obciążenia bazowego';

  const acStatusColor =
    runalyze.acStatus === 'optimal'
      ? 'text-emerald-600 dark:text-emerald-400'
      : runalyze.acStatus === 'under'
      ? 'text-sky-600 dark:text-sky-400'
      : runalyze.acStatus === 'high'
      ? 'text-rose-600 dark:text-rose-400'
      : 'text-[var(--text-muted)]';

  return (
    <div className="mb-6 border-b border-[var(--border-subtle)] pb-6">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-controls="training-analysis-panel"
        className="flex w-full items-center justify-between gap-3 rounded-xl px-1 py-1.5 text-left transition-colors hover:bg-[var(--surface-muted)]"
      >
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
            <BarChart3 className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            Analiza treningów
          </h3>
          <p className="font-mono-num mt-0.5 truncate text-xs text-[var(--text-muted)]">
            {stats.totalRuns > 0
              ? `${stats.totalRuns} ${stats.totalRuns === 1 ? 'bieg' : 'biegów'} · śr. dystans ${stats.avgDistKm.toFixed(1)} km · śr. tempo ${
                  stats.avgPaceSec > 0 ? `${secondsToTimeString(stats.avgPaceSec)}/km` : '--:--/km'
                }${runalyze.effectiveVo2max ? ` · VO2max ${formatCommaNum(runalyze.effectiveVo2max)}` : ''}`
              : 'Kliknij, aby rozwinąć międzyczasy, tętno, mapę trasy i statystyki VO2max / TRIMP'}
          </p>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap">
          {expanded ? 'Zwiń' : 'Rozwiń'}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </span>
      </button>

      {expanded && (
        <div id="training-analysis-panel" className="mt-4 flex flex-col gap-4">
          {stats.totalRuns === 0 ? (
            <div className="meteo-subcard flex flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                Brak zapisanych treningów do analizy. Dodaj pierwszy bieg ręcznie lub zaimportuj historię z zegarka
                Garmin, Suunto albo Stravy (.gpx, .tcx, .fit, .csv).
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onOpenAddRun}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Dodaj bieg
                </button>
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                >
                  <FileUp className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Importuj z pliku
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Top 4 Analytic Metrics */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="meteo-subcard p-3">
                  <div className="text-xs font-medium text-[var(--text-muted)]">Tempo z 30 dni</div>
                  <div className="font-mono-num mt-1 text-lg font-bold text-[var(--accent)]">
                    {stats.recentPace > 0
                      ? `${secondsToTimeString(stats.recentPace)}/km`
                      : stats.avgPaceSec > 0
                      ? `${secondsToTimeString(stats.avgPaceSec)}/km`
                      : '—'}
                  </div>
                  <div className="font-mono-num mt-0.5 text-xs text-[var(--text-secondary)]">
                    {stats.paceDeltaSec === null
                      ? 'Średnia ogólna ze wszystkich biegów'
                      : stats.paceDeltaSec < 0
                      ? `${Math.abs(stats.paceDeltaSec)} s/km szybciej niż poprz. 30 dni`
                      : stats.paceDeltaSec > 0
                      ? `+${stats.paceDeltaSec} s/km wolniej niż poprz. 30 dni`
                      : 'Identyczne tempo jak poprz. 30 dni'}
                  </div>
                </div>

                <div className="meteo-subcard p-3">
                  <div className="text-xs font-medium text-[var(--text-muted)]">Polaryzacja (Z1–Z2 vs Z3+, 30 dni)</div>
                  <div className="font-mono-num mt-1 text-lg font-bold text-[var(--text-primary)]">
                    {intensity30.totalMin > 0 ? `${easyPct30}% / ${hardPct30}%` : '—'}
                  </div>
                  <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div className="h-full bg-emerald-500" style={{ width: `${easyPct30}%` }} />
                    <div className="h-full bg-orange-500" style={{ width: `${hardPct30}%` }} />
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-secondary)]">{polarizationNote}</div>
                  {polarizationSource && (
                    <div className="mt-0.5 text-xs text-[var(--text-muted)]">Rozkład czasu {polarizationSource}.</div>
                  )}
                </div>

                <div className="meteo-subcard p-3">
                  <div className="text-xs font-medium text-[var(--text-muted)]">Średnie tętno i kadencja</div>
                  <div className="font-mono-num mt-1 text-lg font-bold text-[var(--text-primary)]">
                    {stats.avgHr ? `${stats.avgHr} bpm` : 'Brak HR'}
                    {stats.avgCadence ? ` · ${stats.avgCadence} spm` : ''}
                  </div>
                  <div className="font-mono-num mt-0.5 text-xs text-[var(--text-secondary)]">
                    {stats.avgHr
                      ? `${stats.avgHrPct}% HRmax · szczyt ${stats.maxHrPeak} bpm (${stats.hrCount} tr.)`
                      : 'Zaimportuj GPX / TCX / FIT / CSV z tętnem'}
                  </div>
                </div>

                <div className="meteo-subcard p-3">
                  <div className="text-xs font-medium text-[var(--text-muted)]">Przewyższenia i nawyk</div>
                  <div className="font-mono-num mt-1 text-lg font-bold text-[var(--text-primary)]">
                    {stats.elevCount > 0 ? `+${stats.totalElev.toLocaleString('pl-PL')} m` : `${stats.avgDistKm.toFixed(1)} km śr.`}
                  </div>
                  <div className="font-mono-num mt-0.5 text-xs text-[var(--text-secondary)]">
                    {stats.elevCount > 0
                      ? `Maks. +${stats.maxElev} m · Najczęściej: ${stats.topDayName}`
                      : `Najczęstszy dzień: ${stats.topDayName} (${stats.topDayCount}×)`}
                  </div>
                </div>
              </div>

              {/* Runalyze-style VO2max, TRIMP, ATL, CTL, TSB, A:C, Monotony & Training Strain */}
              <div className="meteo-subcard p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                      <Activity className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Wydolność i Obciążenie Treningowe (VO2max &amp; TRIMP)
                    </div>
                    <div className="text-xs text-[var(--text-muted)]">
                      Model Banister TRIMP / EWMA (7 i 42 dni) · uwzględnia tętno spoczynkowe ({profile.hrRest || 55}) i maksymalne ({profile.hrMax || 185})
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowExplanations((v) => !v)}
                    aria-expanded={showExplanations}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] whitespace-nowrap shrink-0"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-[var(--accent)]" />
                    Wyjaśnienia: Czym są VO2max i TRIMP?
                  </button>
                </div>

                {/* Primary Metrics Grid */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {/* Efektywne VO2max & Kondycja maratońska */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--text-muted)]">VO2max (szacunek)</span>
                      <span className="font-mono-num text-base font-bold text-[var(--accent)]">
                        {raceVdot
                          ? formatCommaNum(raceVdot.vdot, 1)
                          : vo2Range
                          ? vo2Range.text
                          : '—'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs leading-snug text-[var(--text-muted)]">
                      {raceVdot
                        ? `z wyniku: ${raceVdot.label}${vo2Range ? ` · z tętna ${vo2Range.rangeOnly}` : ''}`
                        : vo2Range
                        ? runalyze.vo2maxFromHr
                          ? 'z tętna, orientacyjnie. Wpisz rekord życiowy, aby skalibrować.'
                          : 'z tempa (bez tętna), bardzo orientacyjnie. Wpisz rekord życiowy, aby skalibrować.'
                        : 'brak danych'}
                    </div>
                    <div className="mt-2.5 flex items-baseline justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                      <span className="text-xs font-medium text-[var(--text-muted)]">Kondycja maratońska</span>
                      <span className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
                        {runalyze.marathonShapePct} %
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-solid)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all"
                        style={{ width: `${runalyze.marathonShapePct}%` }}
                      />
                    </div>
                  </div>

                  {/* ATL (7 days) & CTL (42 days) */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--text-muted)]">Zmęczenie (ATL · 7 dni)</span>
                      <span className="font-mono-num text-sm font-bold text-orange-600 dark:text-orange-400">
                        {runalyze.atl}{' '}
                        {enoughHistory && (
                          <span className="text-xs font-normal text-[var(--text-muted)]">/ {runalyze.maxAtl} ({runalyze.atlPct} %)</span>
                        )}
                      </span>
                    </div>
                    {enoughHistory && (
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-solid)]">
                        <div className="h-full rounded-full bg-orange-500" style={{ width: `${runalyze.atlPct}%` }} />
                      </div>
                    )}

                    <div className="mt-2.5 flex items-baseline justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                      <span className="text-xs font-medium text-[var(--text-muted)]">Wytrenowanie (CTL · 42 dni)</span>
                      <span className="font-mono-num text-sm font-bold text-sky-600 dark:text-sky-400">
                        {runalyze.ctl}{' '}
                        {enoughHistory && (
                          <span className="text-xs font-normal text-[var(--text-muted)]">/ {runalyze.maxCtl} ({runalyze.ctlPct} %)</span>
                        )}
                      </span>
                    </div>
                    {enoughHistory ? (
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-solid)]">
                        <div className="h-full rounded-full bg-sky-500" style={{ width: `${runalyze.ctlPct}%` }} />
                      </div>
                    ) : (
                      <div className="mt-1 text-xs text-[var(--text-muted)]">wartości wstępne: za mało historii</div>
                    )}
                  </div>

                  {/* TSB & A:C Ratio */}
                  {!enoughHistory ? (
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3">
                      <span className="text-xs font-medium text-[var(--text-muted)]">Równowaga stresu (TSB) i wskaźnik A:C</span>
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                        Pojawią się po {MIN_HISTORY_DAYS} dniach historii (masz {runalyze.historyDays}). Wcześniej liczą się od
                        zera i pokazywałyby fałszywe przeciążenie.
                      </p>
                    </div>
                  ) : (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--text-muted)]">Równowaga stresu (TSB)</span>
                      <span
                        className={`font-mono-num text-base font-bold ${
                          runalyze.tsb >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {runalyze.tsb > 0 ? `+${runalyze.tsb}` : runalyze.tsb}
                      </span>
                    </div>
                    <div className="font-mono-num mt-0.5 text-xs text-[var(--text-secondary)]">
                      {runalyze.ctl} − {runalyze.atl} = {runalyze.tsb > 0 ? `+${runalyze.tsb}` : runalyze.tsb} ({runalyze.tsbPct > 0 ? `+${runalyze.tsbPct}` : runalyze.tsbPct} %)
                    </div>

                    <div className="mt-2 flex items-baseline justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                      <span className="text-xs font-medium text-[var(--text-muted)]">Wskaźnik (A:C)</span>
                      <span className={`font-mono-num text-sm font-bold ${acStatusColor}`}>
                        {formatCommaNum(runalyze.acRatio)}
                      </span>
                    </div>
                    <div className={`mt-0.5 text-xs font-medium ${acStatusColor}`}>{acStatusText}</div>
                  </div>
                  )}

                  {/* Easy TRIMP, Monotony & Training Strain */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3">
                    {enoughHistory && runalyze.easyTrimpAcMax > 0 && (
                      <>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--text-muted)]">Easy TRIMP</span>
                          <span className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
                            {runalyze.easyTrimpForTsbZero}
                          </span>
                        </div>
                        <div className="font-mono-num mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">
                          TSB = 0: <strong>{runalyze.easyTrimpForTsbZero}</strong> · A:C (0,80–1,30):{' '}
                          <strong>
                            {runalyze.easyTrimpAcMin} – {runalyze.easyTrimpAcMax}
                          </strong>
                        </div>
                      </>
                    )}

                    <div className={`flex items-baseline justify-between gap-2 ${enoughHistory && runalyze.easyTrimpAcMax > 0 ? 'mt-2 border-t border-[var(--border-subtle)] pt-2' : ''}`}>
                      <span className="text-xs font-medium text-[var(--text-muted)]">Monotonia</span>
                      <span className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
                        {runalyze.monotonyPct} %
                      </span>
                    </div>
                    <div className="font-mono-num mt-0.5 flex items-baseline justify-between gap-2 text-xs text-[var(--text-secondary)]">
                      <span>Zmęczenie treningowe (Strain)</span>
                      <strong className="text-[var(--text-primary)]">{runalyze.trainingStrain}</strong>
                    </div>
                  </div>
                </div>

                {/* 60 / 90 day CTL / ATL / TSB Trend Chart */}
                {enoughHistory ? (
                  <TrainingLoadChart trend={runalyzeTrend} />
                ) : (
                  <div className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--text-secondary)]">
                    Wykres formy i obciążenia (CTL, ATL, TSB) pojawi się po {MIN_HISTORY_DAYS} dniach historii treningów.
                  </div>
                )}

                {/* CTL / ATL / TSB Summary, Advice & 7-day Weekly Training Model */}
                <div className="mt-3 grid grid-cols-1 gap-2.5 lg:grid-cols-[1.35fr_1fr]">
                  {/* Summary & Actionable Tip */}
                  <div className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${summaryToneClasses.dot}`}
                            aria-hidden="true"
                          />
                          <Compass className={`h-3.5 w-3.5 shrink-0 ${summaryToneClasses.text}`} />
                          <span className={`text-xs font-semibold ${summaryToneClasses.text}`}>
                            {loadSummary.headline}
                          </span>
                        </div>
                        {enoughHistory && (
                          <span className="font-mono-num text-xs text-[var(--text-muted)]">
                            CTL {runalyze.ctlDelta7 > 0 ? `+${runalyze.ctlDelta7}` : runalyze.ctlDelta7} · ATL{' '}
                            {runalyze.atlDelta7 > 0 ? `+${runalyze.atlDelta7}` : runalyze.atlDelta7} (7 dni)
                          </span>
                        )}
                      </div>

                      <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {loadSummary.metricsOverview}
                      </p>
                    </div>

                    <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                      <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                      <span>
                        <strong className="font-semibold text-[var(--text-primary)]">Wskazówka: </strong>
                        {loadSummary.advice}
                      </span>
                    </div>
                  </div>

                  {/* 7-day Weekly Training Model */}
                  <div className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)]">
                          <Layers className="h-3.5 w-3.5 text-[var(--accent)]" />
                          Model z ostatnich 7 dni
                        </span>
                        <span className="font-mono-num text-xs text-[var(--text-muted)]">
                          {weeklyModel.runsCount > 0
                            ? `${weeklyModel.runsCount} tr. · ${formatCommaNum(weeklyModel.totalKm, 1)} km`
                            : '0 tr.'}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-sm font-bold text-[var(--text-primary)]">{weeklyModel.label}</span>
                        {weeklyModel.runsCount > 0 && (
                          <span className="text-xs text-[var(--text-muted)]">
                            {weeklyModel.usesHrData ? 'strefy z HR' : 'szac. z tempa/typu'}
                          </span>
                        )}
                      </div>

                      {weeklyModel.runsCount > 0 && (
                        <>
                          <div
                            className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-[var(--surface-solid)]"
                            role="img"
                            aria-label={`Rozkład intensywności: Z1–Z2 ${weeklyModel.lowPct}%, Z3–Z4 ${weeklyModel.modPct}%, Z5 ${weeklyModel.highPct}%`}
                          >
                            {weeklyModel.lowPct > 0 && (
                              <div className="h-full bg-emerald-500" style={{ width: `${weeklyModel.lowPct}%` }} />
                            )}
                            {weeklyModel.modPct > 0 && (
                              <div className="h-full bg-amber-500" style={{ width: `${weeklyModel.modPct}%` }} />
                            )}
                            {weeklyModel.highPct > 0 && (
                              <div className="h-full bg-rose-500" style={{ width: `${weeklyModel.highPct}%` }} />
                            )}
                          </div>

                          <div className="font-mono-num mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
                            <span className="inline-flex items-center gap-1">
                              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                              Z1–Z2 <strong className="text-[var(--text-primary)]">{weeklyModel.lowPct}%</strong>{' '}
                              <span className="text-[var(--text-muted)]">({weeklyModel.lowMin} min)</span>
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
                              Z3–Z4 <strong className="text-[var(--text-primary)]">{weeklyModel.modPct}%</strong>{' '}
                              <span className="text-[var(--text-muted)]">({weeklyModel.modMin} min)</span>
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <span className="h-2 w-2 rounded-full bg-rose-500" aria-hidden="true" />
                              Z5 <strong className="text-[var(--text-primary)]">{weeklyModel.highPct}%</strong>{' '}
                              <span className="text-[var(--text-muted)]">({weeklyModel.highMin} min)</span>
                            </span>
                          </div>
                        </>
                      )}
                    </div>

                    <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {weeklyModel.description}
                    </p>
                  </div>
                </div>

                {/* Collapsible Runalyze Formulas & Explanations */}
                {showExplanations && (
                  <div className="mt-3 grid grid-cols-1 gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-3.5 text-xs text-[var(--text-secondary)] md:grid-cols-2">
                    <div>
                      <strong className="text-[var(--text-primary)]">VO2max &amp; Kondycja maratońska</strong>
                      <p className="mt-0.5 leading-relaxed">
                        VO2max z tętna to zakres z dwóch metod przeliczania tętna (jako % tętna maksymalnego i jako % rezerwy
                        tętna). Wynik mocno zależy od wpisanego tętna maksymalnego (5 uderzeń różnicy to ok. 2 jednostki
                        VO2max), więc to szacunek, nie pomiar. Najpewniejszą kalibracją jest rekord życiowy lub wynik
                        startu (wpisz go w Ustawieniach → Rekordy): wtedy VO2max i strefy tempa liczone są z niego.
                        Kondycja maratońska (%) to gotowość objętościowa: Twój kilometraż (42 dni) i najdłuższy bieg
                        (70 dni) względem tego, co zwykle potrzeba na maraton.
                      </p>
                    </div>
                    <div>
                      <strong className="text-[var(--text-primary)]">Zmęczenie (ATL) i Wytrenowanie (CTL)</strong>
                      <p className="mt-0.5 leading-relaxed">
                        <strong>ATL</strong> to wykładnicza średnia ważona TRIMP z ostatnich 7 dni (krótkoterminowe
                        zmęczenie), a <strong>CTL</strong> z ostatnich 42 dni (długoterminowa forma). Wartość maksymalna
                        to Twój historyczny szczyt, dzięki czemu widzisz aktualne obciążenie w procentach. Obie liczą się
                        od zera, więc procenty i wskaźniki poniżej pojawiają się dopiero po {MIN_HISTORY_DAYS} dniach historii.
                      </p>
                    </div>
                    <div>
                      <strong className="text-[var(--text-primary)]">Równowaga stresu (TSB) i Wskaźnik (A:C)</strong>
                      <p className="mt-0.5 leading-relaxed">
                        <strong>TSB = CTL − ATL</strong> pokazuje bilans świeżości (dodatni = wypoczynek, ujemny =
                        budowanie obciążenia). <strong>A:C = ATL / CTL</strong> mierzy nagłe skoki objętości — bezpieczne
                        optimum treningowe mieści się w przedziale <strong>0,80 – 1,30</strong>.
                      </p>
                    </div>
                    <div>
                      <strong className="text-[var(--text-primary)]">Easy TRIMP, Monotonia i Training Strain</strong>
                      <p className="mt-0.5 leading-relaxed">
                        <strong>Easy TRIMP</strong> wylicza obciążenie kolejnego treningu potrzebne do osiągnięcia TSB = 0
                        oraz utrzymania A:C w przedziale 0,80–1,30. <strong>Monotonia</strong> (średnia TRIMP / odchylenie
                        std. z 7 dni) oraz <strong>Zmęczenie treningowe</strong> (suma TRIMP × Monotonia) pomagają unikać
                        zbyt jednostajnych obciążeń.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Per-Workout Splits, HR Chart & GPS Route Map */}
              <WorkoutTelemetryInspector
                runs={runs}
                profile={profile}
                onOpenImport={onOpenImport}
                onSaveProfile={onSaveProfile}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
