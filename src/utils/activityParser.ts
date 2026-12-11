import { Decoder, Stream } from '@garmin/fitsdk';
import type {
  ActivitySource,
  HrSample,
  LapSplit,
  ParsedActivityCandidate,
  RunType,
  RunnerRun,
  TrackPoint,
} from '../types/meteo';
import { localDateStr, secondsToTimeString, timeStringToSeconds } from './runnerMath';

export interface FileParseFailure {
  fileName: string;
  error: string;
}

export interface BatchParseResult {
  candidates: ParsedActivityCandidate[];
  failures: FileParseFailure[];
}

interface RawTelemetryPoint {
  lat?: number;
  lon?: number;
  distKm: number;
  activeSec: number;
  ele?: number;
  hr?: number;
  timeMs?: number;
}

function normalizeText(s: string): string {
  return String(s || '')
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function makeImportHash(source: ActivitySource, date: string, km: number, sec: number, title: string): string {
  const raw = `${source}|${date}|${Math.round(km * 100)}|${Math.round(sec / 5)}|${normalizeText(title).slice(0, 28)}`;
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `imp_${(h >>> 0).toString(36)}`;
}

function isRunningSportName(sportRaw?: string): boolean {
  if (!sportRaw) return true;
  const s = normalizeText(sportRaw);
  if (!s || s === 'running' || s === 'run' || s === 'bieganie' || s === 'bieg') return true;
  if (/(run|trail|treadmill|biez|track|jog|marathon|half|cross_country|bieg)/i.test(s)) return true;
  if (/(cycl|bike|ride|row|swim|walk|hike|spacer|kolar|plyw|wedr|joga|yoga|strength|silown|gym|ski|narty)/i.test(s)) {
    return false;
  }
  return true;
}

function classifyRunType(title: string, sportRaw: string | undefined, paceSec: number, avgHr?: number): RunType {
  const hint = `${normalizeText(title)} ${normalizeText(sportRaw || '')}`;
  if (/(race|zawody|start|parkrun|marathon|maraton|polmaraton|half|5k|10k|pb|test|zawod)/i.test(hint)) {
    return 'race';
  }
  if (/(tempo|interval|interwal|threshold|prog|fartlek|rytm|szybk|akcent|vo2|track|repeat)/i.test(hint)) {
    return 'tempo';
  }
  if (avgHr && avgHr >= 165) return 'tempo';
  if (paceSec > 0 && paceSec <= 255) return 'tempo';
  return 'easy';
}

function formatDateFromAny(input: Date | string | number | undefined): string {
  if (input instanceof Date && !isNaN(input.getTime())) {
    return localDateStr(input);
  }
  if (typeof input === 'number' && !isNaN(input) && input > 0) {
    const d = new Date(Date.UTC(1989, 11, 31, 0, 0, 0) + input * 1000);
    if (!isNaN(d.getTime())) return localDateStr(d);
  }
  const s = String(input || '').trim();
  if (!s) return localDateStr(new Date());

  const isoMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  const euMatch = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (euMatch) {
    return `${euMatch[3]}-${euMatch[2].padStart(2, '0')}-${euMatch[1].padStart(2, '0')}`;
  }

  const plMonths: Record<string, number> = {
    sty: 0,
    lut: 1,
    mar: 2,
    kwi: 3,
    maj: 4,
    cze: 5,
    lip: 6,
    sie: 7,
    wrz: 8,
    paz: 9,
    lis: 10,
    gru: 11,
  };
  const plMatch = normalizeText(s).match(/^(\d{1,2})\s+([a-z]{3,})\s+(\d{4})/);
  if (plMatch) {
    const mKey = plMatch[2].slice(0, 3);
    if (mKey in plMonths) {
      const d = new Date(Number(plMatch[3]), plMonths[mKey], Number(plMatch[1]), 12);
      if (!isNaN(d.getTime())) return localDateStr(d);
    }
  }

  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return localDateStr(parsed);
  }
  return localDateStr(new Date());
}

function isValidCoord(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180 &&
    (Math.abs(lat) > 0.001 || Math.abs(lon) > 0.001)
  );
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function computeElevationMetrics(altitudes: number[]): { gain?: number; loss?: number } {
  if (altitudes.length < 2) return {};
  let gain = 0;
  let loss = 0;
  let lastValid = altitudes[0];
  const threshold = 1.8;

  for (let i = 1; i < altitudes.length; i++) {
    const ele = altitudes[i];
    const diff = ele - lastValid;
    if (diff >= threshold) {
      gain += diff;
      lastValid = ele;
    } else if (diff <= -threshold) {
      loss += Math.abs(diff);
      lastValid = ele;
    }
  }
  return {
    gain: Math.round(gain),
    loss: Math.round(loss),
  };
}

function normalizeCadence(raw: number | undefined): number | undefined {
  if (!raw || isNaN(raw) || raw <= 0) return undefined;
  const rounded = raw <= 125 ? Math.round(raw * 2) : Math.round(raw);
  return rounded >= 100 && rounded <= 240 ? rounded : undefined;
}

function downsampleTrackPoints(points: RawTelemetryPoint[], maxPoints = 240): TrackPoint[] {
  const gps = points.filter((p): p is RawTelemetryPoint & { lat: number; lon: number } =>
    p.lat !== undefined && p.lon !== undefined && isValidCoord(p.lat, p.lon)
  );
  if (gps.length === 0) return [];

  const toTrackPoint = (p: RawTelemetryPoint & { lat: number; lon: number }): TrackPoint => ({
    lat: Math.round(p.lat * 100000) / 100000,
    lon: Math.round(p.lon * 100000) / 100000,
    ...(p.ele !== undefined ? { ele: Math.round(p.ele * 10) / 10 } : {}),
    ...(p.hr !== undefined && p.hr > 30 ? { hr: Math.round(p.hr) } : {}),
    ...(p.timeMs !== undefined ? { timeMs: p.timeMs } : {}),
    distKm: Math.round(p.distKm * 1000) / 1000,
  });

  if (gps.length <= maxPoints) {
    return gps.map(toTrackPoint);
  }

  const sampled: TrackPoint[] = [];
  const step = (gps.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    const idx = i === maxPoints - 1 ? gps.length - 1 : Math.round(i * step);
    sampled.push(toTrackPoint(gps[idx]));
  }
  return sampled;
}

function downsampleHrSamples(points: RawTelemetryPoint[], maxPoints = 150): HrSample[] {
  const withHr = points.filter((p): p is RawTelemetryPoint & { hr: number } =>
    p.hr !== undefined && p.hr > 30 && p.hr < 240
  );
  if (withHr.length < 2) return [];

  const toSample = (p: RawTelemetryPoint & { hr: number }): HrSample => ({
    sec: Math.round(p.activeSec),
    ...(p.distKm > 0 ? { km: Math.round(p.distKm * 100) / 100 } : {}),
    hr: Math.round(p.hr),
    ...(p.ele !== undefined ? { ele: Math.round(p.ele * 10) / 10 } : {}),
  });

  if (withHr.length <= maxPoints) {
    return withHr.map(toSample);
  }

  const sampled: HrSample[] = [];
  const step = (withHr.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    const idx = i === maxPoints - 1 ? withHr.length - 1 : Math.round(i * step);
    sampled.push(toSample(withHr[idx]));
  }
  return sampled;
}

function generateKmSplitsFromSeries(
  points: RawTelemetryPoint[],
  totalKm: number,
  totalSec: number
): LapSplit[] {
  const maxPointKm = points.length > 0 ? points[points.length - 1].distKm : 0;
  if (!points || points.length < 5 || maxPointKm < 0.2) {
    if (totalKm <= 0.2 || totalSec <= 0) return [];
    const splits: LapSplit[] = [];
    const fullKmCount = Math.floor(totalKm);
    const avgPace = Math.round(totalSec / totalKm);
    for (let k = 1; k <= fullKmCount; k++) {
      splits.push({ kmMarker: k, sec: avgPace, paceSec: avgPace });
    }
    const rem = totalKm - fullKmCount;
    if (rem >= 0.05) {
      splits.push({
        kmMarker: Math.round((fullKmCount + rem) * 100) / 100,
        sec: Math.max(5, Math.round(avgPace * rem)),
        paceSec: avgPace,
      });
    }
    return splits;
  }

  const splits: LapSplit[] = [];
  let nextKmTarget = 1;
  let segStartDist = 0;
  let segStartSec = points[0].activeSec;
  let hrSum = 0;
  let hrCount = 0;
  let segAlts: number[] = points[0].ele !== undefined ? [points[0].ele] : [];

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];

    if (curr.hr !== undefined && curr.hr > 30 && curr.hr < 240) {
      hrSum += curr.hr;
      hrCount++;
    }
    if (curr.ele !== undefined) {
      segAlts.push(curr.ele);
    }

    // Handle cases where a single step crosses >= 1 km boundary
    while (curr.distKm >= nextKmTarget) {
      const spanDist = curr.distKm - prev.distKm;
      const ratio = spanDist > 0 ? (nextKmTarget - prev.distKm) / spanDist : 1;
      const clampedRatio = Math.max(0, Math.min(1, ratio));
      const crossingSec = prev.activeSec + clampedRatio * (curr.activeSec - prev.activeSec);
      const splitSec = Math.max(5, Math.round(crossingSec - segStartSec));
      const splitDist = nextKmTarget - segStartDist;
      const paceSec = splitDist > 0 ? Math.round(splitSec / splitDist) : splitSec;

      const elev = computeElevationMetrics(segAlts);

      splits.push({
        kmMarker: nextKmTarget,
        sec: splitSec,
        paceSec,
        ...(hrCount > 0 ? { avgHr: Math.round(hrSum / hrCount) } : {}),
        ...(elev.gain !== undefined ? { elevationGain: elev.gain } : {}),
        ...(elev.loss !== undefined ? { elevationLoss: elev.loss } : {}),
      });

      segStartDist = nextKmTarget;
      segStartSec = crossingSec;
      hrSum = 0;
      hrCount = 0;
      const crossingEle =
        curr.ele !== undefined && prev.ele !== undefined
          ? prev.ele + clampedRatio * (curr.ele - prev.ele)
          : curr.ele;
      segAlts = crossingEle !== undefined ? [crossingEle] : [];
      nextKmTarget++;
    }
  }

  // Final partial km
  const last = points[points.length - 1];
  const remDist = last.distKm - segStartDist;
  if (remDist >= 0.05) {
    const remSec = Math.max(5, Math.round(last.activeSec - segStartSec));
    const paceSec = Math.round(remSec / remDist);
    const elev = computeElevationMetrics(segAlts);
    splits.push({
      kmMarker: Math.round(last.distKm * 100) / 100,
      sec: remSec,
      paceSec,
      ...(hrCount > 0 ? { avgHr: Math.round(hrSum / hrCount) } : {}),
      ...(elev.gain !== undefined ? { elevationGain: elev.gain } : {}),
      ...(elev.loss !== undefined ? { elevationLoss: elev.loss } : {}),
    });
  }

  return splits;
}

function getElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const target = localName.toLowerCase();
  const out: Element[] = [];
  const all = root.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if ((el.localName || el.nodeName.split(':').pop() || '').toLowerCase() === target) {
      out.push(el);
    }
  }
  return out;
}

function firstChildText(root: Element, localName: string): string {
  const hits = getElementsByLocalName(root, localName);
  return hits.length > 0 ? (hits[0].textContent || '').trim() : '';
}

function buildCandidate(
  partial: {
    fileName: string;
    title: string;
    date: string;
    km: number;
    sec: number;
    sportRaw?: string;
    avgHr?: number;
    maxHr?: number;
    elevGainM?: number;
    avgCadence?: number;
    calories?: number;
    source: ActivitySource;
    trackPoints?: TrackPoint[];
    hrSamples?: HrSample[];
    splits?: LapSplit[];
  },
  idx: number
): ParsedActivityCandidate | null {
  const km = Math.round(partial.km * 100) / 100;
  const sec = Math.max(0, Math.round(partial.sec));
  if (!km || km <= 0.05) return null;

  const paceSec = sec > 0 && km > 0 ? Math.round(sec / km) : 0;
  const title = partial.title.trim() || `Trening (${partial.source.toUpperCase()})`;
  const isRunningSport = isRunningSportName(partial.sportRaw);
  const type = classifyRunType(title, partial.sportRaw, paceSec, partial.avgHr);
  const importHash = makeImportHash(partial.source, partial.date, km, sec, title);

  return {
    tempId: `${importHash}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    fileName: partial.fileName,
    title,
    date: partial.date,
    km,
    timeStr: sec > 0 ? secondsToTimeString(sec) : '--:--',
    sec,
    paceSec,
    type,
    sportRaw: partial.sportRaw,
    isRunningSport,
    avgHr: partial.avgHr ? Math.round(partial.avgHr) : undefined,
    maxHr: partial.maxHr ? Math.round(partial.maxHr) : undefined,
    elevGainM: partial.elevGainM !== undefined ? Math.max(0, Math.round(partial.elevGainM)) : undefined,
    avgCadence: partial.avgCadence,
    calories: partial.calories ? Math.round(partial.calories) : undefined,
    source: partial.source,
    importHash,
    isDuplicate: false,
    splits: partial.splits && partial.splits.length > 0 ? partial.splits : undefined,
    trackPoints: partial.trackPoints && partial.trackPoints.length > 0 ? partial.trackPoints : undefined,
    hrSamples: partial.hrSamples && partial.hrSamples.length > 0 ? partial.hrSamples : undefined,
  };
}

// ═══════════ GPX PARSER ═══════════
function parseGpxContent(xmlText: string, fileName: string): ParsedActivityCandidate[] {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error('Nieprawidłowa struktura XML pliku GPX.');
  }

  const trks = getElementsByLocalName(doc, 'trk');
  const containers = trks.length > 0 ? trks : [doc.documentElement];
  const metaTime = firstChildText(doc.documentElement, 'time');
  const results: ParsedActivityCandidate[] = [];

  containers.forEach((container, idx) => {
    const trkpts = getElementsByLocalName(container, 'trkpt');
    const pts = trkpts.length > 0 ? trkpts : getElementsByLocalName(container, 'rtept');
    if (pts.length === 0) return;

    const title = firstChildText(container, 'name') || fileName.replace(/\.gpx$/i, '');
    const sportRaw = firstChildText(container, 'type') || undefined;

    let distKm = 0;
    let prevLat: number | null = null;
    let prevLon: number | null = null;
    let prevTimeMs: number | null = null;
    let firstTimeMs: number | null = null;
    let lastTimeMs: number | null = null;
    let movingSec = 0;

    const altitudes: number[] = [];
    const rawPoints: RawTelemetryPoint[] = [];
    let hrSum = 0;
    let hrCnt = 0;
    let hrMax = 0;
    let cadSum = 0;
    let cadCnt = 0;

    for (const pt of pts) {
      const lat = parseFloat(pt.getAttribute('lat') || '');
      const lon = parseFloat(pt.getAttribute('lon') || '');
      const hasValidCoord = isValidCoord(lat, lon);
      const timeStr = firstChildText(pt, 'time');
      const timeMs = timeStr ? Date.parse(timeStr) : NaN;

      const dtSec = !isNaN(timeMs) && prevTimeMs !== null ? (timeMs - prevTimeMs) / 1000 : NaN;
      if (!isNaN(dtSec) && dtSec > 0 && dtSec <= 120) {
        movingSec += dtSec;
      }

      if (hasValidCoord) {
        if (prevLat !== null && prevLon !== null) {
          const stepKm = haversineKm(prevLat, prevLon, lat, lon);
          if (!(dtSec > 0 && dtSec <= 2 && stepKm > 0.25)) {
            distKm += stepKm;
          }
        }
        prevLat = lat;
        prevLon = lon;
      }

      if (!isNaN(timeMs)) {
        if (firstTimeMs === null) firstTimeMs = timeMs;
        lastTimeMs = timeMs;
        prevTimeMs = timeMs;
      }

      const eleRaw = parseFloat(firstChildText(pt, 'ele'));
      if (!isNaN(eleRaw)) altitudes.push(eleRaw);

      const hrRaw = parseFloat(firstChildText(pt, 'hr'));
      const validHr = !isNaN(hrRaw) && hrRaw > 30 && hrRaw < 240 ? hrRaw : undefined;
      if (validHr !== undefined) {
        hrSum += validHr;
        hrCnt++;
        if (validHr > hrMax) hrMax = validHr;
      }

      rawPoints.push({
        ...(hasValidCoord ? { lat, lon } : {}),
        distKm,
        activeSec: movingSec > 0 ? movingSec : firstTimeMs !== null && !isNaN(timeMs) ? (timeMs - firstTimeMs) / 1000 : rawPoints.length,
        ...(Number.isFinite(eleRaw) ? { ele: eleRaw } : {}),
        ...(validHr !== undefined ? { hr: validHr } : {}),
        ...(!isNaN(timeMs) ? { timeMs } : {}),
      });

      const cadRaw = parseFloat(firstChildText(pt, 'cad'));
      if (!isNaN(cadRaw) && cadRaw > 0) {
        cadSum += cadRaw;
        cadCnt++;
      }
    }

    const elapsedSec =
      firstTimeMs !== null && lastTimeMs !== null && lastTimeMs > firstTimeMs
        ? (lastTimeMs - firstTimeMs) / 1000
        : 0;
    const finalSec = movingSec > 0 ? movingSec : elapsedSec;
    const date = formatDateFromAny(firstTimeMs !== null ? new Date(firstTimeMs) : metaTime);
    const elevStats = computeElevationMetrics(altitudes);

    const splits = generateKmSplitsFromSeries(rawPoints, distKm, finalSec);
    const trackPoints = downsampleTrackPoints(rawPoints, 240);
    const hrSamples = downsampleHrSamples(rawPoints, 150);

    const cand = buildCandidate(
      {
        fileName,
        title,
        date,
        km: distKm,
        sec: finalSec,
        sportRaw,
        avgHr: hrCnt > 0 ? hrSum / hrCnt : undefined,
        maxHr: hrMax > 0 ? hrMax : undefined,
        elevGainM: elevStats.gain,
        avgCadence: cadCnt > 0 ? normalizeCadence(cadSum / cadCnt) : undefined,
        source: 'gpx',
        trackPoints,
        hrSamples,
        splits,
      },
      idx
    );
    if (cand) results.push(cand);
  });

  if (results.length === 0) {
    throw new Error('Nie znaleziono punktów trasy z prawidłowym dystansem w pliku GPX.');
  }
  return results;
}

// ═══════════ TCX PARSER ═══════════
function parseTcxContent(xmlText: string, fileName: string): ParsedActivityCandidate[] {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error('Nieprawidłowa struktura XML pliku TCX.');
  }

  const activities = getElementsByLocalName(doc, 'Activity');
  if (activities.length === 0) {
    throw new Error('Brak aktywności (<Activity>) w pliku TCX.');
  }

  const results: ParsedActivityCandidate[] = [];
  activities.forEach((act, idx) => {
    const sportRaw = act.getAttribute('Sport') || undefined;
    const actId = firstChildText(act, 'Id');
    const notes = firstChildText(act, 'Notes');
    const laps = getElementsByLocalName(act, 'Lap');

    let totalTimeSec = 0;
    let totalDistM = 0;
    let totalCal = 0;
    let lapHrWeighted = 0;
    let lapHrWeight = 0;
    let maxHr = 0;
    let lapCadWeighted = 0;
    let lapCadWeight = 0;

    const lapSplits: LapSplit[] = [];
    let cumLapKm = 0;
    laps.forEach((lap) => {
      const lapTime = parseFloat(firstChildText(lap, 'TotalTimeSeconds')) || 0;
      const lapDist = parseFloat(firstChildText(lap, 'DistanceMeters')) || 0;
      const lapCal = parseFloat(firstChildText(lap, 'Calories')) || 0;
      totalTimeSec += lapTime;
      totalDistM += lapDist;
      totalCal += lapCal;

      const avgHrEl = getElementsByLocalName(lap, 'AverageHeartRateBpm')[0];
      const avgHrVal = avgHrEl ? parseFloat(firstChildText(avgHrEl, 'Value')) : NaN;
      if (!isNaN(avgHrVal) && avgHrVal > 30) {
        const weight = lapTime > 0 ? lapTime : 1;
        lapHrWeighted += avgHrVal * weight;
        lapHrWeight += weight;
      }

      const maxHrEl = getElementsByLocalName(lap, 'MaximumHeartRateBpm')[0];
      const maxHrVal = maxHrEl ? parseFloat(firstChildText(maxHrEl, 'Value')) : NaN;
      if (!isNaN(maxHrVal) && maxHrVal > maxHr) maxHr = maxHrVal;

      const lapKm = lapDist > 0 ? lapDist / 1000 : 0;
      if (lapKm > 0.02 && lapTime > 0) {
        cumLapKm += lapKm;
        const lapElev: number[] = [];
        for (const tp of getElementsByLocalName(lap, 'Trackpoint')) {
          const eleVal = parseFloat(firstChildText(tp, 'AltitudeMeters'));
          if (!isNaN(eleVal)) lapElev.push(eleVal);
        }
        const elevRes = computeElevationMetrics(lapElev);
        lapSplits.push({
          kmMarker: Math.round(cumLapKm * 100) / 100,
          sec: Math.round(lapTime),
          paceSec: Math.round(lapTime / lapKm),
          avgHr: !isNaN(avgHrVal) && avgHrVal > 30 ? Math.round(avgHrVal) : undefined,
          elevationGain: elevRes.gain,
          elevationLoss: elevRes.loss,
        });
      }

      const cadRaw = parseFloat(firstChildText(lap, 'RunCadence') || firstChildText(lap, 'Cadence'));
      if (!isNaN(cadRaw) && cadRaw > 0) {
        const weight = lapTime > 0 ? lapTime : 1;
        lapCadWeighted += cadRaw * weight;
        lapCadWeight += weight;
      }
    });

    const trackpoints = getElementsByLocalName(act, 'Trackpoint');
    const altitudes: number[] = [];
    const rawPoints: RawTelemetryPoint[] = [];
    let tpHrSum = 0;
    let tpHrCnt = 0;
    let tpCadSum = 0;
    let tpCadCnt = 0;
    let maxTpDistM = 0;
    let haversineKmAcc = 0;
    let prevLat: number | null = null;
    let prevLon: number | null = null;
    let firstTpTime: number | null = null;
    let prevTpTime: number | null = null;
    let lastTpTime: number | null = null;
    let movingSec = 0;

    for (const tp of trackpoints) {
      const ele = parseFloat(firstChildText(tp, 'AltitudeMeters'));
      if (!isNaN(ele)) altitudes.push(ele);

      const d = parseFloat(firstChildText(tp, 'DistanceMeters'));
      if (!isNaN(d) && d > maxTpDistM) maxTpDistM = d;

      const tMs = Date.parse(firstChildText(tp, 'Time'));
      if (!isNaN(tMs)) {
        if (firstTpTime === null) firstTpTime = tMs;
        if (prevTpTime !== null) {
          const dt = (tMs - prevTpTime) / 1000;
          if (dt > 0 && dt <= 120) movingSec += dt;
        }
        prevTpTime = tMs;
        lastTpTime = tMs;
      }

      const hrEl = getElementsByLocalName(tp, 'HeartRateBpm')[0];
      const hrVal = hrEl ? parseFloat(firstChildText(hrEl, 'Value')) : NaN;
      const validHr = !isNaN(hrVal) && hrVal > 30 && hrVal < 240 ? hrVal : undefined;
      if (validHr !== undefined) {
        tpHrSum += validHr;
        tpHrCnt++;
        if (validHr > maxHr) maxHr = validHr;
      }

      const posEl = getElementsByLocalName(tp, 'Position')[0];
      const lat = posEl ? parseFloat(firstChildText(posEl, 'LatitudeDegrees')) : NaN;
      const lon = posEl ? parseFloat(firstChildText(posEl, 'LongitudeDegrees')) : NaN;
      const hasCoord = isValidCoord(lat, lon);
      if (hasCoord) {
        if (prevLat !== null && prevLon !== null) {
          haversineKmAcc += haversineKm(prevLat, prevLon, lat, lon);
        }
        prevLat = lat;
        prevLon = lon;
      }

      const distKm = !isNaN(d) && d > 0 ? d / 1000 : maxTpDistM > 0 ? maxTpDistM / 1000 : haversineKmAcc;

      rawPoints.push({
        ...(hasCoord ? { lat, lon } : {}),
        distKm,
        activeSec: movingSec > 0 ? movingSec : firstTpTime !== null && !isNaN(tMs) ? (tMs - firstTpTime) / 1000 : rawPoints.length,
        ...(Number.isFinite(ele) ? { ele } : {}),
        ...(validHr !== undefined ? { hr: validHr } : {}),
        ...(!isNaN(tMs) ? { timeMs: tMs } : {}),
      });

      const tpCad = parseFloat(firstChildText(tp, 'RunCadence') || firstChildText(tp, 'Cadence'));
      if (!isNaN(tpCad) && tpCad > 0) {
        tpCadSum += tpCad;
        tpCadCnt++;
      }
    }

    const finalDistKm = (totalDistM > 0 ? totalDistM : maxTpDistM) / 1000 || haversineKmAcc;
    const finalTimeSec =
      totalTimeSec > 0
        ? totalTimeSec
        : movingSec > 0
        ? movingSec
        : firstTpTime !== null && lastTpTime !== null && lastTpTime > firstTpTime
        ? (lastTpTime - firstTpTime) / 1000
        : 0;

    const avgHr = lapHrWeight > 0 ? lapHrWeighted / lapHrWeight : tpHrCnt > 0 ? tpHrSum / tpHrCnt : undefined;
    const avgCadRaw = lapCadWeight > 0 ? lapCadWeighted / lapCadWeight : tpCadCnt > 0 ? tpCadSum / tpCadCnt : undefined;

    const date = formatDateFromAny(actId || (firstTpTime !== null ? new Date(firstTpTime) : undefined));
    const title = notes || fileName.replace(/\.tcx$/i, '');
    const elevStats = computeElevationMetrics(altitudes);

    // Prefer per-km interpolated splits from trackpoints when TCX only recorded 1 overall lap
    const generatedSplits = generateKmSplitsFromSeries(rawPoints, finalDistKm, finalTimeSec);
    const splits = lapSplits.length > 1 ? lapSplits : generatedSplits.length > 0 ? generatedSplits : lapSplits;

    const cand = buildCandidate(
      {
        fileName,
        title,
        date,
        km: finalDistKm,
        sec: finalTimeSec,
        sportRaw,
        avgHr,
        maxHr: maxHr > 0 ? maxHr : undefined,
        elevGainM: elevStats.gain,
        avgCadence: normalizeCadence(avgCadRaw),
        calories: totalCal > 0 ? totalCal : undefined,
        source: 'tcx',
        trackPoints: downsampleTrackPoints(rawPoints, 240),
        hrSamples: downsampleHrSamples(rawPoints, 150),
        splits,
      },
      idx
    );
    if (cand) results.push(cand);
  });

  if (results.length === 0) {
    throw new Error('Nie znaleziono prawidłowego dystansu w pliku TCX.');
  }
  return results;
}

// ═══════════ FIT PARSER ═══════════
function parseFitContent(buffer: ArrayBuffer, fileName: string): ParsedActivityCandidate[] {
  const stream = Stream.fromArrayBuffer(buffer);
  const decoder = new Decoder(stream);
  if (!decoder.isFIT()) {
    throw new Error('Plik nie posiada poprawnego nagłówka Garmin FIT.');
  }

  const { messages } = decoder.read({
    applyScaleAndOffset: true,
    convertDateTimesToDates: true,
    convertTypesToStrings: true,
    expandComponents: true,
    expandSubFields: true,
    mergeHeartRates: true,
  });

  const sessions = messages.sessionMesgs || [];
  const fitLaps = messages.lapMesgs || [];
  const fitRecords = messages.recordMesgs || [];
  const results: ParsedActivityCandidate[] = [];
  const baseTitle = fileName.replace(/\.fit$/i, '');

  const allRawPoints: RawTelemetryPoint[] = [];
  let prevLat: number | null = null;
  let prevLon: number | null = null;
  let prevTimeMs: number | null = null;
  let movingSec = 0;
  let haversineKmAcc = 0;

  for (const rec of fitRecords) {
    const rawLat = rec.positionLat !== undefined ? Number(rec.positionLat) : NaN;
    const rawLon = rec.positionLong !== undefined ? Number(rec.positionLong) : NaN;
    const latDeg =
      Number.isFinite(rawLat) && Math.abs(rawLat) < 2147483640
        ? Math.abs(rawLat) > 180
          ? rawLat * (180 / Math.pow(2, 31))
          : rawLat
        : NaN;
    const lonDeg =
      Number.isFinite(rawLon) && Math.abs(rawLon) < 2147483640
        ? Math.abs(rawLon) > 180
          ? rawLon * (180 / Math.pow(2, 31))
          : rawLon
        : NaN;
    const hasCoord = isValidCoord(latDeg, lonDeg);

    if (hasCoord) {
      if (prevLat !== null && prevLon !== null) {
        haversineKmAcc += haversineKm(prevLat, prevLon, latDeg, lonDeg);
      }
      prevLat = latDeg;
      prevLon = lonDeg;
    }

    const timeMs = rec.timestamp instanceof Date ? rec.timestamp.getTime() : undefined;
    if (timeMs !== undefined && prevTimeMs !== null) {
      const dt = (timeMs - prevTimeMs) / 1000;
      if (dt > 0 && dt <= 120) movingSec += dt;
    }
    if (timeMs !== undefined) prevTimeMs = timeMs;

    const rawDistM = rec.distance !== undefined ? Number(rec.distance) : NaN;
    const distKm = Number.isFinite(rawDistM) && rawDistM >= 0 ? rawDistM / 1000 : haversineKmAcc;

    const rawHr = Number(rec.heartRate);
    const hr = Number.isFinite(rawHr) && rawHr > 30 && rawHr < 240 ? rawHr : undefined;

    const rawEle = rec.enhancedAltitude !== undefined ? Number(rec.enhancedAltitude) : Number(rec.altitude);
    const ele = Number.isFinite(rawEle) && rawEle > -500 && rawEle < 9000 ? rawEle : undefined;

    if (hasCoord || hr !== undefined || ele !== undefined || distKm > 0) {
      allRawPoints.push({
        ...(hasCoord ? { lat: latDeg, lon: lonDeg } : {}),
        distKm,
        activeSec: movingSec > 0 ? movingSec : allRawPoints.length,
        ...(ele !== undefined ? { ele } : {}),
        ...(hr !== undefined ? { hr } : {}),
        ...(timeMs !== undefined ? { timeMs } : {}),
      });
    }
  }

  const buildLapSplitsFromFit = (lapsToUse: typeof fitLaps): LapSplit[] => {
    let cumKm = 0;
    const out: LapSplit[] = [];
    for (const lap of lapsToUse) {
      const distKm = (Number(lap.totalDistance) || 0) / 1000;
      const tSec = Number(lap.totalTimerTime) || Number(lap.totalElapsedTime) || 0;
      if (distKm <= 0.02 || tSec <= 0) continue;
      cumKm += distKm;
      const pace = Math.round(tSec / distKm);
      const hr = Number(lap.avgHeartRate);
      const asc = lap.totalAscent !== undefined ? Number(lap.totalAscent) : NaN;
      const dsc = lap.totalDescent !== undefined ? Number(lap.totalDescent) : NaN;
      out.push({
        kmMarker: Math.round(cumKm * 100) / 100,
        sec: Math.round(tSec),
        paceSec: pace,
        ...(Number.isFinite(hr) && hr > 30 ? { avgHr: Math.round(hr) } : {}),
        ...(Number.isFinite(asc) && asc >= 0 ? { elevationGain: Math.round(asc) } : {}),
        ...(Number.isFinite(dsc) && dsc >= 0 ? { elevationLoss: Math.round(dsc) } : {}),
      });
    }
    return out;
  };

  if (sessions.length > 0) {
    sessions.forEach((sess, idx) => {
      const distM = Number(sess.totalDistance) || 0;
      const timerSec = Number(sess.totalTimerTime) || Number(sess.totalElapsedTime) || 0;
      const sportRaw = sess.sport ? String(sess.sport) : undefined;
      const subSport = sess.subSport ? String(sess.subSport) : '';
      const combinedSport = [sportRaw, subSport].filter((x) => x && x !== 'generic').join(' / ') || undefined;
      const date = formatDateFromAny(sess.startTime || sess.timestamp);

      let sessPoints = allRawPoints;
      let sessLaps = fitLaps;
      if (sessions.length > 1 && sess.startTime instanceof Date) {
        const startMs = sess.startTime.getTime();
        const elapsedMs = (Number(sess.totalElapsedTime) || timerSec || 0) * 1000;
        const endMs = startMs + elapsedMs + 5000;
        const sliced = allRawPoints.filter((p) => p.timeMs !== undefined && p.timeMs >= startMs - 2000 && p.timeMs <= endMs);
        if (sliced.length >= 2) {
          const baseDist = sliced[0].distKm;
          const baseSec = sliced[0].activeSec;
          sessPoints = sliced.map((p) => ({
            ...p,
            distKm: Math.max(0, p.distKm - baseDist),
            activeSec: Math.max(0, p.activeSec - baseSec),
          }));
        }
        sessLaps = fitLaps.filter((l) => {
          const lt = l.startTime instanceof Date ? l.startTime.getTime() : l.timestamp instanceof Date ? l.timestamp.getTime() : NaN;
          return !isNaN(lt) && lt >= startMs - 2000 && lt <= endMs;
        });
      }

      const lapSplits = buildLapSplitsFromFit(sessLaps);
      const kmVal = distM / 1000;
      const recordSplits = generateKmSplitsFromSeries(sessPoints, kmVal, timerSec);
      const finalSplits = lapSplits.length > 1 ? lapSplits : recordSplits.length > 0 ? recordSplits : lapSplits;

      const cand = buildCandidate(
        {
          fileName,
          title: sessions.length > 1 ? `${baseTitle} (${idx + 1})` : baseTitle,
          date,
          km: kmVal,
          sec: timerSec,
          sportRaw: combinedSport,
          avgHr: Number(sess.avgHeartRate) || undefined,
          maxHr: Number(sess.maxHeartRate) || undefined,
          elevGainM: sess.totalAscent !== undefined ? Number(sess.totalAscent) : undefined,
          avgCadence: normalizeCadence(Number(sess.avgRunningCadence) || Number(sess.avgCadence) || undefined),
          calories: Number(sess.totalCalories) || undefined,
          source: 'fit',
          trackPoints: downsampleTrackPoints(sessPoints, 240),
          hrSamples: downsampleHrSamples(sessPoints, 150),
          splits: finalSplits,
        },
        idx
      );
      if (cand) results.push(cand);
    });
  } else {
    let distM = 0;
    let sec = 0;
    let ascent = 0;
    let dateSource: Date | string | number | undefined;

    if (fitLaps.length > 0) {
      dateSource = fitLaps[0].startTime || fitLaps[0].timestamp;
      for (const l of fitLaps) {
        distM += Number(l.totalDistance) || 0;
        sec += Number(l.totalTimerTime) || Number(l.totalElapsedTime) || 0;
        ascent += Number(l.totalAscent) || 0;
      }
    } else if (fitRecords.length > 0) {
      dateSource = fitRecords[0].timestamp;
      const lastRec = fitRecords[fitRecords.length - 1];
      distM = Number(lastRec.distance) || (allRawPoints[allRawPoints.length - 1]?.distKm || 0) * 1000;
      if (fitRecords[0].timestamp instanceof Date && lastRec.timestamp instanceof Date) {
        sec = (lastRec.timestamp.getTime() - fitRecords[0].timestamp.getTime()) / 1000;
      }
    }

    const lapSplits = buildLapSplitsFromFit(fitLaps);
    const kmVal = distM / 1000;
    const recordSplits = generateKmSplitsFromSeries(allRawPoints, kmVal, sec);
    const finalSplits = lapSplits.length > 1 ? lapSplits : recordSplits.length > 0 ? recordSplits : lapSplits;

    const cand = buildCandidate(
      {
        fileName,
        title: baseTitle,
        date: formatDateFromAny(dateSource),
        km: kmVal,
        sec,
        elevGainM: ascent > 0 ? ascent : undefined,
        source: 'fit',
        trackPoints: downsampleTrackPoints(allRawPoints, 240),
        hrSamples: downsampleHrSamples(allRawPoints, 150),
        splits: finalSplits,
      },
      0
    );
    if (cand) results.push(cand);
  }

  if (results.length === 0) {
    throw new Error('Brak zapisanych danych dystansu w pliku FIT.');
  }
  return results;
}

// ═══════════ CSV PARSER ═══════════
function detectCsvDelimiter(headerLine: string): string {
  const commas = (headerLine.match(/,/g) || []).length;
  const semis = (headerLine.match(/;/g) || []).length;
  const tabs = (headerLine.match(/\t/g) || []).length;
  if (semis > commas && semis >= tabs) return ';';
  if (tabs > commas && tabs > semis) return '\t';
  return ',';
}

function parseCsvRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const firstNewline = clean.indexOf('\n');
  const firstLine = firstNewline >= 0 ? clean.slice(0, firstNewline) : clean;
  const sep = detectCsvDelimiter(firstLine);

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

function parseLocaleNumber(val: string | undefined): number {
  if (!val) return NaN;
  const trimmed = val.trim();
  if (!trimmed || trimmed === '--' || trimmed === '-') return NaN;
  let s = trimmed.replace(/[\s\u00A0]/g, '');
  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }
  return parseFloat(s);
}

function parseCsvDurationSec(raw: string | undefined, treatPlainNumberAsSeconds: boolean): number {
  if (!raw) return 0;
  const s = raw.trim();
  if (!s || s === '--') return 0;
  if (s.includes(':')) {
    const clean = s.split('.')[0];
    return timeStringToSeconds(clean);
  }
  const n = parseLocaleNumber(s);
  if (isNaN(n) || n <= 0) return 0;
  return treatPlainNumberAsSeconds ? Math.round(n) : Math.round(n * 60);
}

function parseCsvContent(text: string, fileName: string): ParsedActivityCandidate[] {
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    throw new Error('Plik CSV nie zawiera wierszy z danymi aktywności.');
  }

  const headers = rows[0].map((h) => normalizeText(h));
  const findCol = (aliases: string[]): number => {
    for (const alias of aliases) {
      const idx = headers.findIndex((h) => h === alias);
      if (idx >= 0) return idx;
    }
    for (const alias of aliases) {
      const idx = headers.findIndex((h) => h.includes(alias));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const colDate = findCol(['activity date', 'data', 'date', 'start time', 'data rozpoczecia']);
  const colTitle = findCol(['activity name', 'tytul', 'title', 'nazwa aktywnosci', 'name']);
  const colSport = findCol(['activity type', 'typ aktywnosci', 'sport', 'typ']);
  const colDist = findCol(['distance', 'dystans', 'odleglosc']);
  const colMovingTime = findCol(['moving time', 'czas ruchu', 'czas', 'time', 'elapsed time', 'czas trwania']);
  const colElapsedTime = findCol(['elapsed time', 'calkowity czas']);
  const colElev = findCol(['elevation gain', 'calkowity wznios', 'wznios', 'total ascent', 'ascent']);
  const colAvgHr = findCol(['average heart rate', 'srednie tetno', 'avg hr', 'srednie hr']);
  const colMaxHr = findCol(['max heart rate', 'maksymalne tetno', 'max hr', 'maks. tetno']);
  const colCadence = findCol(['average cadence', 'sr. rytm biegu', 'avg run cadence', 'cadence', 'kadencja']);
  const colCalories = findCol(['calories', 'kalorie']);

  if (colDist < 0) {
    throw new Error('Nie rozpoznano kolumny dystansu (Distance / Dystans) w pliku CSV.');
  }

  const distHeader = headers[colDist] || '';
  const movingHeader = colMovingTime >= 0 ? headers[colMovingTime] : '';
  const timeIsSecondsByHeader =
    movingHeader.includes('moving time') ||
    movingHeader.includes('elapsed time') ||
    movingHeader.includes('(s)') ||
    movingHeader.includes('sec');

  const results: ParsedActivityCandidate[] = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length === 0) continue;

    let km = parseLocaleNumber(row[colDist]);
    if (isNaN(km) || km <= 0) continue;

    const rawMoving = colMovingTime >= 0 ? row[colMovingTime] : '';
    const rawElapsed = colElapsedTime >= 0 ? row[colElapsedTime] : '';
    let sec = parseCsvDurationSec(rawMoving, timeIsSecondsByHeader || !rawMoving.includes(':'));
    if (sec <= 0 && rawElapsed) {
      sec = parseCsvDurationSec(rawElapsed, true);
    }

    if (
      distHeader.includes('(m)') ||
      distHeader.includes('meters') ||
      (km > 250 && sec > 0 && sec / (km / 1000) >= 120)
    ) {
      km = km / 1000;
    }

    const sportRaw = colSport >= 0 ? row[colSport] : undefined;
    const title = (colTitle >= 0 ? row[colTitle] : '') || sportRaw || `Aktywność #${r}`;
    const date = formatDateFromAny(colDate >= 0 ? row[colDate] : undefined);
    const avgHr = colAvgHr >= 0 ? parseLocaleNumber(row[colAvgHr]) : NaN;
    const maxHr = colMaxHr >= 0 ? parseLocaleNumber(row[colMaxHr]) : NaN;
    const elev = colElev >= 0 ? parseLocaleNumber(row[colElev]) : NaN;
    const cad = colCadence >= 0 ? parseLocaleNumber(row[colCadence]) : NaN;
    const cal = colCalories >= 0 ? parseLocaleNumber(row[colCalories]) : NaN;

    const cand = buildCandidate(
      {
        fileName,
        title,
        date,
        km,
        sec,
        sportRaw,
        avgHr: !isNaN(avgHr) && avgHr > 30 ? avgHr : undefined,
        maxHr: !isNaN(maxHr) && maxHr > 30 ? maxHr : undefined,
        elevGainM: !isNaN(elev) && elev >= 0 ? elev : undefined,
        avgCadence: !isNaN(cad) ? normalizeCadence(cad) : undefined,
        calories: !isNaN(cal) && cal > 0 ? cal : undefined,
        source: 'csv',
      },
      r
    );
    if (cand) results.push(cand);
  }

  if (results.length === 0) {
    throw new Error('Nie znaleziono ważnych aktywności w pliku CSV.');
  }
  return results;
}

export function findMatchingRun(candidate: ParsedActivityCandidate, existingRuns: RunnerRun[]): RunnerRun | undefined {
  return existingRuns.find((r) => {
    if (r.importHash && r.importHash === candidate.importHash) return true;
    const kmDiff = Math.abs((Number(r.km) || 0) - candidate.km);
    const secDiff = Math.abs((Number(r.sec) || 0) - candidate.sec);
    return r.date === candidate.date && kmDiff <= 0.08 && secDiff <= 15;
  });
}

export function isDuplicateRun(candidate: ParsedActivityCandidate, existingRuns: RunnerRun[]): boolean {
  return !!findMatchingRun(candidate, existingRuns);
}

export async function parseActivityFiles(files: File[], existingRuns: RunnerRun[]): Promise<BatchParseResult> {
  const allCandidates: ParsedActivityCandidate[] = [];
  const failures: FileParseFailure[] = [];

  for (const file of files) {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    try {
      let parsed: ParsedActivityCandidate[] = [];
      if (ext === 'fit') {
        const buffer = await file.arrayBuffer();
        parsed = parseFitContent(buffer, file.name);
      } else if (ext === 'gpx') {
        const text = await file.text();
        parsed = parseGpxContent(text, file.name);
      } else if (ext === 'tcx') {
        const text = await file.text();
        parsed = parseTcxContent(text, file.name);
      } else if (ext === 'csv') {
        const text = await file.text();
        parsed = parseCsvContent(text, file.name);
      } else {
        throw new Error(`Nieobsługiwane rozszerzenie (.${ext || '?'}). Użyj GPX, TCX, FIT lub CSV.`);
      }
      allCandidates.push(...parsed);
    } catch (err) {
      failures.push({
        fileName: file.name,
        error: err instanceof Error ? err.message : 'Nieznany błąd odczytu pliku.',
      });
    }
  }

  const seenKeys = new Set<string>();
  const annotated = allCandidates.map((cand) => {
    const batchKey = `${cand.date}|${Math.round(cand.km * 10)}|${Math.round(cand.sec / 15)}`;
    const dupExisting = isDuplicateRun(cand, existingRuns);
    const dupBatch = seenKeys.has(batchKey);
    seenKeys.add(batchKey);
    return {
      ...cand,
      isDuplicate: dupExisting || dupBatch,
    };
  });

  annotated.sort((a, b) => b.date.localeCompare(a.date));

  return { candidates: annotated, failures };
}
