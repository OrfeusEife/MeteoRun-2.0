import type { RunnerProfile, RunnerRun } from '../types/meteo';
import { localDateStr, parseRunDate, timeStringToSeconds } from './runnerMath';

export interface RunalyzeMetrics {
  effectiveVo2max: number | null;
  marathonShapePct: number;
  atl: number;
  maxAtl: number;
  atlPct: number;
  ctl: number;
  maxCtl: number;
  ctlPct: number;
  tsb: number;
  tsbPct: number;
  acRatio: number;
  acStatus: 'under' | 'optimal' | 'high' | 'none';
  easyTrimpForTsbZero: number;
  easyTrimpAcMin: number;
  easyTrimpAcMax: number;
  monotonyPct: number;
  trainingStrain: number;
  last7TrimpSum: number;
  hasHrRunsCount: number;
  totalRunsWithTrimp: number;
}

export interface RunalyzeTrendPoint {
  dateStr: string;
  shortDate: string;
  atl: number;
  ctl: number;
  tsb: number;
  dayTrimp: number;
  vo2max: number | null;
}

const ALPHA_ATL = 2 / (7 + 1); // 0.25
const ALPHA_CTL = 2 / (42 + 1); // ~0.04651

export function calculateRunTrimp(run: RunnerRun, profile: RunnerProfile): number {
  const km = Number(run.km) || 0;
  if (km <= 0) return 0;

  const hrRest = Math.max(35, Math.min(100, Number(profile.hrRest) || 55));
  const hrMax = Math.max(hrRest + 40, Math.min(225, Number(profile.hrMax) || 185));
  const hrr = hrMax - hrRest;
  const k = profile.gender === 'K' ? 1.67 : 1.92;

  const easyPaceSec = timeStringToSeconds(profile.easyPace || '05:30') || 330;
  const sec = Number(run.sec) > 0 ? Number(run.sec) : Math.round(km * easyPaceSec);
  const durMin = sec / 60;
  if (durMin <= 0) return 0;

  if (run.hrSamples && run.hrSamples.length >= 2) {
    let total = 0;
    for (let i = 1; i < run.hrSamples.length; i++) {
      const prev = run.hrSamples[i - 1];
      const curr = run.hrSamples[i];
      const dtMin = Math.max(0, (curr.sec - prev.sec) / 60);
      if (dtMin <= 0 || dtMin > 15) continue;
      const avgSegHr = (prev.hr + curr.hr) / 2;
      const dHr = Math.max(0.05, Math.min(1.05, (avgSegHr - hrRest) / hrr));
      total += dtMin * dHr * 0.64 * Math.exp(k * dHr);
    }
    if (total > 1) return total;
  }

  let dHr: number;
  if (run.avgHr && run.avgHr > hrRest + 5) {
    dHr = Math.max(0.12, Math.min(1.05, (run.avgHr - hrRest) / hrr));
  } else {
    const baseByType = run.type === 'race' ? 0.88 : run.type === 'tempo' ? 0.79 : 0.64;
    const paceSec = run.paceSec > 0 ? run.paceSec : sec / km;
    const paceAdj = paceSec > 0 ? Math.max(-0.08, Math.min(0.12, (easyPaceSec - paceSec) / 240)) : 0;
    const rpeAdj = run.rpe ? (run.rpe - 5) * 0.025 : 0;
    dHr = Math.max(0.45, Math.min(0.96, baseByType + paceAdj + rpeAdj));
  }

  return durMin * dHr * 0.64 * Math.exp(k * dHr);
}

function estimateSingleRunVo2(run: RunnerRun, hrRest: number, hrMax: number): { vo2: number; hasRealHr: boolean } | null {
  const km = Number(run.km) || 0;
  const sec = Number(run.sec) || 0;
  if (km < 1 || sec <= 60) return null;

  const tMin = sec / 60;
  const v = (km * 1000) / tMin; // m/min
  if (v < 80 || v > 450) return null;

  const vo2Cost = -4.6 + 0.182258 * v + 0.000104 * v * v;
  const hasRealHr = Boolean(run.avgHr && run.avgHr > hrRest + 15 && hrMax > hrRest + 30);

  let pctVo2max: number;
  if (hasRealHr && run.avgHr) {
    const hrPct = Math.max(0.5, Math.min(1.02, run.avgHr / hrMax));
    pctVo2max = Math.max(0.42, Math.min(1.0, (hrPct - 0.37182) / 0.6463));
  } else {
    pctVo2max = Math.max(
      0.5,
      Math.min(1.0, 0.8 + 0.1894393 * Math.exp(-0.012778 * tMin) + 0.2989558 * Math.exp(-0.1932605 * tMin))
    );
  }

  const runVo2 = vo2Cost / pctVo2max;
  if (runVo2 < 20 || runVo2 > 90) return null;
  return { vo2: runVo2, hasRealHr };
}

export function calculateRunalyzeAnalysis(
  runs: RunnerRun[],
  profile: RunnerProfile,
  trendDays = 90
): { metrics: RunalyzeMetrics; trend: RunalyzeTrendPoint[] } {
  const hrRest = Math.max(35, Math.min(100, Number(profile.hrRest) || 55));
  const hrMax = Math.max(hrRest + 40, Math.min(225, Number(profile.hrMax) || 185));

  const today = new Date();
  const todayNoon = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12, 0, 0);
  const todayStr = localDateStr(todayNoon);
  const todayMs = todayNoon.getTime();

  const dailyTrimpMap = new Map<string, number>();
  const dailyVo2Map = new Map<string, { wSum: number; wTot: number }>();

  let earliestMs = todayMs - Math.max(90, trendDays) * 86400000;
  let hasHrRunsCount = 0;
  let totalRunsWithTrimp = 0;

  let vo2WeightedSum = 0;
  let vo2WeightTotal = 0;
  let kmLast42Days = 0;
  let longestRunLast70Days = 0;

  for (const r of runs) {
    const km = Number(r.km) || 0;
    if (km <= 0) continue;

    const rd = parseRunDate(r.date);
    if (!rd) continue;

    const runDateStr = localDateStr(rd);
    const runMs = new Date(rd.getFullYear(), rd.getMonth(), rd.getDate(), 12, 0, 0).getTime();
    if (runMs > todayMs + 86400000) continue;

    const trimp = calculateRunTrimp(r, profile);
    if (trimp > 0) {
      dailyTrimpMap.set(runDateStr, (dailyTrimpMap.get(runDateStr) || 0) + trimp);
      totalRunsWithTrimp++;
      if (r.avgHr && r.avgHr > 30) hasHrRunsCount++;
      if (runMs < earliestMs) earliestMs = runMs;
    }

    const ageDays = Math.max(0, (todayMs - runMs) / 86400000);
    if (ageDays <= 42) kmLast42Days += km;
    if (ageDays <= 70 && km > longestRunLast70Days) longestRunLast70Days = km;

    const vo2Est = estimateSingleRunVo2(r, hrRest, hrMax);
    if (vo2Est) {
      const recencyWeight = Math.exp(-ageDays / 35);
      const qualityWeight = vo2Est.hasRealHr ? 1.5 : r.type === 'race' ? 1.3 : 0.7;
      const w = recencyWeight * qualityWeight;
      vo2WeightedSum += vo2Est.vo2 * w;
      vo2WeightTotal += w;

      const curDay = dailyVo2Map.get(runDateStr) || { wSum: 0, wTot: 0 };
      curDay.wSum += vo2Est.vo2 * qualityWeight;
      curDay.wTot += qualityWeight;
      dailyVo2Map.set(runDateStr, curDay);
    }
  }

  let atl = 0;
  let ctl = 0;
  let maxAtl = 0;
  let maxCtl = 0;
  const last7DailyTrimps: number[] = [];
  const fullSeries: RunalyzeTrendPoint[] = [];

  const startCursor = new Date(earliestMs);
  const cursor = new Date(startCursor.getFullYear(), startCursor.getMonth(), startCursor.getDate(), 12, 0, 0);

  let ewmaVo2: number | null = null;
  while (cursor.getTime() <= todayMs + 1000) {
    const key = localDateStr(cursor);
    const dayTrimp = dailyTrimpMap.get(key) || 0;

    atl = atl * (1 - ALPHA_ATL) + dayTrimp * ALPHA_ATL;
    ctl = ctl * (1 - ALPHA_CTL) + dayTrimp * ALPHA_CTL;

    if (atl > maxAtl) maxAtl = atl;
    if (ctl > maxCtl) maxCtl = ctl;

    const vo2Day = dailyVo2Map.get(key);
    if (vo2Day && vo2Day.wTot > 0) {
      const dayVal = vo2Day.wSum / vo2Day.wTot;
      ewmaVo2 = ewmaVo2 === null ? dayVal : ewmaVo2 * 0.8 + dayVal * 0.2;
    }

    const daysFromToday = Math.round((todayMs - cursor.getTime()) / 86400000);
    if (daysFromToday >= 0 && daysFromToday < 7) {
      last7DailyTrimps.push(dayTrimp);
    }

    if (daysFromToday >= 0 && daysFromToday < trendDays) {
      const dd = String(cursor.getDate()).padStart(2, '0');
      const mm = String(cursor.getMonth() + 1).padStart(2, '0');
      fullSeries.push({
        dateStr: key,
        shortDate: `${dd}.${mm}`,
        atl: Math.round(atl * 10) / 10,
        ctl: Math.round(ctl * 10) / 10,
        tsb: Math.round((ctl - atl) * 10) / 10,
        dayTrimp: Math.round(dayTrimp),
        vo2max: ewmaVo2 !== null ? Math.round(ewmaVo2 * 100) / 100 : null,
      });
    }

    if (key === todayStr) break;
    cursor.setDate(cursor.getDate() + 1);
  }

  while (last7DailyTrimps.length < 7) {
    last7DailyTrimps.unshift(0);
  }

  const atlRounded = Math.round(atl);
  const ctlRounded = Math.round(ctl);
  const maxAtlRounded = Math.round(maxAtl);
  const maxCtlRounded = Math.round(maxCtl);

  const atlPct = maxAtl > 0.5 ? Math.min(100, Math.round((atl / maxAtl) * 100)) : 0;
  const ctlPct = maxCtl > 0.5 ? Math.min(100, Math.round((ctl / maxCtl) * 100)) : 0;

  const tsb = Math.round(ctl - atl);
  const tsbPct = ctl > 0.5 ? Math.round(((ctl - atl) / ctl) * 100) : 0;

  const acRatio = ctl > 0.5 ? Math.round((atl / ctl) * 100) / 100 : 0;
  const acStatus: RunalyzeMetrics['acStatus'] =
    ctl < 1 ? 'none' : acRatio < 0.8 ? 'under' : acRatio <= 1.3 ? 'optimal' : 'high';

  const rawTsbZero = ((1 - ALPHA_CTL) * ctl - (1 - ALPHA_ATL) * atl) / (ALPHA_ATL - ALPHA_CTL);
  const rawAcMin = (0.8 * (1 - ALPHA_CTL) * ctl - (1 - ALPHA_ATL) * atl) / (ALPHA_ATL - 0.8 * ALPHA_CTL);
  const rawAcMax = (1.3 * (1 - ALPHA_CTL) * ctl - (1 - ALPHA_ATL) * atl) / (ALPHA_ATL - 1.3 * ALPHA_CTL);

  const easyTrimpForTsbZero = Math.max(0, Math.round(rawTsbZero));
  const easyTrimpAcMin = Math.max(0, Math.round(rawAcMin));
  const easyTrimpAcMax = Math.max(easyTrimpAcMin, Math.round(rawAcMax));

  const last7TrimpSum = last7DailyTrimps.reduce((s, v) => s + v, 0);
  const avg7 = last7TrimpSum / 7;
  const variance7 = last7DailyTrimps.reduce((s, v) => s + (v - avg7) * (v - avg7), 0) / 7;
  const sd7 = Math.sqrt(variance7);
  const monotonyDec = last7TrimpSum <= 0 ? 0 : sd7 > 0.001 ? Math.min(3, avg7 / sd7) : 2.5;
  const monotonyPct = Math.round(monotonyDec * 100);
  const trainingStrain = Math.round(last7TrimpSum * monotonyDec);

  const effectiveVo2max =
    vo2WeightTotal > 0 ? Math.round((vo2WeightedSum / vo2WeightTotal) * 100) / 100 : null;

  const vo2Ref = effectiveVo2max ?? 45;
  const targetWeeklyKm = Math.max(40, Math.min(110, vo2Ref * 1.4));
  const weeklyKm42Avg = kmLast42Days / 6;
  const mileageFactor = Math.min(1, weeklyKm42Avg / targetWeeklyKm);
  const longRunFactor = Math.min(1, longestRunLast70Days / 32);
  const marathonShapePct =
    kmLast42Days > 0 ? Math.min(100, Math.round((0.67 * mileageFactor + 0.33 * longRunFactor) * 100)) : 0;

  return {
    metrics: {
      effectiveVo2max,
      marathonShapePct,
      atl: atlRounded,
      maxAtl: maxAtlRounded,
      atlPct,
      ctl: ctlRounded,
      maxCtl: maxCtlRounded,
      ctlPct,
      tsb,
      tsbPct,
      acRatio,
      acStatus,
      easyTrimpForTsbZero,
      easyTrimpAcMin,
      easyTrimpAcMax,
      monotonyPct,
      trainingStrain,
      last7TrimpSum: Math.round(last7TrimpSum),
      hasHrRunsCount,
      totalRunsWithTrimp,
    },
    trend: fullSeries,
  };
}

export function calculateRunalyzeMetrics(runs: RunnerRun[], profile: RunnerProfile): RunalyzeMetrics {
  return calculateRunalyzeAnalysis(runs, profile, 90).metrics;
}
