export interface ConvectiveStormTelemetry {
  loaded: boolean;
  isStormNow: boolean;
  hasWmoStorm24h: boolean;
  hasUnlockedConvection24h: boolean;
  stormProbabilityScore: number;
  currentWmoCode: number | null;
  currentCape: number;
  maxCape24h: number;
  cinAtPeak: number | null;
  liftedIndexBest: number | null;
  maxLpi24h: number | null;
  maxShowers24h: number;
  dewPointNow: number | null;
  windGustsNow: number | null;
  maxGusts24h: number;
  precipNowMm: number;
  nextStormTimeIso: string | null;
  isCapped: boolean;
  isLowCapeDynamic: boolean;
  convectiveRisk: 'high' | 'moderate' | 'low';
  verdictSummary: string;
}

const WMO_THUNDER_CODES = new Set([95, 96, 99]);
const WMO_SHOWER_CODES = new Set([80, 81, 82, 85, 86]);

interface OpenMeteoStormResponse {
  current?: {
    time?: string;
    weather_code?: number;
    cape?: number;
    convective_inhibition?: number;
    lifted_index?: number;
    lightning_potential?: number | null;
    wind_gusts_10m?: number;
    precipitation?: number;
    showers?: number;
    dew_point_2m?: number;
  };
  minutely_15?: {
    time?: string[];
    weather_code?: number[];
    cape?: number[];
    lightning_potential?: (number | null)[];
    precipitation?: number[];
    showers?: number[];
    wind_gusts_10m?: number[];
  };
  hourly?: {
    time?: string[];
    weather_code?: number[];
    cape?: number[];
    convective_inhibition?: number[];
    lifted_index?: number[];
    lightning_potential?: (number | null)[];
    wind_gusts_10m?: number[];
    precipitation?: number[];
    showers?: number[];
    precipitation_probability?: number[];
    dew_point_2m?: number[];
  };
}

interface StepEvalInput {
  timeIso?: string;
  wmoCode: number | null;
  cape: number;
  cin: number | null;
  liftedIndex: number | null;
  lpi: number | null;
  showersMm: number;
  precipMm: number;
  precipProbPct: number | null;
  gustsKmh: number;
  dewPointC: number | null;
  is15MinStep?: boolean;
}

interface StepEvalResult {
  score: number;
  isDirectStorm: boolean;
  isUnlockedStorm: boolean;
  isCappedStep: boolean;
  isLowCapeDynamicStep: boolean;
}

function evaluateConvectiveStep(step: StepEvalInput): StepEvalResult {
  const {
    wmoCode,
    cape,
    cin,
    liftedIndex,
    lpi,
    showersMm,
    precipMm,
    precipProbPct,
    gustsKmh,
    dewPointC,
    is15MinStep = false,
  } = step;

  const isWmoThunder = wmoCode !== null && WMO_THUNDER_CODES.has(wmoCode);
  const isWmoShower = wmoCode !== null && WMO_SHOWER_CODES.has(wmoCode);
  const cinAbs = cin !== null && Number.isFinite(cin) ? Math.abs(cin) : null;
  const effectiveShowers = is15MinStep ? showersMm * 2.5 : showersMm;
  const effectivePrecip = is15MinStep ? precipMm * 2.5 : precipMm;

  if (isWmoThunder) {
    return {
      score: Math.min(100, 88 + (cape >= 400 ? 6 : 0) + (gustsKmh >= 55 ? 6 : 0)),
      isDirectStorm: true,
      isUnlockedStorm: true,
      isCappedStep: false,
      isLowCapeDynamicStep: cape < 350,
    };
  }

  let score = 0;

  // 1. Lightning Potential Index (LPI from ICON-D2 / ICON-EU: direct microphysical graupel/updraft signal)
  if (lpi !== null && Number.isFinite(lpi)) {
    if (lpi >= 20) score += 58;
    else if (lpi >= 10) score += 42;
    else if (lpi >= 4) score += 26;
    else if (lpi >= 1) score += 10;
  }

  // 2. Convective Inhibition (CIN) dampens CAPE energy if capping inversion is present
  let capFactor = 1.0;
  if (cinAbs !== null) {
    if (cinAbs >= 160) capFactor = 0.15;
    else if (cinAbs >= 90) capFactor = 0.4;
    else if (cinAbs >= 45) capFactor = 0.72;
  }

  // 3. CAPE weighted by CIN (never high risk on CAPE alone)
  if (cape >= 1600) score += Math.round(30 * capFactor);
  else if (cape >= 900) score += Math.round(23 * capFactor);
  else if (cape >= 400) score += Math.round(14 * capFactor);
  else if (cape >= 150) score += Math.round(6 * capFactor);

  // 4. Lifted Index (mid-tropospheric buoyancy)
  if (liftedIndex !== null && Number.isFinite(liftedIndex)) {
    if (liftedIndex <= -5) score += 18;
    else if (liftedIndex <= -3) score += 13;
    else if (liftedIndex <= -1) score += 7;
    else if (liftedIndex >= 2) score -= 12;
  }

  // 5. Convective trigger: convective showers / WMO shower codes / convective rainfall
  const hasConvectiveShower = effectiveShowers >= 0.25 || isWmoShower;
  const hasRainTrigger = effectivePrecip >= 0.4 && ((precipProbPct ?? 100) >= 35 || effectiveShowers > 0);

  if (effectiveShowers >= 2.0) score += 30;
  else if (effectiveShowers >= 0.5 || isWmoShower) score += 22;
  else if (effectiveShowers >= 0.15) score += 12;
  else if (hasRainTrigger && (cape >= 250 || (liftedIndex !== null && liftedIndex <= -1))) score += 12;

  // 6. Boundary layer moisture & wind gusts (downdraft / front squall line)
  if (dewPointC !== null && Number.isFinite(dewPointC)) {
    if (dewPointC >= 15 && cape >= 300) score += 6;
    else if (dewPointC < 5 && cape >= 200) score -= 8;
  }

  const hasDynamicSquall =
    gustsKmh >= 60 && (hasConvectiveShower || effectivePrecip >= 0.5 || (lpi !== null && lpi >= 3));
  if (gustsKmh >= 70 && (hasConvectiveShower || effectivePrecip >= 0.4)) score += 22;
  else if (hasDynamicSquall) score += 14;
  else if (gustsKmh >= 50 && hasConvectiveShower) score += 8;

  // Guardrail: CAPE without a convective trigger or under CIN cap cannot produce a high storm alarm
  const hasAnyTrigger =
    hasConvectiveShower ||
    hasRainTrigger ||
    (lpi !== null && lpi >= 4) ||
    hasDynamicSquall;

  const isCappedByCin = cape >= 400 && cinAbs !== null && cinAbs >= 80 && !hasConvectiveShower && (lpi ?? 0) < 5;
  const isDryStableCap = cape >= 400 && !hasAnyTrigger;

  if (!hasAnyTrigger) {
    score = Math.min(score, isCappedByCin ? 24 : 36);
  } else if (isCappedByCin) {
    score = Math.min(score, 44);
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  const isDirectStorm = lpi !== null && lpi >= 12 && (hasConvectiveShower || cape >= 200);
  const isUnlockedStorm =
    score >= 62 &&
    hasAnyTrigger &&
    !isCappedByCin &&
    (cape >= 300 || (lpi !== null && lpi >= 6) || (gustsKmh >= 60 && effectiveShowers >= 0.6));
  const isLowCapeDynamicStep = cape < 350 && (isDirectStorm || isUnlockedStorm || (hasDynamicSquall && score >= 45));

  return {
    score,
    isDirectStorm,
    isUnlockedStorm,
    isCappedStep: (isCappedByCin || isDryStableCap) && !isDirectStorm && !isUnlockedStorm,
    isLowCapeDynamicStep,
  };
}

/**
 * Queries Open-Meteo (DWD ICON / ECMWF best_match) and evaluates multi-factor convective risk:
 * WMO codes, CAPE, Convective Inhibition (CIN), Lifted Index (LI), Lightning Potential Index (LPI),
 * convective showers, wind gusts, and dew point — avoiding blind reliance on CAPE alone.
 */
export async function fetchConvectiveStormTelemetry(
  lat: number,
  lon: number,
  signal?: AbortSignal
): Promise<ConvectiveStormTelemetry | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5500);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=weather_code,cape,convective_inhibition,lifted_index,lightning_potential,wind_gusts_10m,precipitation,showers,dew_point_2m` +
      `&minutely_15=weather_code,cape,lightning_potential,precipitation,showers,wind_gusts_10m` +
      `&hourly=weather_code,cape,convective_inhibition,lifted_index,lightning_potential,wind_gusts_10m,precipitation,showers,precipitation_probability,dew_point_2m` +
      `&forecast_days=2&timezone=auto`;

    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as OpenMeteoStormResponse;

    const nowMs = Date.now();
    const horizonMs = nowMs + 24 * 3600 * 1000;

    const currentWmoCode = typeof data.current?.weather_code === 'number' ? data.current.weather_code : null;
    const currentCape = Math.round(Number(data.current?.cape) || 0);
    const currentCin =
      typeof data.current?.convective_inhibition === 'number'
        ? Math.round(Math.abs(data.current.convective_inhibition))
        : null;
    const currentLi =
      typeof data.current?.lifted_index === 'number' ? Number(data.current.lifted_index) : null;
    const currentLpi =
      typeof data.current?.lightning_potential === 'number' ? Number(data.current.lightning_potential) : null;
    const windGustsNow =
      typeof data.current?.wind_gusts_10m === 'number' ? Math.round(data.current.wind_gusts_10m) : null;
    const precipNowMm = Number(data.current?.precipitation) || 0;
    const showersNowMm = Number(data.current?.showers) || 0;
    const dewPointNow =
      typeof data.current?.dew_point_2m === 'number' ? Math.round(data.current.dew_point_2m * 10) / 10 : null;

    const currentEval = evaluateConvectiveStep({
      timeIso: data.current?.time,
      wmoCode: currentWmoCode,
      cape: currentCape,
      cin: currentCin,
      liftedIndex: currentLi,
      lpi: currentLpi,
      showersMm: showersNowMm,
      precipMm: precipNowMm,
      precipProbPct: null,
      gustsKmh: windGustsNow ?? 0,
      dewPointC: dewPointNow,
    });

    let isStormNow = currentEval.isDirectStorm;
    let hasWmoStorm24h = currentWmoCode !== null && WMO_THUNDER_CODES.has(currentWmoCode);
    let hasUnlockedConvection24h = currentEval.isUnlockedStorm;
    let isLowCapeDynamic = currentEval.isLowCapeDynamicStep;
    let maxScore24h = currentEval.score;
    let maxCape24h = currentCape;
    let cinAtMaxCape: number | null = currentCin;
    let cinAtPeakScore: number | null = currentCin;
    let liftedIndexBest: number | null = currentLi;
    let maxLpi24h: number | null = currentLpi;
    let maxShowers24h = Math.round(showersNowMm * 10) / 10;
    let maxGusts24h = windGustsNow ?? 0;
    let nextStormTimeIso: string | null =
      (currentEval.isDirectStorm || currentEval.isUnlockedStorm) && data.current?.time
        ? data.current.time
        : null;
    let sawCappedHighCape = currentEval.isCappedStep;

    // Build lookup map of hourly CIN / LI / dewPoint / precipProb by YYYY-MM-DDTHH for 15-min enrichment
    const hTimes = data.hourly?.time || [];
    const hCodes = data.hourly?.weather_code || [];
    const hCapes = data.hourly?.cape || [];
    const hCins = data.hourly?.convective_inhibition || [];
    const hLis = data.hourly?.lifted_index || [];
    const hLpis = data.hourly?.lightning_potential || [];
    const hGusts = data.hourly?.wind_gusts_10m || [];
    const hPrecip = data.hourly?.precipitation || [];
    const hShowers = data.hourly?.showers || [];
    const hProb = data.hourly?.precipitation_probability || [];
    const hDew = data.hourly?.dew_point_2m || [];

    const hourlyContextByPrefix = new Map<
      string,
      { cin: number | null; li: number | null; dew: number | null; prob: number | null }
    >();
    for (let i = 0; i < hTimes.length; i++) {
      const prefix = String(hTimes[i] || '').slice(0, 13);
      if (!prefix) continue;
      hourlyContextByPrefix.set(prefix, {
        cin: typeof hCins[i] === 'number' ? Math.round(Math.abs(hCins[i])) : null,
        li: typeof hLis[i] === 'number' ? Number(hLis[i]) : null,
        dew: typeof hDew[i] === 'number' ? Number(hDew[i]) : null,
        prob: typeof hProb[i] === 'number' ? Number(hProb[i]) : null,
      });
    }

    // 1. Inspect 15-minute steps (high-resolution short-term convective forecast)
    const mTimes = data.minutely_15?.time || [];
    const mCodes = data.minutely_15?.weather_code || [];
    const mCapes = data.minutely_15?.cape || [];
    const mLpis = data.minutely_15?.lightning_potential || [];
    const mPrecip = data.minutely_15?.precipitation || [];
    const mShowers = data.minutely_15?.showers || [];
    const mGusts = data.minutely_15?.wind_gusts_10m || [];

    for (let i = 0; i < mTimes.length; i++) {
      const ts = new Date(mTimes[i]).getTime();
      if (!Number.isFinite(ts) || ts < nowMs - 30 * 60 * 1000 || ts > horizonMs) continue;

      const code = typeof mCodes[i] === 'number' ? mCodes[i] : null;
      const cape = Math.round(Number(mCapes[i]) || 0);
      const lpi = typeof mLpis[i] === 'number' ? Number(mLpis[i]) : null;
      const precip = Number(mPrecip[i]) || 0;
      const showers = Number(mShowers[i]) || 0;
      const gust = Math.round(Number(mGusts[i]) || 0);
      const ctx = hourlyContextByPrefix.get(String(mTimes[i]).slice(0, 13));

      if (cape > maxCape24h) {
        maxCape24h = cape;
        if (ctx?.cin !== null && ctx?.cin !== undefined) cinAtMaxCape = ctx.cin;
      }
      if (lpi !== null && (maxLpi24h === null || lpi > maxLpi24h)) maxLpi24h = Math.round(lpi * 10) / 10;
      if (gust > maxGusts24h) maxGusts24h = gust;

      const ev = evaluateConvectiveStep({
        timeIso: mTimes[i],
        wmoCode: code,
        cape,
        cin: ctx?.cin ?? null,
        liftedIndex: ctx?.li ?? null,
        lpi,
        showersMm: showers,
        precipMm: precip,
        precipProbPct: ctx?.prob ?? null,
        gustsKmh: gust,
        dewPointC: ctx?.dew ?? null,
        is15MinStep: true,
      });

      if (ev.score > maxScore24h) {
        maxScore24h = ev.score;
        if (ctx?.cin !== null && ctx?.cin !== undefined) cinAtPeakScore = ctx.cin;
      }
      if (code !== null && WMO_THUNDER_CODES.has(code)) {
        hasWmoStorm24h = true;
        if (Math.abs(ts - nowMs) <= 45 * 60 * 1000) isStormNow = true;
      }
      if (ev.isDirectStorm && Math.abs(ts - nowMs) <= 45 * 60 * 1000) isStormNow = true;
      if (ev.isUnlockedStorm) hasUnlockedConvection24h = true;
      if (ev.isLowCapeDynamicStep) isLowCapeDynamic = true;
      if (ev.isCappedStep) sawCappedHighCape = true;
      if ((ev.isDirectStorm || ev.isUnlockedStorm) && !nextStormTimeIso) {
        nextStormTimeIso = mTimes[i];
      }
    }

    // 2. Inspect hourly steps for next 24h (full thermodynamic context: CAPE, CIN, LI, LPI, showers)
    for (let i = 0; i < hTimes.length; i++) {
      const ts = new Date(hTimes[i]).getTime();
      if (!Number.isFinite(ts) || ts < nowMs - 60 * 60 * 1000 || ts > horizonMs) continue;

      const code = typeof hCodes[i] === 'number' ? hCodes[i] : null;
      const cape = Math.round(Number(hCapes[i]) || 0);
      const cin = typeof hCins[i] === 'number' ? Math.round(Math.abs(hCins[i])) : null;
      const li = typeof hLis[i] === 'number' ? Number(hLis[i]) : null;
      const lpi = typeof hLpis[i] === 'number' ? Number(hLpis[i]) : null;
      const gust = Math.round(Number(hGusts[i]) || 0);
      const precip = Number(hPrecip[i]) || 0;
      const showers = Number(hShowers[i]) || 0;
      const prob = typeof hProb[i] === 'number' ? Number(hProb[i]) : null;
      const dew = typeof hDew[i] === 'number' ? Number(hDew[i]) : null;

      if (cape > maxCape24h) {
        maxCape24h = cape;
        cinAtMaxCape = cin;
      }
      if (li !== null && (liftedIndexBest === null || li < liftedIndexBest)) {
        liftedIndexBest = Math.round(li * 10) / 10;
      }
      if (lpi !== null && (maxLpi24h === null || lpi > maxLpi24h)) {
        maxLpi24h = Math.round(lpi * 10) / 10;
      }
      if (showers > maxShowers24h) maxShowers24h = Math.round(showers * 10) / 10;
      if (gust > maxGusts24h) maxGusts24h = gust;

      const ev = evaluateConvectiveStep({
        timeIso: hTimes[i],
        wmoCode: code,
        cape,
        cin,
        liftedIndex: li,
        lpi,
        showersMm: showers,
        precipMm: precip,
        precipProbPct: prob,
        gustsKmh: gust,
        dewPointC: dew,
      });

      if (ev.score > maxScore24h) {
        maxScore24h = ev.score;
        cinAtPeakScore = cin;
      }
      if (code !== null && WMO_THUNDER_CODES.has(code)) hasWmoStorm24h = true;
      if (ev.isUnlockedStorm) hasUnlockedConvection24h = true;
      if (ev.isLowCapeDynamicStep) isLowCapeDynamic = true;
      if (ev.isCappedStep) sawCappedHighCape = true;
      if ((ev.isDirectStorm || ev.isUnlockedStorm) && !nextStormTimeIso) {
        nextStormTimeIso = hTimes[i];
      }
    }

    const cinAtPeak = cinAtPeakScore ?? cinAtMaxCape;
    const isCapped =
      !isStormNow &&
      !hasWmoStorm24h &&
      !hasUnlockedConvection24h &&
      maxCape24h >= 400 &&
      (sawCappedHighCape || (cinAtPeak !== null && cinAtPeak >= 75) || maxShowers24h < 0.2);

    const convectiveRisk: 'high' | 'moderate' | 'low' =
      isStormNow || hasWmoStorm24h || hasUnlockedConvection24h || maxScore24h >= 62
        ? 'high'
        : maxScore24h >= 38
        ? 'moderate'
        : 'low';

    let verdictSummary = '';
    if (isStormNow) {
      verdictSummary = isLowCapeDynamic
        ? 'Aktywna burza dynamiczna/frontowa mimo umiarkowanego lub niskiego CAPE.'
        : 'Aktywne zjawiska burzowe (kod WMO / wyładowania w modelu konwekcyjnym).';
    } else if (convectiveRisk === 'high') {
      if (isLowCapeDynamic) {
        verdictSummary = `Burza adwekcyjna / szkwałowa przy niskim CAPE (${maxCape24h} J/kg) — silne porywy (${maxGusts24h} km/h) i opad konwekcyjny.`;
      } else {
        verdictSummary = `Odblokowana konwekcja: energia CAPE (${maxCape24h} J/kg)${
          liftedIndexBest !== null ? `, LI ${liftedIndexBest}` : ''
        } zbiega się z opadem konwekcyjnym (${maxShowers24h} mm/h) i niskim hamowaniem CIN.`;
      }
    } else if (isCapped) {
      verdictSummary = `Energia CAPE sięga ${maxCape24h} J/kg, ale konwekcja jest zablokowana (${
        cinAtPeak !== null && cinAtPeak >= 50 ? `CIN ${cinAtPeak} J/kg, ` : ''
      }brak opadu konwekcyjnego i wyładowań) — małe ryzyko burzy.`;
    } else if (convectiveRisk === 'moderate') {
      verdictSummary = `Umiarkowany potencjał konwekcyjny (indeks ${maxScore24h}%, opad konw. ${maxShowers24h} mm/h) — możliwe przelotne opady lub lokalny grzmot.`;
    } else {
      verdictSummary = 'Stabilny profil pionowy (brak wyładowań, opadu konwekcyjnego i istotnej niestabilności).';
    }

    return {
      loaded: true,
      isStormNow,
      hasWmoStorm24h,
      hasUnlockedConvection24h,
      stormProbabilityScore: maxScore24h,
      currentWmoCode,
      currentCape,
      maxCape24h,
      cinAtPeak,
      liftedIndexBest,
      maxLpi24h,
      maxShowers24h,
      dewPointNow,
      windGustsNow,
      maxGusts24h,
      precipNowMm,
      nextStormTimeIso,
      isCapped,
      isLowCapeDynamic,
      convectiveRisk,
      verdictSummary,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

export function buildLightningMapsUrl(lat?: number, lon?: number): string {
  if (typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon)) {
    return `https://www.lightningmaps.org/#m=oss;t=3;s=0;o=0;b=;ts=0;z=9;y=${lat.toFixed(4)};x=${lon.toFixed(4)};`;
  }
  return 'https://www.lightningmaps.org/#m=oss;t=3;s=0;o=0;b=;ts=0;z=6;y=52.0;x=19.2;';
}
