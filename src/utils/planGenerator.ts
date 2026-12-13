import type {
  LocalTrainingPlan,
  PlanGoalType,
  PlannedWeek,
  PlannedWorkout,
  PlanSurface,
  RunnerProfile,
  RunnerRecords,
  RunnerRun,
} from '../types/meteo';
import {
  calculateTrainingZones,
  getBestEquivalentEffort,
  localDateStr,
  parseRunDate,
  riegelK,
  secondsToTimeString,
  timeStringToSeconds,
} from './runnerMath';
import type { RunalyzeMetrics } from './trainingLoad';

export interface PlanGeneratorInput {
  goalType: PlanGoalType;
  surface: PlanSurface;
  startDate?: string;
  distanceKm?: number;
  distanceLabel?: string;
  weeksCount: number;
  daysPerWeek: number;
  targetTimeStr?: string;
  targetElevationM?: number | null;
}

const WEEKDAY_SCHEDULES: Record<number, string[]> = {
  2: ['Środa', 'Niedziela'],
  3: ['Wtorek', 'Czwartek', 'Niedziela'],
  4: ['Wtorek', 'Czwartek', 'Sobota', 'Niedziela'],
  5: ['Wtorek', 'Środa', 'Piątek', 'Sobota', 'Niedziela'],
  6: ['Poniedziałek', 'Wtorek', 'Środa', 'Piątek', 'Sobota', 'Niedziela'],
};

function roundHalfKm(km: number, minKm = 3): number {
  return Math.max(minKm, Math.round(km * 2) / 2);
}

function estimateRecentWeeklyKm(runs: RunnerRun[]): number {
  const cutoff = Date.now() - 28 * 86400000;
  let sumKm = 0;
  for (const r of runs) {
    const k = Number(r.km) || 0;
    if (k <= 0) continue;
    const d = parseRunDate(r.date);
    if (d && d.getTime() >= cutoff) {
      sumKm += k;
    }
  }
  return sumKm > 0 ? sumKm / 4 : 0;
}

function formatHrRange(zones: ReturnType<typeof calculateTrainingZones>, idx: number): string {
  const z = zones[idx];
  return z ? `${z.hrMin}–${z.hrMax} bpm` : '';
}

function formatPaceOrSec(secPerKm: number): string {
  return `${secondsToTimeString(Math.max(170, Math.round(secPerKm)))}/km`;
}

function sumWeekElevation(workouts: PlannedWorkout[]): number | undefined {
  const sum = workouts.reduce((s, item) => s + (item.targetElevM || 0), 0);
  return sum > 0 ? sum : undefined;
}

const PL_WEEKDAYS = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'] as const;

export function parseIsoDateLocal(iso?: string): Date | null {
  if (!iso) return null;
  const match = String(iso).trim().slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
  return isNaN(d.getTime()) ? null : d;
}

export function formatIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysToIso(iso: string, days: number): string {
  const d = parseIsoDateLocal(iso) || new Date();
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 12, 0, 0, 0);
  return formatIsoDateLocal(next);
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = parseIsoDateLocal(fromIso);
  const b = parseIsoDateLocal(toIso);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function getPolishWeekdayName(iso: string): string {
  const d = parseIsoDateLocal(iso);
  return d ? PL_WEEKDAYS[d.getDay()] : 'Dzień';
}

export function formatShortPlDate(iso?: string): string {
  const d = parseIsoDateLocal(iso);
  if (!d) return '';
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getUpcomingIsoForWeekday(weekdayJs0to6: number, baseIso?: string): string {
  const todayIso = baseIso || localDateStr(new Date());
  const d = parseIsoDateLocal(todayIso) || new Date();
  const diff = (weekdayJs0to6 - d.getDay() + 7) % 7;
  return addDaysToIso(formatIsoDateLocal(d), diff);
}

function getSlotOffsetsForCount(count: number): number[] {
  switch (count) {
    case 1:
      return [0];
    case 2:
      return [0, 4];
    case 3:
      return [0, 2, 5];
    case 4:
      return [0, 2, 4, 6];
    case 5:
      return [0, 1, 3, 4, 6];
    default:
      return Array.from({ length: Math.min(7, Math.max(1, count)) }, (_, idx) =>
        Math.min(6, Math.round((idx * 6) / Math.max(1, count - 1)))
      );
  }
}

function applyPlanStartCalendar<T extends Omit<LocalTrainingPlan, 'id' | 'createdAt'>>(
  plan: T,
  preferredStartDate?: string
): T {
  const validStart = parseIsoDateLocal(preferredStartDate);
  const resolvedStart = validStart ? formatIsoDateLocal(validStart) : localDateStr(new Date());

  const weeks: PlannedWeek[] = plan.weeks.map((week, wIdx) => {
    const weekStart = addDaysToIso(resolvedStart, wIdx * 7);
    const weekEnd = addDaysToIso(weekStart, 6);
    const offsets = getSlotOffsetsForCount(week.workouts.length);
    const workouts: PlannedWorkout[] = week.workouts.map((wo, idx) => {
      const date = addDaysToIso(weekStart, offsets[idx] ?? Math.min(6, idx));
      return {
        ...wo,
        date,
        dayLabel: getPolishWeekdayName(date),
      };
    });
    return {
      ...week,
      startDate: weekStart,
      endDate: weekEnd,
      workouts,
    };
  });

  return {
    ...plan,
    startDate: resolvedStart,
    weeks,
  };
}

export function ensurePlanCalendarDates(plan: LocalTrainingPlan): LocalTrainingPlan {
  const hasAll =
    Boolean(plan.startDate) &&
    plan.weeks.every((w) => Boolean(w.startDate) && w.workouts.every((wo) => Boolean(wo.date)));
  if (hasAll) return plan;

  const fallbackStart =
    parseIsoDateLocal(plan.startDate)?.toISOString().slice(0, 10) ||
    parseIsoDateLocal(plan.createdAt)?.toISOString().slice(0, 10) ||
    localDateStr(new Date());
  const normalizedStart = formatIsoDateLocal(parseIsoDateLocal(fallbackStart) || new Date());

  return {
    ...plan,
    startDate: normalizedStart,
    weeks: plan.weeks.map((w, wIdx) => {
      const weekStart = w.startDate || addDaysToIso(normalizedStart, wIdx * 7);
      const weekEnd = w.endDate || addDaysToIso(weekStart, 6);
      const offsets = getSlotOffsetsForCount(w.workouts.length);
      return {
        ...w,
        startDate: weekStart,
        endDate: weekEnd,
        workouts: w.workouts.map((wo, idx) => {
          const date = wo.date || addDaysToIso(weekStart, offsets[idx] ?? Math.min(6, idx));
          return {
            ...wo,
            date,
            dayLabel: getPolishWeekdayName(date),
          };
        }),
      };
    }),
  };
}

export function shiftPlanStartDate(plan: LocalTrainingPlan, newStartDate: string): LocalTrainingPlan {
  const parsedNew = parseIsoDateLocal(newStartDate);
  if (!parsedNew) return plan;
  const normalizedNew = formatIsoDateLocal(parsedNew);
  const base = ensurePlanCalendarDates(plan);
  const delta = diffDaysIso(base.startDate || normalizedNew, normalizedNew);
  if (delta === 0) return base;

  return {
    ...base,
    startDate: normalizedNew,
    weeks: base.weeks.map((w) => ({
      ...w,
      startDate: w.startDate ? addDaysToIso(w.startDate, delta) : undefined,
      endDate: w.endDate ? addDaysToIso(w.endDate, delta) : undefined,
      workouts: w.workouts.map((wo) => {
        const nextDate = wo.date ? addDaysToIso(wo.date, delta) : normalizedNew;
        return {
          ...wo,
          date: nextDate,
          dayLabel: getPolishWeekdayName(nextDate),
        };
      }),
    })),
  };
}

export function moveWorkoutInPlan(
  plan: LocalTrainingPlan,
  sourceWeekNumber: number,
  workoutId: string,
  targetDate: string
): LocalTrainingPlan {
  const parsedTarget = parseIsoDateLocal(targetDate);
  if (!parsedTarget) return plan;
  const normalizedTargetDate = formatIsoDateLocal(parsedTarget);

  const base = ensurePlanCalendarDates(plan);
  const planStart = base.startDate || localDateStr(new Date());
  const rawWeekIdx = Math.floor(diffDaysIso(planStart, normalizedTargetDate) / 7) + 1;
  const targetWeekNumber = Math.max(1, Math.min(base.weeks.length, rawWeekIdx));

  let movedWorkout: PlannedWorkout | null = null;
  const strippedWeeks = base.weeks.map((w) => {
    if (w.weekNumber !== sourceWeekNumber) return w;
    const remaining: PlannedWorkout[] = [];
    for (const wo of w.workouts) {
      if (wo.id === workoutId && !movedWorkout) {
        movedWorkout = {
          ...wo,
          date: normalizedTargetDate,
          dayLabel: getPolishWeekdayName(normalizedTargetDate),
        };
      } else {
        remaining.push(wo);
      }
    }
    return { ...w, workouts: remaining };
  });

  if (!movedWorkout) return plan;

  const updatedWeeks = strippedWeeks.map((w) => {
    const list =
      w.weekNumber === targetWeekNumber ? [...w.workouts, movedWorkout as PlannedWorkout] : [...w.workouts];
    list.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const totalKm = Math.round(list.reduce((s, item) => s + (item.targetKm || 0), 0) * 10) / 10;
    const totalElevM = sumWeekElevation(list);
    return {
      ...w,
      totalKm,
      totalElevM,
      workouts: list,
    };
  });

  return {
    ...base,
    weeks: updatedWeeks,
  };
}

export function generateLocalTrainingPlan(
  input: PlanGeneratorInput,
  profile: RunnerProfile,
  runs: RunnerRun[],
  records: RunnerRecords,
  runalyze: RunalyzeMetrics
): Omit<LocalTrainingPlan, 'id' | 'createdAt'> {
  const rawPlan = buildRawTrainingPlan(input, profile, runs, records, runalyze);
  return applyPlanStartCalendar(rawPlan, input.startDate);
}

function buildRawTrainingPlan(
  input: PlanGeneratorInput,
  profile: RunnerProfile,
  runs: RunnerRun[],
  records: RunnerRecords,
  runalyze: RunalyzeMetrics
): Omit<LocalTrainingPlan, 'id' | 'createdAt'> {
  const goalType: PlanGoalType = input.goalType || 'race';
  const surface: PlanSurface =
    input.surface === 'trail' ? 'trail' : input.surface === 'mixed' ? 'mixed' : 'road';

  // Reference effort: race result > PB > conservative HR-based VO2max > logged runs (same rule as the runner hub).
  const bestEffort = getBestEquivalentEffort(runs, records, profile, runalyze.vo2maxLow);
  const zones = calculateTrainingZones(profile, bestEffort);
  const easyPaceSec = timeStringToSeconds(profile.easyPace || '05:30') || 330;
  const recentWeekly = estimateRecentWeeklyKm(runs);

  const z1Hr = formatHrRange(zones, 0);
  const z2Hr = formatHrRange(zones, 1);
  const z3Hr = formatHrRange(zones, 2);
  const z4Hr = formatHrRange(zones, 3);
  const z5Hr = formatHrRange(zones, 4);

  const vo2Note = runalyze.effectiveVo2max
    ? ` Aktualne VO2max: ${runalyze.effectiveVo2max.toFixed(1)}, CTL: ${runalyze.ctl}, bilans TSB: ${
        runalyze.tsb > 0 ? `+${runalyze.tsb}` : runalyze.tsb
      }.`
    : '';

  // =========================================================================
  // 1. BUDOWA BAZY TLENOWEJ (Aerobic Base)
  // =========================================================================
  if (goalType === 'base') {
    const safeWeeks = Math.max(4, Math.min(16, Math.round(input.weeksCount || 6)));
    const safeDays = Math.max(3, Math.min(6, Math.round(input.daysPerWeek || 4)));
    const dayNames = WEEKDAY_SCHEDULES[safeDays] || WEEKDAY_SCHEDULES[4];

    const z2PaceSec = easyPaceSec;
    const baseStartKm = roundHalfKm(
      recentWeekly > 10 ? Math.max(safeDays * 5, Math.min(75, recentWeekly)) : safeDays * 6
    );
    const basePeakKm = roundHalfKm(Math.min(Math.max(baseStartKm * 1.35, safeDays * 9.5), baseStartKm + 26));

    const weeks: PlannedWeek[] = [];
    for (let w = 1; w <= safeWeeks; w++) {
      const progress = safeWeeks > 1 ? (w - 1) / (safeWeeks - 1) : 1;
      const isRecoveryWeek = w > 1 && w % 4 === 0 && w < safeWeeks;
      const factor = isRecoveryWeek ? Math.max(0.65, progress * 0.78) : 0.78 + progress * 0.22;
      const targetWeekKm = roundHalfKm(baseStartKm + (basePeakKm - baseStartKm) * Math.min(1, factor));

      const longKm = roundHalfKm(Math.min(24, targetWeekKm * (isRecoveryWeek ? 0.28 : 0.34)), 5);
      const remainingKm = Math.max(safeDays - 1, targetWeekKm - longKm);
      const otherSlots = safeDays - 1;
      const workouts: PlannedWorkout[] = [];
      const isEvenWeek = w % 2 === 0;

      for (let slot = 0; slot < safeDays; slot++) {
        const dayLabel = dayNames[slot] || `Dzień ${slot + 1}`;
        const wId = `w${w}_d${slot + 1}`;
        const isLastSlot = slot === safeDays - 1;

        if (isLastSlot) {
          const isTrailLong = surface === 'trail' || (surface === 'mixed' && isEvenWeek);
          const longElev = isTrailLong
            ? Math.round(longKm * (isRecoveryWeek ? 16 : surface === 'mixed' ? 20 : 28))
            : surface === 'mixed'
            ? Math.round(longKm * 8)
            : undefined;

          workouts.push({
            id: wId,
            dayLabel,
            title:
              surface === 'mixed'
                ? isTrailLong
                  ? 'Długi bieg tlenowy (Trail / Las)'
                  : 'Długi bieg tlenowy (Asfalt / Szuter)'
                : surface === 'trail'
                ? 'Długi bieg tlenowy w terenie'
                : 'Długi bieg tlenowy (Z2)',
            detail: isTrailLong
              ? `Spokojny czas na nogach w terenie w Z2 (${z2Hr}). Budujesz wytrzymałość mięśniową i ekonomię kroku bez wchodzenia w wysokie tętno.`
              : `Równy bieg konwersacyjny w Z2 (${z2Hr}), tempo ok. ${formatPaceOrSec(
                  z2PaceSec
                )} — rozwijaj kapilaryzację i objętość bez pośpiechu.`,
            zoneTag: 'Z2 Long',
            targetKm: longKm,
            targetElevM: longElev,
            completed: false,
          });
          continue;
        }

        const slotKm = roundHalfKm(remainingKm / otherSlots, 3.5);

        if (slot === 0 && !isRecoveryWeek) {
          const reps = Math.min(8, 5 + Math.floor(w / 2));
          if (surface === 'trail' || (surface === 'mixed' && isEvenWeek)) {
            workouts.push({
              id: wId,
              dayLabel,
              title: `${surface === 'mixed' ? 'Trail: ' : ''}Baza terenowa + ${reps}×20 s podbiegów`,
              detail: `${roundHalfKm(slotKm * 0.85)} km spokojnie w Z2 (${z2Hr}), następnie ${reps} krótkich, sprężystych podbiegów po 20 s na pełnym wypoczynku w marszu.`,
              zoneTag: 'Z2 + Siła',
              targetKm: slotKm,
              targetElevM: Math.round(slotKm * 16 + reps * 12),
              completed: false,
            });
          } else {
            workouts.push({
              id: wId,
              dayLabel,
              title: `${surface === 'mixed' ? 'Asfalt: ' : ''}Bieg tlenowy + ${reps}×100 m rytmy`,
              detail: `${roundHalfKm(slotKm * 0.85)} km w Z2 (${formatPaceOrSec(
                z2PaceSec
              )}), na koniec ${reps} luźnych przebieżek 100 m z 60 s przerwą w marszu dla poprawy ekonomii kroku.`,
              zoneTag: 'Z2 + Rytmy',
              targetKm: slotKm,
              completed: false,
            });
          }
          continue;
        }

        if (slot === 2 && !isRecoveryWeek) {
          if (surface === 'trail' || surface === 'mixed') {
            workouts.push({
              id: wId,
              dayLabel,
              title: surface === 'mixed' ? 'Kros tlenowy (szutry / leśne ścieżki)' : 'Kros tlenowy po leśnych ścieżkach',
              detail: `Płynny bieg po miękkim, zróżnicowanym podłożu w Z2/niskim Z3 (${z2Hr}). Skup się na wysokiej kadencji i lekkim kroku.`,
              zoneTag: 'Z2 Kros',
              targetKm: slotKm,
              targetElevM: Math.round(slotKm * (surface === 'mixed' ? 15 : 22)),
              completed: false,
            });
          } else {
            workouts.push({
              id: wId,
              dayLabel,
              title: 'Bieg Easy (Z2) + Core / Stabilizacja',
              detail: `Spokojny bieg w Z2 (${formatPaceOrSec(
                z2PaceSec
              )}, ${z2Hr}), a po biegu 15 min ćwiczeń stabilizacyjnych na biodra, pośladki i korpus.`,
              zoneTag: 'Z2 + Core',
              targetKm: slotKm,
              completed: false,
            });
          }
          continue;
        }

        const mixedSoftTrail = surface === 'mixed' && slot % 2 === 1;
        workouts.push({
          id: wId,
          dayLabel,
          title: isRecoveryWeek
            ? 'Luźny bieg regeneracyjny (Z1/Z2)'
            : surface === 'mixed'
            ? mixedSoftTrail
              ? 'Spokojny bieg teren / park (Z2)'
              : 'Bieg tlenowy po asfalcie (Z2)'
            : 'Bieg tlenowy Easy (Z2)',
          detail:
            surface === 'trail' || mixedSoftTrail
              ? `Swobodny bieg po miękkim podłożu w Z2 (${z2Hr}) — budowanie bazy bez presji na tempo.`
              : `Komfortowy bieg tlenowy w tempie ok. ${formatPaceOrSec(z2PaceSec)} (Z2: ${z2Hr}).`,
          zoneTag: isRecoveryWeek ? 'Z1/Z2 Easy' : 'Z2 Easy',
          targetKm: slotKm,
          targetElevM: surface === 'trail' ? Math.round(slotKm * 12) : mixedSoftTrail ? Math.round(slotKm * 8) : undefined,
          completed: false,
        });
      }

      const totalKm = Math.round(workouts.reduce((s, item) => s + (item.targetKm || 0), 0) * 10) / 10;
      const totalElevM = sumWeekElevation(workouts);

      const phaseName = isRecoveryWeek
        ? 'Tydzień adaptacji i utrwalenia'
        : progress < 0.45
        ? 'Budowa fundamentu tlenowego'
        : 'Rozbudowa objętości i ekonomii biegu';

      weeks.push({
        weekNumber: w,
        phaseName,
        isRecoveryWeek,
        totalKm,
        totalElevM,
        workouts,
      });
    }

    const surfaceSummary =
      surface === 'mixed'
        ? 'łączenie jednostek asfaltowych (ekonomia i rytmy) z biegami w terenie/trailu (siła i odciążenie stawów)'
        : surface === 'trail'
        ? 'trening w terenie z lekkimi podbiegami'
        : 'równy trening tlenowy po asfalcie';

    return {
      goalType: 'base',
      surface,
      distanceKm: basePeakKm,
      distanceLabel: 'Baza tlenowa',
      weeksCount: safeWeeks,
      daysPerWeek: safeDays,
      targetTimeStr: '85–90% tlen (Z1/Z2)',
      targetPaceLabel: `Easy ${formatPaceOrSec(z2PaceSec)}`,
      targetElevationM: null,
      assessmentSummary: `Blok budowania bazy tlenowej (${baseStartKm} → ${basePeakKm} km/tydz.) — ${surfaceSummary}, bez przeciążających interwałów.${vo2Note}`,
      gearAdvice:
        surface === 'mixed'
          ? 'Rotacja dwóch par: wygodne buty asfaltowe na rytmy i równe ścieżki oraz buty trailowe/hybrydowe (gravel) na leśne krosy i dłuższe wybiegania.'
          : surface === 'trail'
          ? 'Wygodne buty trailowe z dobrą amortyzacją na leśne ścieżki oraz lekka kurtka na zmienną pogodę.'
          : 'Komfortowe buty treningowe z pełną amortyzacją (na co dzień) oraz podstawowy zestaw do stabilizacji/rolowania po biegu.',
      weeks,
    };
  }

  // =========================================================================
  // 2. REGENERACJA (Recovery / Deload)
  // =========================================================================
  if (goalType === 'recovery') {
    const safeWeeks = Math.max(1, Math.min(3, Math.round(input.weeksCount || 2)));
    const safeDays = Math.max(2, Math.min(5, Math.round(input.daysPerWeek || 3)));
    const dayNames = WEEKDAY_SCHEDULES[safeDays] || WEEKDAY_SCHEDULES[3];

    const recPaceSec = easyPaceSec + 18;
    const referenceWeekly = recentWeekly > 8 ? recentWeekly : safeDays * 7;

    const weeks: PlannedWeek[] = [];
    for (let w = 1; w <= safeWeeks; w++) {
      const share = w === 1 ? 0.52 : w === 2 ? 0.64 : 0.74;
      const targetWeekKm = roundHalfKm(Math.max(safeDays * 3.5, referenceWeekly * share), safeDays * 3);
      const longKm = roundHalfKm(Math.min(12, targetWeekKm * 0.34), 4);
      const remainingKm = Math.max(safeDays - 1, targetWeekKm - longKm);
      const otherSlots = safeDays - 1;
      const workouts: PlannedWorkout[] = [];

      for (let slot = 0; slot < safeDays; slot++) {
        const dayLabel = dayNames[slot] || `Dzień ${slot + 1}`;
        const wId = `w${w}_d${slot + 1}`;
        const isLastSlot = slot === safeDays - 1;
        const slotKm = roundHalfKm(remainingKm / otherSlots, 3);

        if (isLastSlot) {
          workouts.push({
            id: wId,
            dayLabel,
            title:
              surface === 'mixed'
                ? 'Spokojne wybieganie (park / łagodny szuter)'
                : 'Spokojne wybieganie regeneracyjne',
            detail:
              surface === 'trail' || surface === 'mixed'
                ? `Miękkie ścieżki parkowe lub leśne bez stromych zbiegów w Z1/Z2 (${z1Hr || z2Hr}). Zakończ z zapasem sił.`
                : `Luźny bieg w strefie Z1/Z2 (${z2Hr}), tempo ok. ${formatPaceOrSec(recPaceSec)} lub wolniej — priorytetem jest świeżość.`,
            zoneTag: 'Z1/Z2 Recovery',
            targetKm: longKm,
            targetElevM: surface === 'trail' ? Math.round(longKm * 8) : surface === 'mixed' ? Math.round(longKm * 5) : undefined,
            completed: false,
          });
          continue;
        }

        if (slot === 0 && w === safeWeeks && safeWeeks >= 2) {
          workouts.push({
            id: wId,
            dayLabel,
            title: 'Bieg Z1/Z2 + 4 lekkie przebieżki',
            detail: `Krótki spokojny bieg (${formatPaceOrSec(recPaceSec)}), na koniec 4 bardzo lekkie, 15-sekundowe przyspieszenia po płaskim dla oceny świeżości mięśni.`,
            zoneTag: 'Z2 Rozruch',
            targetKm: slotKm,
            targetElevM: surface === 'trail' ? Math.round(slotKm * 6) : undefined,
            completed: false,
          });
          continue;
        }

        if (slot === 1) {
          workouts.push({
            id: wId,
            dayLabel,
            title: 'Trucht regeneracyjny + rolowanie 15 min',
            detail: `Bardzo spokojny bieg w Z1 (${z1Hr || z2Hr}), po powrocie delikatne rozciąganie łydek, dwugłowych i pośladków.`,
            zoneTag: 'Z1 + Mobilność',
            targetKm: slotKm,
            targetElevM: surface === 'trail' ? Math.round(slotKm * 5) : undefined,
            completed: false,
          });
          continue;
        }

        workouts.push({
          id: wId,
          dayLabel,
          title: 'Trucht tlenowy bez presji tempa',
          detail: `Bieg na samopoczucie w Z1/niskim Z2 (${z2Hr}). Jeśli tętno rośnie powyżej normy, przejdź na chwilę do marszu.`,
          zoneTag: 'Z1/Z2 Easy',
          targetKm: slotKm,
          targetElevM: surface === 'trail' ? Math.round(slotKm * 6) : undefined,
          completed: false,
        });
      }

      const totalKm = Math.round(workouts.reduce((s, item) => s + (item.targetKm || 0), 0) * 10) / 10;
      const totalElevM = sumWeekElevation(workouts);

      weeks.push({
        weekNumber: w,
        phaseName: w === 1 ? 'Głęboka regeneracja i odciążenie' : 'Stopniowy powrót do świeżości',
        isRecoveryWeek: true,
        totalKm,
        totalElevM,
        workouts,
      });
    }

    const fatigueHint =
      runalyze.tsb <= -12
        ? `Wykryto podwyższone zmęczenie (TSB ${runalyze.tsb}) — obcięcie objętości do ~52–65% normy i trening wyłącznie w Z1/Z2 szybko przywróci świeżość.`
        : `Krótki blok odciążający (52–74% typowej objętości) po zawodach lub mocnym cyklu treningowym.`;

    return {
      goalType: 'recovery',
      surface,
      distanceKm: Math.round(referenceWeekly * 0.6),
      distanceLabel: 'Regeneracja',
      weeksCount: safeWeeks,
      daysPerWeek: safeDays,
      targetTimeStr: 'Redukcja zmęczenia',
      targetPaceLabel: `${formatPaceOrSec(recPaceSec)}+ (Z1/Z2)`,
      targetElevationM: null,
      assessmentSummary: `${fatigueHint}${vo2Note}`,
      gearAdvice:
        'Buty o maksymalnej amortyzacji (asfalt lub miękki parkowy szuter), wałek piankowy (foam roller), elektrolity po treningach oraz priorytet snu (min. 7,5–8 h).',
      weeks,
    };
  }

  // =========================================================================
  // 3. ROZTRENOWANIE (Post-season Detraining / Transition)
  // =========================================================================
  if (goalType === 'detraining') {
    const safeWeeks = Math.max(1, Math.min(4, Math.round(input.weeksCount || 3)));
    const safeDays = Math.max(2, Math.min(4, Math.round(input.daysPerWeek || 3)));
    const dayNames = WEEKDAY_SCHEDULES[safeDays] || WEEKDAY_SCHEDULES[3];

    const z1PaceSec = easyPaceSec + 25;
    const referenceWeekly = recentWeekly > 8 ? recentWeekly : safeDays * 6.5;

    const weeks: PlannedWeek[] = [];
    for (let w = 1; w <= safeWeeks; w++) {
      const workouts: PlannedWorkout[] = [];

      for (let slot = 0; slot < safeDays; slot++) {
        const dayLabel = dayNames[slot] || `Dzień ${slot + 1}`;
        const wId = `w${w}_d${slot + 1}`;
        const isLastSlot = slot === safeDays - 1;

        if (w === 1) {
          if (slot === 0) {
            workouts.push({
              id: wId,
              dayLabel,
              title: 'Spacer aktywny + mobilność (bez biegania)',
              detail:
                '35–45 min spokojnego marszu na świeżym powietrzu + 15 min rozciągania i rolowania. Odpoczynek dla stawów i układu nerwowego.',
              zoneTag: 'Z1 Reset',
              completed: false,
            });
          } else if (isLastSlot) {
            workouts.push({
              id: wId,
              dayLabel,
              title: safeWeeks >= 2 ? 'Krótki luźny trucht lub marszobieg' : 'Swobodny trucht regeneracyjny (Z1)',
              detail: `Maksymalnie 20–25 min bardzo lekkiego truchtu w Z1 (${z1Hr || z2Hr}), w pełni rekreacyjnie, bez kontroli tempa.`,
              zoneTag: 'Z1 Trucht',
              targetKm: 3.5,
              targetElevM: surface === 'trail' ? 20 : undefined,
              completed: false,
            });
          } else {
            workouts.push({
              id: wId,
              dayLabel,
              title: 'Aktywność zastępcza: Rower / Basen / Joga',
              detail:
                '30–40 min ruchu bez obciążeń udarowych (lekki rower, pływanie lub joga dla biegaczy) na bardzo niskiej intensywności.',
              zoneTag: 'Cross Z1',
              completed: false,
            });
          }
          continue;
        }

        const progressAfterW1 = safeWeeks > 1 ? (w - 1) / Math.max(1, safeWeeks - 1) : 1;
        const gentleKm = roundHalfKm(
          Math.max(3.5, Math.min(8.5, (referenceWeekly * (0.28 + progressAfterW1 * 0.25)) / Math.max(1, safeDays - 1))),
          3.5
        );

        if (slot === 1 && safeDays >= 3) {
          workouts.push({
            id: wId,
            dayLabel,
            title: 'Trening uzupełniający + stabilizacja',
            detail:
              '35–45 min lekkiego roweru, basenu lub długiego spaceru + 15 min prostych ćwiczeń wzmacniających core i stopy.',
            zoneTag: 'Cross / Core',
            completed: false,
          });
          continue;
        }

        if (isLastSlot) {
          const weekendKm = roundHalfKm(gentleKm * 1.4, 4.5);
          workouts.push({
            id: wId,
            dayLabel,
            title:
              surface === 'trail' || surface === 'mixed'
                ? 'Rekreacyjna przebieżka po lesie / parku'
                : 'Swobodny bieg dla przyjemności (Z1/Z2)',
            detail: `30–45 min biegu w Z1/Z2 (${z2Hr}) bez patrzenia na zegarek. Ciesz się ruchem i wybieraj miękkie ścieżki.`,
            zoneTag: 'Z1/Z2 Luźno',
            targetKm: weekendKm,
            targetElevM: surface === 'trail' ? Math.round(weekendKm * 10) : surface === 'mixed' ? Math.round(weekendKm * 6) : undefined,
            completed: false,
          });
          continue;
        }

        workouts.push({
          id: wId,
          dayLabel,
          title: 'Krótki rozruch biegowy w Z1',
          detail: `Spokojne ${gentleKm} km w tempie ok. ${formatPaceOrSec(z1PaceSec)} lub wolniej (${z1Hr || z2Hr}).`,
          zoneTag: 'Z1 Easy',
          targetKm: gentleKm,
          targetElevM: surface === 'trail' ? Math.round(gentleKm * 6) : undefined,
          completed: false,
        });
      }

      const totalKm = Math.round(workouts.reduce((s, item) => s + (item.targetKm || 0), 0) * 10) / 10;
      const totalElevM = sumWeekElevation(workouts);

      weeks.push({
        weekNumber: w,
        phaseName:
          w === 1
            ? 'Pełne wygaszenie obciążeń po sezonie'
            : w === safeWeeks
            ? 'Łagodne przejście przed bazą tlenową'
            : 'Aktywny odpoczynek i ruch uzupełniający',
        isRecoveryWeek: true,
        totalKm,
        totalElevM,
        workouts,
      });
    }

    return {
      goalType: 'detraining',
      surface,
      distanceKm: Math.round(referenceWeekly * 0.35),
      distanceLabel: 'Roztrenowanie',
      weeksCount: safeWeeks,
      daysPerWeek: safeDays,
      targetTimeStr: 'Reset po sezonie',
      targetPaceLabel: 'Bez limitu tempa (Z1)',
      targetElevationM: null,
      assessmentSummary: `Roztrenowanie po sezonie: w 1. tygodniu niemal całkowite odpuszczenie biegania na rzecz spacerów i mobilności, a następnie łagodny powrót bez akcentów przed kolejną budową bazy.${vo2Note}`,
      gearAdvice:
        'Wygodne buty do chodzenia/regeneracji, mata do mobilności, wałek piankowy oraz opcjonalnie rower lub basen jako odciążenie stawów.',
      weeks,
    };
  }

  // =========================================================================
  // 4. POWRÓT PO CHOROBIE (Return after Illness)
  // =========================================================================
  if (goalType === 'illness_return') {
    const safeWeeks = Math.max(1, Math.min(3, Math.round(input.weeksCount || 2)));
    const safeDays = Math.max(2, Math.min(4, Math.round(input.daysPerWeek || 3)));
    const dayNames = WEEKDAY_SCHEDULES[safeDays] || WEEKDAY_SCHEDULES[3];

    const z1PaceSec = easyPaceSec + 25;
    const referenceWeekly = recentWeekly > 8 ? recentWeekly : safeDays * 6.5;

    const weeks: PlannedWeek[] = [];
    for (let w = 1; w <= safeWeeks; w++) {
      const share = w === 1 ? 0.38 : w === 2 ? 0.56 : 0.72;
      const targetWeekKm = roundHalfKm(Math.max(safeDays * 3, referenceWeekly * share), safeDays * 2.5);
      const longKm = roundHalfKm(Math.min(9, targetWeekKm * 0.36), 3.5);
      const remainingKm = Math.max(safeDays - 1, targetWeekKm - longKm);
      const otherSlots = safeDays - 1;
      const workouts: PlannedWorkout[] = [];

      for (let slot = 0; slot < safeDays; slot++) {
        const dayLabel = dayNames[slot] || `Dzień ${slot + 1}`;
        const wId = `w${w}_d${slot + 1}`;
        const isLastSlot = slot === safeDays - 1;
        const slotKm = roundHalfKm(remainingKm / otherSlots, 3);

        if (w === 1 && slot === 0) {
          workouts.push({
            id: wId,
            dayLabel,
            title: 'Testowy marszobieg kontrolny (Z1)',
            detail: `20–25 min na przemian 4 min lekkiego truchtu i 2 min marszu w Z1 (${
              z1Hr || z2Hr
            }). Jeśli tętno spoczynkowe rano lub wysiłkowe jest podwyższone o >8 bpm, zamień na sam spacer.`,
            zoneTag: 'Z1 Test',
            targetKm: 3,
            completed: false,
          });
          continue;
        }

        if (isLastSlot) {
          workouts.push({
            id: wId,
            dayLabel,
            title: w === 1 ? 'Spokojny bieg tlenowy Z1 (kontrola oddechu)' : 'Spokojne wybieganie Z1/Z2',
            detail:
              w === 1
                ? `Krótki, równy bieg w Z1 (${z1Hr || z2Hr}), tempo ok. ${formatPaceOrSec(
                    z1PaceSec
                  )} — oddychaj swobodnie przez nos/usta bez zadyszki.`
                : `Spokojny bieg w Z1/niskim Z2 (${z2Hr}) po równej trasie (${
                    surface === 'trail' ? 'miękkie ścieżki bez dużych przewyższeń' : 'płaska nawierzchnia'
                  }).`,
            zoneTag: w === 1 ? 'Z1 Oddech' : 'Z1/Z2 Easy',
            targetKm: longKm,
            targetElevM: surface === 'trail' ? Math.round(longKm * 5) : undefined,
            completed: false,
          });
          continue;
        }

        if (w === safeWeeks && safeWeeks >= 2 && slot === 0) {
          workouts.push({
            id: wId,
            dayLabel,
            title: 'Bieg Z1/Z2 + 3 lekkie przebieżki (opcjonalnie)',
            detail: `Spokojny bieg w Z2 (${z2Hr}). Tylko przy 100% komforcie oddechowym i normalnym tętnie dorzuć 3 luźne przyspieszenia po 12–15 s na pełnym wypoczynku.`,
            zoneTag: 'Z2 Rozruch',
            targetKm: slotKm,
            completed: false,
          });
          continue;
        }

        workouts.push({
          id: wId,
          dayLabel,
          title: 'Luźny trucht w Z1 (bez akcentów)',
          detail: `Bardzo spokojny bieg w Z1 (${z1Hr || z2Hr}), tempo ok. ${formatPaceOrSec(
            z1PaceSec
          )}. Daj układowi odpornościowemu i krążeniowemu czas na pełną adaptację.`,
          zoneTag: 'Z1 Easy',
          targetKm: slotKm,
          completed: false,
        });
      }

      const totalKm = Math.round(workouts.reduce((s, item) => s + (item.targetKm || 0), 0) * 10) / 10;
      const totalElevM = sumWeekElevation(workouts);

      weeks.push({
        weekNumber: w,
        phaseName:
          w === 1
            ? 'Tydzień kontrolny: adaptacja krążeniowo-oddechowa'
            : w === safeWeeks
            ? 'Stabilizacja tętna i powrót do bazy'
            : 'Stopniowe wydłużanie wysiłku tlenowego',
        isRecoveryWeek: true,
        totalKm,
        totalElevM,
        workouts,
      });
    }

    return {
      goalType: 'illness_return',
      surface,
      distanceKm: Math.round(referenceWeekly * 0.55),
      distanceLabel: 'Powrót po chorobie',
      weeksCount: safeWeeks,
      daysPerWeek: safeDays,
      targetTimeStr: 'Kontrola HR i oddechu',
      targetPaceLabel: `${formatPaceOrSec(z1PaceSec)}+ (Z1)`,
      targetElevationM: null,
      assessmentSummary: `Bezpieczny powrót po infekcji (start od ~38% objętości). Rano przed biegiem sprawdzaj tętno spoczynkowe (Twoja baza: ${
        profile.hrRest || 55
      } bpm) i trzymaj się strefy Z1/niskie Z2 bez wychodzenia w chłód bez osłony dróg oddechowych.${vo2Note}`,
      gearAdvice:
        'Oddychająca warstwa termoaktywna, komin/buff na szyję i drogi oddechowe w chłodne dni, wygodne buty amortyzowane oraz nawodnienie z elektrolitami.',
      weeks,
    };
  }

  // =========================================================================
  // 5. POWRÓT PO KONTUZJI (Return from Injury — Run/Walk + Tissue Load)
  // =========================================================================
  if (goalType === 'injury_return') {
    const safeWeeks = Math.max(2, Math.min(6, Math.round(input.weeksCount || 4)));
    const safeDays = Math.max(2, Math.min(4, Math.round(input.daysPerWeek || 3)));
    const dayNames = WEEKDAY_SCHEDULES[safeDays] || WEEKDAY_SCHEDULES[3];

    const z1PaceSec = easyPaceSec + 25;
    const weeks: PlannedWeek[] = [];

    for (let w = 1; w <= safeWeeks; w++) {
      const workouts: PlannedWorkout[] = [];

      for (let slot = 0; slot < safeDays; slot++) {
        const dayLabel = dayNames[slot] || `Dzień ${slot + 1}`;
        const wId = `w${w}_d${slot + 1}`;
        const isLastSlot = slot === safeDays - 1;

        // Dedicate middle slot (when >= 3 days) to physio/strength without impact
        if (slot === 1 && safeDays >= 3) {
          workouts.push({
            id: wId,
            dayLabel,
            title: 'Stabilizacja + wzmacnianie (łydki, biodra, stopy)',
            detail:
              '25–30 min ćwiczeń bez uderzeń: wspięcia na palce (ekscentryka), odwodzenie bioder z gumą, równowaga na jednej nodze i core. Przerwij, jeśli ból przekracza 2/10.',
            zoneTag: 'Fizjo / Core',
            completed: false,
          });
          continue;
        }

        if (w === 1) {
          const reps = isLastSlot ? 6 : 5;
          const approxKm = isLastSlot ? 3.5 : 3;
          workouts.push({
            id: wId,
            dayLabel,
            title: `Marszobieg ${reps} × (2 min trucht / 2 min marsz)`,
            detail: `Płaska, miękka i równa nawierzchnia (szuter / park / bieżnia). Bardzo luźny trucht w Z1 (${
              z1Hr || z2Hr
            }). Zachowaj min. 48 h przerwy przed kolejnym biegiem; ból maks. 0–2/10.`,
            zoneTag: 'Marszobieg',
            targetKm: approxKm,
            completed: false,
          });
          continue;
        }

        if (w === 2) {
          const runMin = isLastSlot ? 6 : 4;
          const reps = 4;
          const approxKm = isLastSlot ? 4.5 : 4;
          workouts.push({
            id: wId,
            dayLabel,
            title: `Marszobieg ${reps} × (${runMin} min trucht / 90 s marsz)`,
            detail: `Kontynuuj po płaskim i miękkim podłożu w Z1 (${formatPaceOrSec(
              z1PaceSec
            )}). Jeśli następnego ranka pojawi się sztywność lub kłucie, wróć na tydzień do krótszych odcinków.`,
            zoneTag: 'Marszobieg',
            targetKm: approxKm,
            completed: false,
          });
          continue;
        }

        const progressAfterW2 = safeWeeks > 2 ? (w - 2) / Math.max(1, safeWeeks - 2) : 1;
        const steadyKm = roundHalfKm(
          isLastSlot ? 5 + progressAfterW2 * 3 : 4 + progressAfterW2 * 2,
          4
        );

        if (isLastSlot) {
          workouts.push({
            id: wId,
            dayLabel,
            title:
              w === safeWeeks
                ? 'Spokojny ciągły bieg kontrolny (Z1/Z2)'
                : 'Wydłużony spokojny bieg po płaskim (Z1/Z2)',
            detail: `Ciągły, miękki krok w Z1/Z2 (${z2Hr}) bez ostrych zbiegów i bez przyspieszeń. Skup się na wysokiej kadencji i cichym lądowaniu stopy.`,
            zoneTag: 'Z1/Z2 Płasko',
            targetKm: steadyKm,
            targetElevM: surface === 'trail' ? Math.round(steadyKm * 4) : undefined,
            completed: false,
          });
          continue;
        }

        workouts.push({
          id: wId,
          dayLabel,
          title: 'Spokojny bieg adaptacyjny Z1',
          detail: `Równy bieg w Z1 (${formatPaceOrSec(z1PaceSec)}, ${z1Hr || z2Hr}) na równym podłożu + 10 min rozciągania i rolowania po zakończeniu.`,
          zoneTag: 'Z1 Adaptacja',
          targetKm: steadyKm,
          completed: false,
        });
      }

      const totalKm = Math.round(workouts.reduce((s, item) => s + (item.targetKm || 0), 0) * 10) / 10;
      const totalElevM = sumWeekElevation(workouts);

      weeks.push({
        weekNumber: w,
        phaseName:
          w === 1
            ? 'Marszobiegi: minimalne obciążenie tkankowe'
            : w === 2
            ? 'Progresja odcinków biegowych (co min. 48 h)'
            : w === safeWeeks
            ? 'Płynny bieg ciągły — gotowość do bazy tlenowej'
            : 'Odbudowa tolerancji ścięgien i stawów',
        isRecoveryWeek: w <= 2,
        totalKm,
        totalElevM,
        workouts,
      });
    }

    return {
      goalType: 'injury_return',
      surface,
      distanceKm: 18,
      distanceLabel: 'Powrót po kontuzji',
      weeksCount: safeWeeks,
      daysPerWeek: safeDays,
      targetTimeStr: 'Progresja bez bólu (0–2/10)',
      targetPaceLabel: `${formatPaceOrSec(z1PaceSec)}+ (Z1)`,
      targetElevationM: null,
      assessmentSummary: `Stopniowy powrót po urazie: najpierw marszobiegi i wzmocnienie stabilizacji z przerwami min. 48 h między sesjami biegowymi, bez zbiegów i bez akcentów szybkościowych. Zwiększaj objętość tylko przy braku bólu w trakcie i następnego ranka.${vo2Note}`,
      gearAdvice:
        'Buty z wysoką amortyzacją i dobrą stabilizacją, płaska równa nawierzchnia (unikaj pochyłych poboczy i kamienistych zbiegów), guma oporowa mini-band oraz wałek piankowy.',
      weeks,
    };
  }

  // =========================================================================
  // 6. START / DYSTANS (Race Preparation — Asfalt / Trail / Teren mieszany)
  // =========================================================================
  const safeDist = Math.max(3, Math.min(300, Number(input.distanceKm) || 10));
  const safeDistLabel = input.distanceLabel || `${safeDist} km`;
  const safeWeeks = Math.max(4, Math.min(24, Math.round(input.weeksCount || 8)));
  const safeDays = Math.max(3, Math.min(6, Math.round(input.daysPerWeek || 4)));
  const targetElev =
    (surface === 'trail' || surface === 'mixed') && input.targetElevationM && input.targetElevationM > 0
      ? Math.round(input.targetElevationM)
      : surface === 'trail'
      ? Math.round(safeDist * 35)
      : surface === 'mixed'
      ? Math.round(safeDist * 14)
      : null;

  const predictedSec = Math.round(bestEffort.sec * Math.pow(safeDist / bestEffort.distKm, riegelK(safeDist)));
  const trailTimePenalty = targetElev ? Math.round((targetElev / 100) * 320) : 0;
  const predictedEffectiveSec = predictedSec + trailTimePenalty;

  const parsedTargetSec = input.targetTimeStr?.trim() ? timeStringToSeconds(input.targetTimeStr.trim()) : 0;
  const effectiveGoalSec = parsedTargetSec > 300 ? parsedTargetSec : predictedEffectiveSec;
  const targetPaceSec = Math.round(effectiveGoalSec / safeDist);

  // Reference paces derived from goal / current ability
  const z2PaceSec = Math.max(easyPaceSec - 10, Math.round(targetPaceSec * (safeDist <= 10 ? 1.24 : 1.15)));
  const thresholdPaceSec = Math.max(210, Math.round(predictedSec / bestEffort.distKm) + (safeDist > 15 ? -5 : 8));
  const intervalPaceSec = Math.max(190, thresholdPaceSec - 24);
  const racePaceSec = targetPaceSec;

  // Assessment text grounded in runner metrics
  const deltaRatio = parsedTargetSec > 300 ? parsedTargetSec / Math.max(1, predictedEffectiveSec) : 1;
  let paceVerdict = '';
  if (parsedTargetSec > 300) {
    if (deltaRatio < 0.88) {
      paceVerdict = `Ambitny cel (${secondsToTimeString(parsedTargetSec)} vs prognoza ${secondsToTimeString(
        predictedEffectiveSec
      )}). Wymaga sumiennej realizacji bazy i akcentów bez pomijania regeneracji.`;
    } else if (deltaRatio <= 1.04) {
      paceVerdict = `Bardzo realistyczny cel (${secondsToTimeString(
        parsedTargetSec
      )} — blisko aktualnej prognozy ${secondsToTimeString(predictedEffectiveSec)}).`;
    } else {
      paceVerdict = `Komfortowy cel (${secondsToTimeString(parsedTargetSec)} przy prognozie ${secondsToTimeString(
        predictedEffectiveSec
      )}) — spokojna kontrola tempa zapewni bezpieczny finisz.`;
    }
  } else {
    paceVerdict = `Szacowany czas na bazie Twojej dyspozycji: ok. ${secondsToTimeString(
      predictedEffectiveSec
    )} (${formatPaceOrSec(targetPaceSec)}).`;
  }

  const assessmentSummary = `${paceVerdict}${vo2Note}`;

  const gearAdvice =
    surface === 'mixed'
      ? `Buty hybrydowe (gravel/door-to-trail) lub rotacja dwóch par: asfaltowej na akcenty tempowe i trailowej na leśne wybiegania${
          targetElev && targetElev >= 600 ? ', lekka kamizelka z softflaskiem' : ''
        }.`
      : surface === 'trail'
      ? `Buty trailowe z agresywnym bieżnikiem (4–5 mm), kamizelka biegowa z softflaskami${
          targetElev && targetElev >= 1000 ? ', kije trekkingowe na strome podejścia' : ''
        } oraz lekka wiatrówka na grzbiety.`
      : `Buty asfaltowe treningowe na co dzień${
          safeDist >= 21 ? ' + para z większą amortyzacją lub startowa na długie tempa' : ''
        }, lekkie skarpety techniczne i pas/żel na biegi powyżej 75 min.`;

  // Starting and peak weekly mileage tailored to runner's recent 4-week volume + target distance
  const minSafeStart = Math.max(safeDays * 5, Math.min(safeDist * 1.4, 22));
  const desiredPeak =
    safeDist <= 5
      ? Math.max(28, safeDays * 8)
      : safeDist <= 10
      ? Math.max(36, safeDays * 9.5)
      : safeDist <= 22
      ? Math.max(48, safeDays * 12)
      : Math.max(62, safeDays * 14.5);

  const startWeeklyKm = roundHalfKm(
    recentWeekly > 10 ? Math.max(minSafeStart, Math.min(desiredPeak * 0.8, recentWeekly * 1.05)) : minSafeStart
  );
  const peakWeeklyKm = roundHalfKm(Math.max(startWeeklyKm * 1.28, desiredPeak));

  const dayNames = WEEKDAY_SCHEDULES[safeDays] || WEEKDAY_SCHEDULES[4];
  const weeks: PlannedWeek[] = [];

  for (let w = 1; w <= safeWeeks; w++) {
    const progress = safeWeeks > 1 ? (w - 1) / (safeWeeks - 1) : 1;
    const isTaper = w === safeWeeks || (safeWeeks >= 8 && w === safeWeeks - 1 && safeDist >= 21);
    const isRecoveryWeek = !isTaper && w > 1 && w < safeWeeks && w % 4 === 0;
    const isEvenWeek = w % 2 === 0;

    let phaseName = 'Baza tlenowa i adaptacja';
    if (isTaper) phaseName = 'Tapering i świeżość startowa';
    else if (progress >= 0.62) phaseName = 'Specyfika startowa';
    else if (progress >= 0.3)
      phaseName =
        surface === 'trail'
          ? 'Siła biegowa i przewyższenia'
          : surface === 'mixed'
          ? 'Próg tempowy + siła w terenie'
          : 'Rozbudowa i próg';

    let weekFactor = 0.72 + progress * 0.28;
    if (isRecoveryWeek) weekFactor *= 0.78;
    if (isTaper) weekFactor = w === safeWeeks ? 0.55 : 0.72;

    const targetWeekKm = roundHalfKm(startWeeklyKm + (peakWeeklyKm - startWeeklyKm) * Math.min(1, weekFactor));

    const maxLongCap = safeDist <= 5 ? 14 : safeDist <= 10 ? 18 : safeDist <= 22 ? 24 : 33;
    let longKm = roundHalfKm(Math.min(maxLongCap, targetWeekKm * (safeDist >= 21 ? 0.38 : 0.33)));
    if (w === safeWeeks) {
      longKm = roundHalfKm(safeDist);
    }

    const remainingKm = Math.max(safeDays - 1, targetWeekKm - longKm);
    const otherSlots = safeDays - 1;
    const workouts: PlannedWorkout[] = [];

    for (let slot = 0; slot < safeDays; slot++) {
      const dayLabel = dayNames[slot] || `Dzień ${slot + 1}`;
      const isLastSlot = slot === safeDays - 1;
      const wId = `w${w}_d${slot + 1}`;

      if (isLastSlot) {
        if (w === safeWeeks) {
          workouts.push({
            id: wId,
            dayLabel,
            title: `Start docelowy: ${safeDistLabel}`,
            detail:
              surface === 'trail' || surface === 'mixed'
                ? `Dzień zawodów / testu (${safeDist} km${
                    targetElev ? `, +${targetElev} m` : ''
                  }). Trzymaj równe tętno na początku, na trudniejszych fragmentach skracaj krok, pilnuj nawodnienia.`
                : `Dzień startu (${safeDist} km). Cel tempowy: ok. ${formatPaceOrSec(
                    racePaceSec
                  )} (równy bieg, bez zrywania pierwszego kilometra).`,
            zoneTag: 'START',
            targetKm: safeDist,
            targetElevM: targetElev || undefined,
            completed: false,
          });
        } else {
          const longElev =
            (surface === 'trail' || surface === 'mixed') && targetElev
              ? Math.round(
                  Math.min(
                    targetElev * 0.75,
                    Math.max(surface === 'mixed' ? 100 : 180, (targetElev / safeWeeks) * (1.1 + progress))
                  )
                )
              : undefined;
          const longTitle =
            surface === 'trail'
              ? 'Długie wybieganie w terenie'
              : surface === 'mixed'
              ? isEvenWeek
                ? 'Długie wybieganie (Trail / Szuter)'
                : 'Długie wybieganie (Asfalt / Szuter)'
              : 'Długie wybieganie (Long Run)';
          const longDetail =
            surface === 'trail'
              ? `Czas na nogach w Z2 (${z2Hr}). Ćwicz jedzenie/picie w ruchu, sprawne zbiegi oraz podchodzenie na stromych ściankach.`
              : surface === 'mixed' && isEvenWeek
              ? `Bieg tlenowy po zróżnicowanej nawierzchni w Z2 (${z2Hr}) — budujesz wytrzymałość zarówno pod twarde odcinki, jak i leśne ścieżki.`
              : progress >= 0.6 && safeDist >= 21
              ? `Pierwsze ${roundHalfKm(longKm * 0.7)} km w Z2 (${formatPaceOrSec(
                  z2PaceSec
                )}), ostatnie ${roundHalfKm(longKm * 0.3)} km w tempie startowym (${formatPaceOrSec(racePaceSec)}).`
              : `Spokojny ciągły bieg tlenowy w Z2 (${z2Hr}), tempo ok. ${formatPaceOrSec(z2PaceSec)}.`;

          workouts.push({
            id: wId,
            dayLabel,
            title: longTitle,
            detail: longDetail,
            zoneTag: 'Z2 Long',
            targetKm: longKm,
            targetElevM: longElev,
            completed: false,
          });
        }
        continue;
      }

      const slotKm = roundHalfKm(remainingKm / otherSlots);

      // Slot 1: Speed / Hills quality session
      if (slot === 0 && !isRecoveryWeek && w !== safeWeeks) {
        if (surface === 'trail' || (surface === 'mixed' && isEvenWeek)) {
          const reps = Math.min(10, 5 + Math.floor(w / 2));
          const hillElev = Math.round(reps * (surface === 'mixed' ? 22 : 30));
          workouts.push({
            id: wId,
            dayLabel,
            title: `${surface === 'mixed' ? 'Trail: ' : ''}${
              progress < 0.4 ? 'Siła biegowa: Podbiegi' : 'Podbiegi progowe w terenie'
            }`,
            detail: `Rozgrzewka 15 min Z1/Z2 + ${reps} × 60–90 s żwawego podbiegu w Z4 (${z4Hr}), powrót truchtem + schłodzenie.`,
            zoneTag: 'Z4 Podbiegi',
            targetKm: slotKm,
            targetElevM: hillElev,
            completed: false,
          });
        } else if (progress < 0.35) {
          workouts.push({
            id: wId,
            dayLabel,
            title: `${surface === 'mixed' ? 'Asfalt: ' : ''}Bieg spokojny + Rytmy 6×100 m`,
            detail: `${roundHalfKm(slotKm * 0.85)} km w Z2 (${formatPaceOrSec(
              z2PaceSec
            )}), na koniec 6 żwawych przebieżek 100 m na pełnym wypoczynku.`,
            zoneTag: 'Z2 + Rytmy',
            targetKm: slotKm,
            completed: false,
          });
        } else {
          const reps = safeDist <= 10 ? 6 : 5;
          const repDist = safeDist <= 5 ? '600 m' : '1000 m';
          workouts.push({
            id: wId,
            dayLabel,
            title: `${surface === 'mixed' ? 'Asfalt: ' : ''}Interwały VO2max (${reps} × ${repDist})`,
            detail: `2 km rozgrzewki + ${reps} × ${repDist} w tempie ${formatPaceOrSec(
              intervalPaceSec
            )} (Z5: ${z5Hr}) na przerwie 2–2:30 min truchtu + 1,5 km schłodzenia.`,
            zoneTag: 'Z5 Interwał',
            targetKm: slotKm,
            completed: false,
          });
        }
        continue;
      }

      // Slot 2: Threshold / Fartlek
      if ((slot === 2 || (safeDays === 3 && slot === 1)) && !isRecoveryWeek) {
        if (w === safeWeeks) {
          workouts.push({
            id: wId,
            dayLabel,
            title: 'Rozruch przedstartowy + 4 przebieżki',
            detail: `Krótki luźny trucht w Z1/Z2 (${z2Hr}) + 4 lekkie przyspieszenia po 15 s dla pobudzenia nóg.`,
            zoneTag: 'Z1/Z2 Rozruch',
            targetKm: Math.min(6, slotKm),
            completed: false,
          });
        } else if (surface === 'trail' || (surface === 'mixed' && !isEvenWeek)) {
          workouts.push({
            id: wId,
            dayLabel,
            title: surface === 'mixed' ? 'Fartlek szutrowo-terenowy Z2–Z4' : 'Fartlek terenowy Z2–Z4',
            detail: `Bieg po pofałdowanej ścieżce: co 6–8 min włączaj 2–3 min mocniejszego odcinka w Z3/Z4 (${z3Hr}), pod górę utrzymuj równą kadencję.`,
            zoneTag: 'Z3/Z4 Fartlek',
            targetKm: slotKm,
            targetElevM: targetElev ? Math.round(slotKm * (surface === 'mixed' ? 14 : 25)) : undefined,
            completed: false,
          });
        } else {
          const tempoBlock = roundHalfKm(Math.max(3, slotKm * 0.55));
          workouts.push({
            id: wId,
            dayLabel,
            title: `${surface === 'mixed' ? 'Asfalt: ' : ''}Bieg progowy (${tempoBlock} km)`,
            detail: `2 km rozgrzewki + ${tempoBlock} km ciągłego biegu progowego w tempie ${formatPaceOrSec(
              thresholdPaceSec
            )} (Z4: ${z4Hr}) + 1,5 km schłodzenia.`,
            zoneTag: 'Z4 Próg',
            targetKm: slotKm,
            completed: false,
          });
        }
        continue;
      }

      const mixedTrailEasy = surface === 'mixed' && slot % 2 === 1;
      workouts.push({
        id: wId,
        dayLabel,
        title: isRecoveryWeek
          ? 'Spokojny bieg regeneracyjny'
          : mixedTrailEasy
          ? 'Bieg tlenowy w terenie (Z2)'
          : 'Bieg tlenowy Easy (Z2)',
        detail:
          surface === 'trail' || mixedTrailEasy
            ? `Swobodny bieg w terenie na samopoczucie w Z2 (${z2Hr}) — budowanie bazy bez presji na tempo.`
            : `Komfortowy bieg konwersacyjny w tempie ok. ${formatPaceOrSec(z2PaceSec)} (Z2: ${z2Hr}).`,
        zoneTag: 'Z2 Easy',
        targetKm: slotKm,
        targetElevM: surface === 'trail' ? Math.round(slotKm * 12) : mixedTrailEasy ? Math.round(slotKm * 8) : undefined,
        completed: false,
      });
    }

    const totalKm = Math.round(workouts.reduce((s, item) => s + (item.targetKm || 0), 0) * 10) / 10;
    const totalElevM = sumWeekElevation(workouts);

    weeks.push({
      weekNumber: w,
      phaseName,
      isRecoveryWeek,
      totalKm,
      totalElevM,
      workouts,
    });
  }

  return {
    goalType: 'race',
    surface,
    distanceKm: safeDist,
    distanceLabel: safeDistLabel,
    weeksCount: safeWeeks,
    daysPerWeek: safeDays,
    targetTimeStr: parsedTargetSec > 300 ? secondsToTimeString(parsedTargetSec) : 'Optymalny wynik',
    targetPaceLabel: `${formatPaceOrSec(targetPaceSec)}`,
    targetElevationM: targetElev,
    assessmentSummary,
    gearAdvice,
    weeks,
  };
}
