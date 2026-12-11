import type { RunnerProfile, RunnerRun } from '../types/meteo';
import { calculateDefaultHrZones, localDateStr, parseRunDate, timeStringToSeconds } from './runnerMath';

export interface RunalyzeMetrics {
  effectiveVo2max: number | null;
  marathonShapePct: number;
  atl: number;
  maxAtl: number;
  atlPct: number;
  ctl: number;
  maxCtl: number;
  ctlPct: number;
  atlDelta7: number;
  ctlDelta7: number;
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

export type TrainingModelId =
  | 'none'
  | 'base'
  | 'polarized'
  | 'pyramidal'
  | 'sweetspot'
  | 'hiit'
  | 'mixed';

export interface WeeklyTrainingModel {
  id: TrainingModelId;
  label: string;
  description: string;
  lowPct: number;
  modPct: number;
  highPct: number;
  lowMin: number;
  modMin: number;
  highMin: number;
  totalMin: number;
  totalKm: number;
  runsCount: number;
  usesHrData: boolean;
}

export interface TrainingLoadSummary {
  headline: string;
  tone: 'emerald' | 'sky' | 'amber' | 'rose' | 'neutral';
  metricsOverview: string;
  advice: string;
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

  const lastPoint = fullSeries[fullSeries.length - 1];
  const prev7Point = fullSeries[Math.max(0, fullSeries.length - 8)];
  const atlDelta7 = lastPoint && prev7Point ? Math.round(lastPoint.atl - prev7Point.atl) : 0;
  const ctlDelta7 = lastPoint && prev7Point ? Math.round(lastPoint.ctl - prev7Point.ctl) : 0;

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
      atlDelta7,
      ctlDelta7,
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

export function calculateWeeklyTrainingModel(runs: RunnerRun[], profile: RunnerProfile): WeeklyTrainingModel {
  const hrRest = Math.max(35, Math.min(100, Number(profile.hrRest) || 55));
  const hrMax = Math.max(hrRest + 40, Math.min(225, Number(profile.hrMax) || 185));
  const defaultZones = calculateDefaultHrZones(hrRest, hrMax);
  const customList =
    Array.isArray(profile.customHrZones) && profile.customHrZones.length === 5 ? profile.customHrZones : null;

  const z3Zone = customList?.find((z) => z.id === 'Z3') || defaultZones[2];
  const z5Zone = customList?.find((z) => z.id === 'Z5') || defaultZones[4];
  const z3Min = Number.isFinite(z3Zone.hrMin) ? z3Zone.hrMin : defaultZones[2].hrMin;
  const z5Min = Number.isFinite(z5Zone.hrMin) ? z5Zone.hrMin : defaultZones[4].hrMin;

  const easyPaceSec = timeStringToSeconds(profile.easyPace || '05:30') || 330;

  const today = new Date();
  const todayNoon = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12, 0, 0);
  const todayMs = todayNoon.getTime();

  let lowMin = 0;
  let modMin = 0;
  let highMin = 0;
  let totalKm = 0;
  let runsCount = 0;
  let usesHrData = false;

  for (const r of runs) {
    const km = Number(r.km) || 0;
    if (km <= 0) continue;
    const rd = parseRunDate(r.date);
    if (!rd) continue;

    const runMs = new Date(rd.getFullYear(), rd.getMonth(), rd.getDate(), 12, 0, 0).getTime();
    const daysFromToday = Math.round((todayMs - runMs) / 86400000);
    if (daysFromToday < 0 || daysFromToday >= 7) continue;

    runsCount++;
    totalKm += km;

    const sec = Number(r.sec) > 0 ? Number(r.sec) : Math.round(km * easyPaceSec);
    const durMin = Math.max(1, sec / 60);

    if (r.hrSamples && r.hrSamples.length >= 2) {
      let sampleLow = 0;
      let sampleMod = 0;
      let sampleHigh = 0;
      for (let i = 1; i < r.hrSamples.length; i++) {
        const prev = r.hrSamples[i - 1];
        const curr = r.hrSamples[i];
        const dtMin = Math.max(0, (curr.sec - prev.sec) / 60);
        if (dtMin <= 0 || dtMin > 15) continue;
        const hr = (prev.hr + curr.hr) / 2;
        if (hr < z3Min) sampleLow += dtMin;
        else if (hr < z5Min) sampleMod += dtMin;
        else sampleHigh += dtMin;
      }
      const sampleTotal = sampleLow + sampleMod + sampleHigh;
      if (sampleTotal > 1) {
        usesHrData = true;
        lowMin += sampleLow;
        modMin += sampleMod;
        highMin += sampleHigh;
        continue;
      }
    }

    if (r.avgHr && r.avgHr > hrRest + 5) {
      usesHrData = true;
      if (r.avgHr < z3Min) {
        lowMin += durMin;
      } else if (r.avgHr < z5Min) {
        if (r.type === 'tempo') {
          lowMin += durMin * 0.2;
          modMin += durMin * 0.8;
        } else {
          modMin += durMin;
        }
      } else {
        lowMin += durMin * 0.15;
        modMin += durMin * 0.25;
        highMin += durMin * 0.6;
      }
      continue;
    }

    const paceSec = r.paceSec > 0 ? r.paceSec : sec / km;
    if (r.type === 'race') {
      lowMin += durMin * 0.15;
      modMin += durMin * 0.45;
      highMin += durMin * 0.4;
    } else if (r.type === 'tempo') {
      lowMin += durMin * 0.25;
      modMin += durMin * 0.65;
      highMin += durMin * 0.1;
    } else if (paceSec > 0 && paceSec < easyPaceSec * 0.85) {
      lowMin += durMin * 0.35;
      modMin += durMin * 0.55;
      highMin += durMin * 0.1;
    } else if (paceSec > 0 && paceSec < easyPaceSec * 0.93) {
      lowMin += durMin * 0.65;
      modMin += durMin * 0.35;
    } else {
      lowMin += durMin;
    }
  }

  const totalMin = lowMin + modMin + highMin;
  if (runsCount === 0 || totalMin < 1) {
    return {
      id: 'none',
      label: 'Brak aktywności',
      description: 'W ostatnich 7 dniach nie zapisano biegów — spokojny rozruch w Z2 pomoże odbudować rytm.',
      lowPct: 0,
      modPct: 0,
      highPct: 0,
      lowMin: 0,
      modMin: 0,
      highMin: 0,
      totalMin: 0,
      totalKm: 0,
      runsCount: 0,
      usesHrData: false,
    };
  }

  let lowPct = Math.round((lowMin / totalMin) * 100);
  let modPct = Math.round((modMin / totalMin) * 100);
  let highPct = Math.max(0, 100 - lowPct - modPct);
  if (lowPct + modPct > 100) {
    if (lowPct >= modPct) lowPct = 100 - modPct;
    else modPct = 100 - lowPct;
    highPct = 0;
  }

  let id: TrainingModelId = 'mixed';
  let label = 'Mieszany';
  let description =
    'Równomierny podział czasu pomiędzy strefę tlenową, progową oraz odcinki wysokiej intensywności.';

  if (lowPct >= 86 && modPct <= 12 && highPct <= 5) {
    id = 'base';
    label = 'Baza tlenowa (Z1–Z2)';
    description =
      'Zdecydowana przewaga spokojnego biegania tlenowego. Wzmacnia wydolność bazową i przygotowuje aparat ruchu pod większą objętość.';
  } else if (lowPct >= 70 && highPct >= 10 && highPct >= modPct) {
    id = 'polarized';
    label = 'Spolaryzowany (80/20)';
    description =
      'Dużo lekkiego biegania w Z1–Z2 połączone z wyraźnymi bodźcami w Z5 i niewielką strefą środkową — mocny impuls dla VO2max.';
  } else if (lowPct >= 62 && modPct >= 10 && modPct >= highPct) {
    id = 'pyramidal';
    label = 'Piramidalny';
    description =
      'Szeroka baza tlenowa w Z1–Z2, solidna warstwa tempowa w Z3–Z4 oraz mały dodatek szybkości w Z5 — klasyczny, zrównoważony układ.';
  } else if (modPct >= 28 && modPct >= highPct) {
    id = 'sweetspot';
    label = 'Sweet Spot / Progowy';
    description =
      'Duży udział strefy Z3–Z4 (tempo maratońskie i próg). Skutecznie podnosi wytrzymałość tempową, ale kontroluj zmęczenie między akcentami.';
  } else if (highPct >= 22 || modPct + highPct >= 52) {
    id = 'hiit';
    label = 'Wysokiej intensywności (HIIT)';
    description =
      'Duże zagęszczenie szybkich odcinków lub startów w tym tygodniu — zaplanuj 1–2 lekkie rozbiegania regeneracyjne w Z1–Z2.';
  }

  return {
    id,
    label,
    description,
    lowPct,
    modPct,
    highPct,
    lowMin: Math.round(lowMin),
    modMin: Math.round(modMin),
    highMin: Math.round(highMin),
    totalMin: Math.round(totalMin),
    totalKm: Math.round(totalKm * 10) / 10,
    runsCount,
    usesHrData,
  };
}

function formatSigned(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

export function buildTrainingLoadSummary(
  metrics: RunalyzeMetrics,
  weeklyModel: WeeklyTrainingModel
): TrainingLoadSummary {
  const { ctl, atl, tsb, ctlPct, ctlDelta7, atlDelta7, acRatio, acStatus, monotonyPct, easyTrimpAcMin, easyTrimpAcMax } =
    metrics;

  let headline = 'Optymalny balans formy i obciążenia';
  let tone: TrainingLoadSummary['tone'] = 'emerald';

  if (ctl < 5 && atl < 5) {
    headline = 'Budowanie podstawowej regularności';
    tone = 'neutral';
  } else if (acStatus === 'high') {
    headline = 'Uwaga: gwałtowny skok obciążenia (A:C > 1,30)';
    tone = 'rose';
  } else if (tsb < -15) {
    headline = 'Faza dużego obciążenia (TSB mocno ujemne)';
    tone = 'amber';
  } else if (tsb >= 5 && ctl >= 12) {
    headline = 'Świeżość startowa i wysoka gotowość';
    tone = 'emerald';
  } else if (acStatus === 'under') {
    headline = 'Faza regeneracji lub lżejszy tydzień';
    tone = 'sky';
  }

  const ctlTrendText = ctlDelta7 === 0 ? 'bez zmian w 7 dni' : `${formatSigned(ctlDelta7)} w 7 dni`;
  const atlTrendText = atlDelta7 === 0 ? 'bez zmian w 7 dni' : `${formatSigned(atlDelta7)} w 7 dni`;
  const tsbStr = formatSigned(tsb);

  let tsbMeaning = '';
  if (tsb >= 8) {
    tsbMeaning = `Dodatnie TSB (${tsbStr}) oznacza wysoką świeżość — dobry moment na sprawdzian, zawody lub mocny akcent.`;
  } else if (tsb >= 0) {
    tsbMeaning = `Lekko dodatnie TSB (${tsbStr}) daje komfortową świeżość przy zachowaniu rytmu treningowego.`;
  } else if (tsb >= -12) {
    tsbMeaning = `Umiarkowanie ujemne TSB (${tsbStr}) to zdrowa strefa produktywnego budowania wytrzymałości.`;
  } else if (tsb >= -22) {
    tsbMeaning = `Wyraźnie ujemne TSB (${tsbStr}) pokazuje kumulację zmęczenia z ostatnich treningów.`;
  } else {
    tsbMeaning = `Głęboko ujemne TSB (${tsbStr}) sygnalizuje wysokie obciążenie — potrzebujesz lżejszych dni na superkompensację.`;
  }

  const metricsOverview = `Wytrenowanie CTL wynosi ${ctl} (${ctlTrendText}, ${ctlPct}% Twojego szczytu), a zmęczenie z 7 dni ATL to ${atl} (${atlTrendText}). ${tsbMeaning}`;

  let advice = '';
  if (weeklyModel.runsCount === 0) {
    advice = 'Zacznij od 30–45 min spokojnego biegu w strefie Z2, aby łagodnie pobudzić ATL bez przeciążenia.';
  } else if (acStatus === 'high') {
    advice = `Zmęczenie (ATL) urosło zbyt szybko względem bazy CTL (A:C ${acRatio.toFixed(2).replace('.', ',')}). Przez 1–2 dni postaw na odpoczynek lub krótki bieg Z1–Z2 poniżej ${easyTrimpAcMax} TRIMP.`;
  } else if (tsb < -18) {
    advice = `Zaplanuj 1–2 dni lekkiego rozbiegania w okolicach ${easyTrimpAcMin} TRIMP lub dzień wolny, aby TSB wróciło bliżej zakresu -10…0.`;
  } else if (monotonyPct >= 200) {
    advice = `Wysoka monotonia (${monotonyPct}%) oznacza bardzo podobne treningi dzień po dniu — zróżnicuj długość lub tempo jednostek, żeby zmniejszyć ryzyko przeciążeń.`;
  } else if (tsb >= 6 && ctl >= 12) {
    advice = `Świeżość sprzyja mocniejszemu bodźcowi. Jeśli nie startujesz w tym tygodniu, utrzymaj rytm jednostkami w przedziale ${easyTrimpAcMin}–${easyTrimpAcMax} TRIMP.`;
  } else if (acStatus === 'under') {
    advice = `Wskaźnik A:C (${acRatio.toFixed(2).replace('.', ',')}) jest poniżej 0,80 — jeśli nie jesteś w taperingu przed startem, dołóż spokojną jednostkę ${easyTrimpAcMin}–${easyTrimpAcMax} TRIMP w Z2.`;
  } else if (weeklyModel.id === 'sweetspot' || weeklyModel.id === 'hiit') {
    advice = `Tydzień miał sporo mocniejszej pracy (${weeklyModel.modPct + weeklyModel.highPct}% w Z3–Z5). Kolejne 1–2 biegi wykonaj spokojnie w Z2 (${easyTrimpAcMin}–${easyTrimpAcMax} TRIMP), by utrwalić adaptację.`;
  } else {
    advice = `Obciążenie mieści się w bezpiecznym zakresie A:C (0,80–1,30). Kolejna jednostka ok. ${easyTrimpAcMin}–${easyTrimpAcMax} TRIMP pozwoli dalej stabilnie budować CTL.`;
  }

  return {
    headline,
    tone,
    metricsOverview,
    advice,
  };
}

