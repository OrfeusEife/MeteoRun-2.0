import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Bandage,
  BatteryCharging,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardList,
  ClipboardPlus,
  Coffee,
  Compass,
  Flag,
  HeartPulse,
  Mountain,
  Plus,
  Route,
  Shirt,
  Thermometer,
  Trash2,
  X,
} from 'lucide-react';
import type {
  LocalTrainingPlan,
  PlanGoalType,
  PlanSurface,
  RunnerProfile,
  RunnerRecords,
  RunnerRun,
} from '../types/meteo';
import {
  addDaysToIso,
  diffDaysIso,
  ensurePlanCalendarDates,
  formatIsoDateLocal,
  formatShortPlDate,
  generateLocalTrainingPlan,
  getPolishWeekdayName,
  getUpcomingIsoForWeekday,
} from '../utils/planGenerator';
import type { RunalyzeMetrics } from '../utils/trainingLoad';

type DistancePreset = '5k' | '10k' | '21k' | '42k' | 'custom';

const DISTANCE_PRESETS: { id: DistancePreset; label: string; km: number }[] = [
  { id: '5k', label: '5 km', km: 5 },
  { id: '10k', label: '10 km', km: 10 },
  { id: '21k', label: 'Półmaraton (21,1 km)', km: 21.1 },
  { id: '42k', label: 'Maraton (42,2 km)', km: 42.2 },
  { id: 'custom', label: 'Własny / Ultra', km: 25 },
];

const PLAN_GOAL_OPTIONS: {
  id: PlanGoalType;
  label: string;
  shortLabel: string;
  hint: string;
  minWeeks: number;
  maxWeeks: number;
  defaultWeeks: number;
  dayOptions: number[];
  defaultDays: number;
}[] = [
  {
    id: 'race',
    label: 'Start / Dystans',
    shortLabel: 'Start',
    hint: 'Pełne przygotowanie pod wyścig (faza bazy, próg/VO2max, specyfika i tapering przed dniem startu).',
    minWeeks: 4,
    maxWeeks: 24,
    defaultWeeks: 8,
    dayOptions: [3, 4, 5, 6],
    defaultDays: 4,
  },
  {
    id: 'base',
    label: 'Budowa bazy tlenowej',
    shortLabel: 'Baza',
    hint: '85–90% biegania w Z1/Z2 + lekkie rytmy lub krótkie podbiegi. Bezpieczne budowanie kilometrażu bez ciężkich interwałów.',
    minWeeks: 4,
    maxWeeks: 16,
    defaultWeeks: 6,
    dayOptions: [3, 4, 5, 6],
    defaultDays: 4,
  },
  {
    id: 'recovery',
    label: 'Regeneracja',
    shortLabel: 'Regeneracja',
    hint: 'Krótki blok odciążający po starcie lub ciężkim mikrocyklu (50–70% objętości, wyłącznie tlen Z1/Z2).',
    minWeeks: 1,
    maxWeeks: 3,
    defaultWeeks: 2,
    dayOptions: [2, 3, 4, 5],
    defaultDays: 3,
  },
  {
    id: 'detraining',
    label: 'Roztrenowanie',
    shortLabel: 'Roztrenowanie',
    hint: 'Reset po sezonie: 1. tydzień głównie spacery, mobilność i rower/basen, potem łagodny trucht w Z1 przed kolejną bazą.',
    minWeeks: 1,
    maxWeeks: 4,
    defaultWeeks: 3,
    dayOptions: [2, 3, 4],
    defaultDays: 3,
  },
  {
    id: 'illness_return',
    label: 'Powrót po chorobie',
    shortLabel: 'Po chorobie',
    hint: 'Łagodny powrót oddechowo-krążeniowy: testowy marszobieg, ścisła kontrola tętna Z1 i tętna spoczynkowego bez akcentów.',
    minWeeks: 1,
    maxWeeks: 3,
    defaultWeeks: 2,
    dayOptions: [2, 3, 4],
    defaultDays: 3,
  },
  {
    id: 'injury_return',
    label: 'Powrót po kontuzji',
    shortLabel: 'Po kontuzji',
    hint: 'Stopniowa progresja tkankowa: marszobiegi (min. 48 h przerwy), stabilizacja fizjo i brak zbiegów przy regule bólu 0–2/10.',
    minWeeks: 2,
    maxWeeks: 6,
    defaultWeeks: 4,
    dayOptions: [2, 3, 4],
    defaultDays: 3,
  },
];

function renderGoalIcon(goalType: PlanGoalType | undefined, className = 'h-3.5 w-3.5') {
  switch (goalType) {
    case 'base':
      return <HeartPulse className={className} />;
    case 'recovery':
      return <BatteryCharging className={className} />;
    case 'detraining':
      return <Coffee className={className} />;
    case 'illness_return':
      return <Thermometer className={className} />;
    case 'injury_return':
      return <Bandage className={className} />;
    default:
      return <Flag className={className} />;
  }
}

function getGoalBadgeClasses(goalType: PlanGoalType | undefined): string {
  switch (goalType) {
    case 'base':
      return 'bg-sky-500/15 text-sky-600 dark:text-sky-400';
    case 'recovery':
      return 'bg-teal-500/15 text-teal-600 dark:text-teal-400';
    case 'detraining':
      return 'bg-amber-500/15 text-amber-600 dark:text-amber-400';
    case 'illness_return':
      return 'bg-rose-500/15 text-rose-600 dark:text-rose-400';
    case 'injury_return':
      return 'bg-orange-500/15 text-orange-600 dark:text-orange-400';
    default:
      return 'bg-[var(--accent-soft)] text-[var(--accent)]';
  }
}

function getGoalLabel(goalType: PlanGoalType | undefined): string {
  const found = PLAN_GOAL_OPTIONS.find((g) => g.id === goalType);
  return found ? found.shortLabel : 'Start';
}

function getSurfaceLabel(surface: PlanSurface, short = false): string {
  if (surface === 'trail') return short ? 'Trail' : 'Trail (Teren / Góry)';
  if (surface === 'mixed') return short ? 'Mieszany' : 'Teren mieszany';
  return short ? 'Asfalt' : 'Biegi uliczne (Asfalt)';
}

function getSurfaceBadgeClasses(surface: PlanSurface): string {
  if (surface === 'trail') return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400';
  if (surface === 'mixed') return 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400';
  return 'bg-[var(--accent-soft)] text-[var(--accent)]';
}

function renderSurfaceIcon(surface: PlanSurface, className = 'h-3 w-3') {
  if (surface === 'trail') return <Mountain className={className} />;
  if (surface === 'mixed') return <Compass className={className} />;
  return <Route className={className} />;
}

interface TrainingPlansSectionProps {
  plans: LocalTrainingPlan[];
  profile: RunnerProfile;
  runs: RunnerRun[];
  records: RunnerRecords;
  runalyze: RunalyzeMetrics;
  onCreatePlan: (plan: Omit<LocalTrainingPlan, 'id' | 'createdAt'>) => string;
  onToggleWorkout: (planId: string, weekNumber: number, workoutId: string) => void;
  onMoveWorkout?: (planId: string, weekNumber: number, workoutId: string, targetDate: string) => void;
  onShiftStartDate?: (planId: string, newStartDate: string) => void;
  onDeletePlan: (id: string) => void;
  onSavePlanToNotes?: (formattedPlan: string) => void;
}

function formatPlanTextForNotes(plan: LocalTrainingPlan, activeWeekNum: number): string {
  const normalizedPlan = ensurePlanCalendarDates(plan);
  const week = normalizedPlan.weeks.find((w) => w.weekNumber === activeWeekNum) || normalizedPlan.weeks[0];
  const goalPrefix =
    normalizedPlan.goalType && normalizedPlan.goalType !== 'race' ? `${getGoalLabel(normalizedPlan.goalType)} · ` : '';
  const meta = `${goalPrefix}${getSurfaceLabel(normalizedPlan.surface, true)} · ${normalizedPlan.distanceLabel} · ${normalizedPlan.weeksCount} tyg.`;
  const lines: string[] = [
    `[Plan treningowy · ${meta}] ${normalizedPlan.targetTimeStr} (${normalizedPlan.targetPaceLabel})`,
    normalizedPlan.assessmentSummary,
  ];
  if (week) {
    const rangeStr =
      week.startDate && week.endDate
        ? ` · ${formatShortPlDate(week.startDate)}–${formatShortPlDate(week.endDate)}`
        : '';
    lines.push(
      `Tydzień ${week.weekNumber} (${week.phaseName}${rangeStr}) · ${week.totalKm} km${
        week.totalElevM ? ` · +${week.totalElevM} m` : ''
      }`
    );
    for (const wo of week.workouts) {
      const dateStr = wo.date ? ` (${formatShortPlDate(wo.date)})` : '';
      lines.push(
        `  ${wo.completed ? '[x]' : '[ ]'} ${wo.dayLabel}${dateStr}: ${wo.title}${
          wo.targetKm ? ` (${wo.targetKm} km)` : ''
        } — ${wo.detail}`
      );
    }
  }
  return lines.filter(Boolean).join('\n');
}

export function TrainingPlansSection({
  plans,
  profile,
  runs,
  records,
  runalyze,
  onCreatePlan,
  onToggleWorkout,
  onMoveWorkout,
  onShiftStartDate,
  onDeletePlan,
  onSavePlanToNotes,
}: TrainingPlansSectionProps) {
  const [builderOpen, setBuilderOpen] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string>(() => plans[0]?.id || '');
  const [activeWeekNum, setActiveWeekNum] = useState<number>(1);
  const [savedNoteToast, setSavedNoteToast] = useState(false);
  const [movingWorkoutId, setMovingWorkoutId] = useState<string | null>(null);
  const [editingStartPlanId, setEditingStartPlanId] = useState<string | null>(null);

  // Builder form state
  const [goalType, setGoalType] = useState<PlanGoalType>('race');
  const [surface, setSurface] = useState<PlanSurface>('road');
  const [startDate, setStartDate] = useState<string>(() => formatIsoDateLocal(new Date()));
  const [distancePreset, setDistancePreset] = useState<DistancePreset>('10k');
  const [customKm, setCustomKm] = useState<string>('25');
  const [weeksCount, setWeeksCount] = useState<number>(8);
  const [daysPerWeek, setDaysPerWeek] = useState<number>(4);
  const [targetTimeStr, setTargetTimeStr] = useState<string>('');
  const [targetElevStr, setTargetElevStr] = useState<string>('900');

  const activeGoalMeta = useMemo(
    () => PLAN_GOAL_OPTIONS.find((g) => g.id === goalType) || PLAN_GOAL_OPTIONS[0],
    [goalType]
  );

  const handleSelectGoalType = (nextGoal: PlanGoalType) => {
    setGoalType(nextGoal);
    const meta = PLAN_GOAL_OPTIONS.find((g) => g.id === nextGoal) || PLAN_GOAL_OPTIONS[0];
    setWeeksCount(meta.defaultWeeks);
    setDaysPerWeek((prev) => (meta.dayOptions.includes(prev) ? prev : meta.defaultDays));
  };

  useEffect(() => {
    if (plans.length === 0) {
      setSelectedPlanId('');
      return;
    }
    if (!plans.some((p) => p.id === selectedPlanId)) {
      setSelectedPlanId(plans[0].id);
      setActiveWeekNum(1);
    }
  }, [plans, selectedPlanId]);

  const activePlan = useMemo(() => {
    const raw = plans.find((p) => p.id === selectedPlanId) || plans[0] || null;
    return raw ? ensurePlanCalendarDates(raw) : null;
  }, [plans, selectedPlanId]);

  const activeWeek = useMemo(() => {
    if (!activePlan) return null;
    return activePlan.weeks.find((w) => w.weekNumber === activeWeekNum) || activePlan.weeks[0] || null;
  }, [activePlan, activeWeekNum]);

  const progressStats = useMemo(() => {
    if (!activePlan) return { done: 0, total: 0, pct: 0 };
    let total = 0;
    let done = 0;
    for (const w of activePlan.weeks) {
      for (const wo of w.workouts) {
        total += 1;
        if (wo.completed) done += 1;
      }
    }
    return { done, total, pct: total > 0 ? Math.round((done / total) * 100) : 0 };
  }, [activePlan]);

  const handleGenerateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let distKm = 10;
    let distLabel = '10 km';
    if (goalType === 'race') {
      if (distancePreset === 'custom') {
        const parsed = parseFloat(customKm.replace(',', '.'));
        distKm = Number.isFinite(parsed) && parsed >= 3 ? Math.min(300, parsed) : 25;
        distLabel = `${distKm} km`;
      } else {
        const found = DISTANCE_PRESETS.find((p) => p.id === distancePreset) || DISTANCE_PRESETS[1];
        distKm = found.km;
        distLabel = found.label;
      }
    }

    const parsedElev = parseInt(targetElevStr, 10);
    const planPayload = generateLocalTrainingPlan(
      {
        goalType,
        surface,
        startDate,
        distanceKm: distKm,
        distanceLabel: distLabel,
        weeksCount,
        daysPerWeek,
        targetTimeStr: goalType === 'race' ? targetTimeStr.trim() : undefined,
        targetElevationM:
          goalType === 'race' &&
          (surface === 'trail' || surface === 'mixed') &&
          Number.isFinite(parsedElev) &&
          parsedElev > 0
            ? parsedElev
            : null,
      },
      profile,
      runs,
      records,
      runalyze
    );

    const newId = onCreatePlan(planPayload);
    setSelectedPlanId(newId);
    setActiveWeekNum(1);
    setMovingWorkoutId(null);
    setEditingStartPlanId(null);
    setBuilderOpen(false);
  };

  const todayIso = formatIsoDateLocal(new Date());
  const nextMondayIso = getUpcomingIsoForWeekday(1, todayIso);
  const nextSaturdayIso = getUpcomingIsoForWeekday(6, todayIso);

  const handleMoveWorkoutTarget = (weekNumber: number, workoutId: string, targetDate: string) => {
    if (!activePlan || !onMoveWorkout || !targetDate) return;
    const planStart = activePlan.startDate || todayIso;
    const rawWeek = Math.floor(diffDaysIso(planStart, targetDate) / 7) + 1;
    const targetWeekNumber = Math.max(1, Math.min(activePlan.weeks.length, rawWeek));
    onMoveWorkout(activePlan.id, weekNumber, workoutId, targetDate);
    if (targetWeekNumber !== weekNumber) {
      setActiveWeekNum(targetWeekNumber);
    }
  };

  return (
    <section id="training-plans-section" className="meteo-card panel-enter p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <ClipboardList className="h-4 w-4 text-[var(--accent)]" />
            Plany treningowe
            {plans.length > 0 && (
              <span className="font-mono-num rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-xs font-bold text-[var(--accent)]">
                {plans.length}
              </span>
            )}
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            Lokalny kreator planów startowych, bazy, regeneracji, roztrenowania oraz powrotów po chorobie lub kontuzji
          </p>
        </div>

        <button
          type="button"
          onClick={() => setBuilderOpen((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            builderOpen
              ? 'border border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-primary)]'
              : 'bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]'
          }`}
        >
          {builderOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {builderOpen ? 'Zamknij kreator' : 'Nowy plan'}
        </button>
      </div>

      {/* Local Training Plan Builder */}
      {builderOpen && (
        <form
          onSubmit={handleGenerateSubmit}
          className="mb-4 rounded-xl border border-[var(--accent)]/35 bg-[var(--surface-muted)] p-4"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
              <CalendarRange className="h-3.5 w-3.5 text-[var(--accent)]" />
              Parametry nowego planu treningowego
            </span>

            <div className="inline-flex flex-wrap rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setSurface('road')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors ${
                  surface === 'road'
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Route className="h-3 w-3" />
                Asfalt
              </button>
              <button
                type="button"
                onClick={() => setSurface('trail')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors ${
                  surface === 'trail'
                    ? 'bg-emerald-600 text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Mountain className="h-3 w-3" />
                Trail
              </button>
              <button
                type="button"
                onClick={() => setSurface('mixed')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors ${
                  surface === 'mixed'
                    ? 'bg-indigo-600 text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Compass className="h-3 w-3" />
                Teren mieszany
              </button>
            </div>
          </div>

          {/* Goal Type Selector */}
          <div className="mb-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {PLAN_GOAL_OPTIONS.map((opt) => {
              const isSelected = goalType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectGoalType(opt.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {renderGoalIcon(opt.id, 'h-3.5 w-3.5 shrink-0')}
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <p className="mb-3 text-xs leading-relaxed text-[var(--text-muted)]">{activeGoalMeta.hint}</p>

          {runalyze.tsb <= -12 && (goalType === 'race' || goalType === 'base') && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-500/35 bg-teal-500/10 px-3 py-2 text-xs text-teal-700 dark:text-teal-300">
              <span>
                Aktualny bilans zmęczenia <strong>TSB: {runalyze.tsb}</strong> wskazuje na kumulację obciążeń — rozważ
                krótki blok regeneracyjny przed mocnym cyklem.
              </span>
              <button
                type="button"
                onClick={() => handleSelectGoalType('recovery')}
                className="rounded-md bg-teal-600 px-2 py-0.5 font-semibold text-white hover:bg-teal-700"
              >
                Przełącz na Regenerację
              </button>
            </div>
          )}

          {/* Distance quick presets (only for Race mode) */}
          {goalType === 'race' && (
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              {DISTANCE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setDistancePreset(preset.id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    distancePreset === preset.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {goalType === 'race' && distancePreset === 'custom' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Dystans (km)</label>
                <input
                  type="number"
                  min={3}
                  max={300}
                  step="0.1"
                  value={customKm}
                  onChange={(e) => setCustomKm(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                {goalType === 'race' ? 'Okres przygotowań (tyg.)' : 'Czas trwania (tyg.)'}
              </label>
              <input
                type="number"
                min={activeGoalMeta.minWeeks}
                max={activeGoalMeta.maxWeeks}
                value={weeksCount}
                onChange={(e) =>
                  setWeeksCount(
                    Math.max(
                      activeGoalMeta.minWeeks,
                      Math.min(activeGoalMeta.maxWeeks, Number(e.target.value) || activeGoalMeta.defaultWeeks)
                    )
                  )
                }
                className="font-mono-num w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            {goalType === 'race' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                  Docelowy czas (opcjonalnie)
                </label>
                <input
                  type="text"
                  value={targetTimeStr}
                  onChange={(e) => setTargetTimeStr(e.target.value)}
                  placeholder={distancePreset === '5k' ? 'np. 22:00' : distancePreset === '10k' ? 'np. 46:00' : 'np. 1:45:00'}
                  className="font-mono-num w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] placeholder:font-sans placeholder:font-normal placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                {goalType === 'detraining' ? 'Sesje aktywności / tydz.' : 'Dni treningowe / tydz.'}
              </label>
              <select
                value={daysPerWeek}
                onChange={(e) => setDaysPerWeek(Number(e.target.value) || activeGoalMeta.defaultDays)}
                className="font-mono-num w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              >
                {activeGoalMeta.dayOptions.map((d) => (
                  <option key={d} value={d}>
                    {d} dni
                  </option>
                ))}
              </select>
            </div>

            {goalType === 'race' && (surface === 'trail' || surface === 'mixed') && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                  Przewyższenie trasy (+m)
                </label>
                <input
                  type="number"
                  min={0}
                  max={15000}
                  step={50}
                  value={targetElevStr}
                  onChange={(e) => setTargetElevStr(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Flexible First Day / Plan Start Date */}
          <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Pierwszy dzień planu:
                </span>
                <span className="font-mono-num text-xs font-bold text-[var(--accent)]">
                  {getPolishWeekdayName(startDate)}, {formatShortPlDate(startDate)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStartDate(todayIso)}
                  className={`rounded-md border px-2 py-0.5 text-xs font-semibold transition-colors ${
                    startDate === todayIso
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Dziś
                </button>
                <button
                  type="button"
                  onClick={() => setStartDate(nextMondayIso)}
                  className={`rounded-md border px-2 py-0.5 text-xs font-semibold transition-colors ${
                    startDate === nextMondayIso
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Poniedziałek ({formatShortPlDate(nextMondayIso)})
                </button>
                <button
                  type="button"
                  onClick={() => setStartDate(nextSaturdayIso)}
                  className={`rounded-md border px-2 py-0.5 text-xs font-semibold transition-colors ${
                    startDate === nextSaturdayIso
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Sobota ({formatShortPlDate(nextSaturdayIso)})
                </button>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    if (e.target.value) setStartDate(e.target.value);
                  }}
                  aria-label="Data rozpoczęcia planu"
                  className="font-mono-num rounded-md border border-[var(--border-strong)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
            <span className="text-xs text-[var(--text-muted)]">
              Wyliczenia używają Twojego tempa Easy ({profile.easyPace}/km), stref HR oraz obciążenia z ostatnich 28 dni.
            </span>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] whitespace-nowrap"
            >
              <CalendarRange className="h-3.5 w-3.5" />
              Wygeneruj plan
            </button>
          </div>
        </form>
      )}

      {/* Empty State vs Active Saved Plan */}
      {plans.length === 0 || !activePlan ? (
        <div className="meteo-subcard flex flex-col items-center justify-center gap-2.5 p-6 text-center">
          <CalendarRange className="h-6 w-6 text-[var(--text-muted)]" />
          <div className="text-sm font-semibold text-[var(--text-primary)]">Brak planów treningowych</div>
          <p className="max-w-md text-xs leading-relaxed text-[var(--text-muted)]">
            Ułóż plan startowy (5 km–maraton / trail), blok budowy bazy tlenowej, tydzień regeneracyjny albo
            roztrenowanie po sezonie — dopasowane do Twoich stref tętna i kilometrażu.
          </p>
          {!builderOpen && (
            <button
              type="button"
              onClick={() => setBuilderOpen(true)}
              className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Utwórz plan treningowy
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          {/* Saved Plans Switcher + Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {plans.map((plan) => {
                const isActive = plan.id === activePlan.id;
                const resolvedGoal = plan.goalType || 'race';
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlanId(plan.id);
                      setActiveWeekNum(1);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      isActive
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {resolvedGoal === 'race' ? (
                      renderSurfaceIcon(
                        plan.surface,
                        `h-3.5 w-3.5 ${
                          plan.surface === 'trail'
                            ? 'text-emerald-500'
                            : plan.surface === 'mixed'
                            ? 'text-indigo-500'
                            : 'text-[var(--accent)]'
                        }`
                      )
                    ) : (
                      renderGoalIcon(resolvedGoal, 'h-3.5 w-3.5 text-[var(--accent)]')
                    )}
                    <span>{plan.distanceLabel}</span>
                    <span className="font-mono-num text-xs opacity-80">· {plan.weeksCount} tyg.</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              {onSavePlanToNotes && (
                <button
                  type="button"
                  onClick={() => {
                    onSavePlanToNotes(formatPlanTextForNotes(activePlan, activeWeek?.weekNumber || 1));
                    setSavedNoteToast(true);
                    window.setTimeout(() => setSavedNoteToast(false), 2500);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                  title="Zapisz bieżący tydzień planu w notatniku"
                >
                  {savedNoteToast ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                      Zapisano w notatniku
                    </>
                  ) : (
                    <>
                      <ClipboardPlus className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Tydzień do notatnika
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => onDeletePlan(activePlan.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-muted)] hover:border-red-500/40 hover:text-red-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Usuń
              </button>
            </div>
          </div>

          {/* Active Plan Header + Overall Progress */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold ${getGoalBadgeClasses(
                    activePlan.goalType
                  )}`}
                >
                  {renderGoalIcon(activePlan.goalType, 'h-3 w-3')}
                  {getGoalLabel(activePlan.goalType)}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold ${getSurfaceBadgeClasses(
                    activePlan.surface
                  )}`}
                >
                  {renderSurfaceIcon(activePlan.surface, 'h-3 w-3')}
                  {getSurfaceLabel(activePlan.surface, true)}
                </span>
                <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                  {activePlan.distanceLabel} · {activePlan.weeksCount} tyg. · {activePlan.daysPerWeek} dni/tydz.
                </span>
                <span className="font-mono-num text-xs text-[var(--text-secondary)]">
                  · {activePlan.targetTimeStr} ({activePlan.targetPaceLabel})
                </span>
                {(activePlan.surface === 'trail' || activePlan.surface === 'mixed') && activePlan.targetElevationM ? (
                  <span className="font-mono-num text-xs text-emerald-600 dark:text-emerald-400">
                    · +{activePlan.targetElevationM} m
                  </span>
                ) : null}
              </div>

              <span className="font-mono-num text-xs font-bold text-[var(--accent)]">
                Postęp: {progressStats.done}/{progressStats.total} ({progressStats.pct}%)
              </span>
            </div>

            {activePlan.startDate && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <CalendarDays className="h-3.5 w-3.5 text-[var(--accent)]" />
                    Start planu:{' '}
                    <strong className="font-mono-num text-[var(--text-primary)]">
                      {getPolishWeekdayName(activePlan.startDate)}, {formatShortPlDate(activePlan.startDate)}
                    </strong>
                  </span>
                  {onShiftStartDate && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingStartPlanId((prev) => (prev === activePlan.id ? null : activePlan.id))
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2 py-0.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      <ArrowLeftRight className="h-3 w-3" />
                      {editingStartPlanId === activePlan.id ? 'Ukryj zmianę startu' : 'Zmień dzień startu'}
                    </button>
                  )}
                </div>
                <span className="text-xs text-[var(--text-muted)]">
                  Kliknij „Przenieś” na wybranym treningu, aby przesunąć go na inny dzień
                </span>
              </div>
            )}

            {editingStartPlanId === activePlan.id && onShiftStartDate && activePlan.startDate && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--accent)]/35 bg-[var(--surface-solid)] px-3 py-2 text-xs">
                <span className="font-medium text-[var(--text-secondary)]">
                  Przesuń początek całego planu (zachowuje status wykonanych treningów):
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onShiftStartDate(activePlan.id, todayIso);
                      setEditingStartPlanId(null);
                    }}
                    className="rounded-md border border-[var(--border-subtle)] px-2 py-0.5 font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    Dziś
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onShiftStartDate(activePlan.id, nextMondayIso);
                      setEditingStartPlanId(null);
                    }}
                    className="rounded-md border border-[var(--border-subtle)] px-2 py-0.5 font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    Pon. ({formatShortPlDate(nextMondayIso)})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onShiftStartDate(activePlan.id, nextSaturdayIso);
                      setEditingStartPlanId(null);
                    }}
                    className="rounded-md border border-[var(--border-subtle)] px-2 py-0.5 font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    Sob. ({formatShortPlDate(nextSaturdayIso)})
                  </button>
                  <input
                    type="date"
                    value={activePlan.startDate}
                    onChange={(e) => {
                      if (e.target.value) {
                        onShiftStartDate(activePlan.id, e.target.value);
                      }
                    }}
                    aria-label="Nowa data rozpoczęcia planu"
                    className="font-mono-num rounded-md border border-[var(--border-strong)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-solid)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                style={{ width: `${progressStats.pct}%` }}
              />
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-2.5">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-bold text-[var(--accent)]">
                  <Activity className="h-3.5 w-3.5" />
                  Ocena celu i gotowości
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{activePlan.assessmentSummary}</p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-2.5">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-bold text-[var(--accent)]">
                  <Shirt className="h-3.5 w-3.5" />
                  Sprzęt i wsparcie regeneracji
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{activePlan.gearAdvice}</p>
              </div>
            </div>
          </div>

          {/* Week Selector Strip */}
          <div className="flex flex-wrap items-center gap-1.5">
            {activePlan.weeks.map((week) => {
              const allDone = week.workouts.length > 0 && week.workouts.every((wo) => wo.completed);
              const isSelected = activeWeek?.weekNumber === week.weekNumber;
              return (
                <button
                  key={week.weekNumber}
                  type="button"
                  onClick={() => {
                    setActiveWeekNum(week.weekNumber);
                    setMovingWorkoutId(null);
                  }}
                  className={`font-mono-num inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : allDone
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {allDone && <Check className="h-3 w-3" />}
                  <span>Tydz. {week.weekNumber}</span>
                  {week.startDate && (
                    <span className="text-xs opacity-80">({formatShortPlDate(week.startDate)})</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Week Workouts with Interactive Checkboxes & Rescheduling */}
          {activeWeek && (
            <div className="meteo-subcard p-3.5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    Tydzień {activeWeek.weekNumber}: {activeWeek.phaseName}
                  </span>
                  {activeWeek.startDate && activeWeek.endDate && (
                    <span className="font-mono-num rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-1.5 py-0.5 text-xs font-semibold text-[var(--text-muted)]">
                      {formatShortPlDate(activeWeek.startDate)} – {formatShortPlDate(activeWeek.endDate)}
                    </span>
                  )}
                  {activeWeek.isRecoveryWeek && (
                    <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-xs font-bold text-sky-600 dark:text-sky-400">
                      Tydzień regeneracyjny
                    </span>
                  )}
                </div>
                <span className="font-mono-num text-xs font-semibold text-[var(--text-secondary)]">
                  Objętość: <strong className="text-[var(--text-primary)]">{activeWeek.totalKm} km</strong>
                  {activeWeek.totalElevM ? ` · +${activeWeek.totalElevM} m` : ''}
                </span>
              </div>

              {activeWeek.workouts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-4 text-center text-xs text-[var(--text-muted)]">
                  Wszystkie jednostki z tego tygodnia zostały przeniesione na inne dni.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {activeWeek.workouts.map((wo) => {
                    const isMoving = movingWorkoutId === wo.id;
                    const woDate = wo.date || activeWeek.startDate || todayIso;
                    return (
                      <div
                        key={wo.id}
                        className={`flex flex-col rounded-xl border p-3 transition-colors ${
                          wo.completed
                            ? 'border-emerald-500/35 bg-emerald-500/10 opacity-90'
                            : isMoving
                            ? 'border-[var(--accent)] bg-[var(--surface-solid)]'
                            : 'border-[var(--border-subtle)] bg-[var(--surface-solid)] hover:border-[var(--accent)]/60'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => onToggleWorkout(activePlan.id, activeWeek.weekNumber, wo.id)}
                            className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                            aria-label={`Oznacz trening ${wo.title} jako ${wo.completed ? 'niewykonany' : 'wykonany'}`}
                          >
                            <span className="mt-0.5 shrink-0">
                              {wo.completed ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                              ) : (
                                <Circle className="h-4 w-4 text-[var(--text-muted)]" />
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span
                                  className={`text-xs font-bold ${
                                    wo.completed ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                                  }`}
                                >
                                  {wo.dayLabel}
                                  {wo.date ? ` (${formatShortPlDate(wo.date)})` : ''} · {wo.title}
                                </span>
                                <span className="font-mono-num rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-xs font-bold text-[var(--accent)]">
                                  {wo.zoneTag}
                                  {wo.targetKm ? ` · ${wo.targetKm} km` : ''}
                                  {wo.targetElevM ? ` · +${wo.targetElevM} m` : ''}
                                </span>
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{wo.detail}</p>
                            </div>
                          </button>

                          {onMoveWorkout && (
                            <button
                              type="button"
                              onClick={() => setMovingWorkoutId((prev) => (prev === wo.id ? null : wo.id))}
                              title="Przenieś trening na inny dzień"
                              className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-1 text-xs font-semibold transition-colors ${
                                isMoving
                                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                                  : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]'
                              }`}
                            >
                              <ArrowLeftRight className="h-3 w-3" />
                              <span className="hidden sm:inline">Przenieś</span>
                            </button>
                          )}
                        </div>

                        {isMoving && onMoveWorkout && (
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border-subtle)] pt-2">
                            <span className="text-xs font-medium text-[var(--text-muted)]">
                              Przenieś na dzień:
                            </span>
                            <div className="flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  handleMoveWorkoutTarget(activeWeek.weekNumber, wo.id, addDaysToIso(woDate, -1))
                                }
                                className="inline-flex items-center gap-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-1.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                                title="Przesuń o 1 dzień wcześniej"
                              >
                                <ChevronLeft className="h-3 w-3" />
                                -1d
                              </button>
                              <input
                                type="date"
                                value={woDate}
                                onChange={(e) => {
                                  if (e.target.value) {
                                    handleMoveWorkoutTarget(activeWeek.weekNumber, wo.id, e.target.value);
                                  }
                                }}
                                aria-label={`Nowa data treningu ${wo.title}`}
                                className="font-mono-num rounded-md border border-[var(--border-strong)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  handleMoveWorkoutTarget(activeWeek.weekNumber, wo.id, addDaysToIso(woDate, 1))
                                }
                                className="inline-flex items-center gap-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-1.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                                title="Przesuń o 1 dzień później"
                              >
                                +1d
                                <ChevronRight className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setMovingWorkoutId(null)}
                                className="ml-0.5 rounded-md p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                aria-label="Zamknij przenoszenie"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
