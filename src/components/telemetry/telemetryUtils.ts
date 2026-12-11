import type { HrSample, RunnerRun, TrackPoint } from '../../types/meteo';
import { calculateTrainingZones } from '../../utils/runnerMath';

export const TILE_SIZE = 256;
export const HR_ZONE_COLORS = ['#0ea5e9', '#16a34a', '#eab308', '#f97316', '#dc2626'] as const;

export interface NormalizedTelemetryPoint {
  sec: number;
  km?: number;
  hr: number;
  ele?: number;
  paceSec?: number;
}

export function lonToWorldX(lon: number, z: number): number {
  return ((lon + 180) / 360) * Math.pow(2, z) * TILE_SIZE;
}

export function latToWorldY(lat: number, z: number): number {
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const rad = (clamped * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, z) * TILE_SIZE;
}

export function getOsmTileUrl(z: number, x: number, y: number): string {
  return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
}

export function haversineKmLocal(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getZoneForHr(
  hr: number,
  zones: ReturnType<typeof calculateTrainingZones>
): { id: string; name: string; color: string } {
  if (zones.length < 5) return { id: 'Z2', name: 'Tlenowa', color: '#16a34a' };
  for (let i = zones.length - 1; i >= 0; i--) {
    if (hr >= zones[i].hrMin) {
      return { id: zones[i].id, name: zones[i].name, color: HR_ZONE_COLORS[i] || '#dc2626' };
    }
  }
  return { id: zones[0].id, name: zones[0].name, color: HR_ZONE_COLORS[0] };
}

export function interpolateHeatColor(ratio: number): string {
  const t = Math.max(0, Math.min(1, ratio));
  if (t < 0.33) {
    const k = t / 0.33;
    const r = Math.round(14 + k * (22 - 14));
    const g = Math.round(165 + k * (163 - 165));
    const b = Math.round(233 + k * (74 - 233));
    return `rgb(${r},${g},${b})`;
  }
  if (t < 0.66) {
    const k = (t - 0.33) / 0.33;
    const r = Math.round(22 + k * (234 - 22));
    const g = Math.round(163 + k * (179 - 163));
    const b = Math.round(74 + k * (8 - 74));
    return `rgb(${r},${g},${b})`;
  }
  const k = (t - 0.66) / 0.34;
  const r = Math.round(234 + k * (220 - 234));
  const g = Math.round(179 + k * (38 - 179));
  const b = Math.round(8 + k * (38 - 8));
  return `rgb(${r},${g},${b})`;
}

/**
 * Builds unified HR + elevation + smoothed instantaneous pace series for a run.
 */
export function buildTelemetrySeries(run: RunnerRun): NormalizedTelemetryPoint[] {
  let raw: NormalizedTelemetryPoint[] = [];

  if (run.hrSamples && run.hrSamples.length >= 2) {
    raw = run.hrSamples.map((s: HrSample) => ({
      sec: s.sec,
      km: s.km,
      hr: s.hr,
      ele: s.ele,
    }));
  } else {
    const tps = run.trackPoints || [];
    const hrPoints = tps.filter((p): p is TrackPoint & { hr: number } => Boolean(p.hr && p.hr > 30 && p.hr < 240));
    if (hrPoints.length >= 2) {
      let accKm = 0;
      let prevLat = hrPoints[0].lat;
      let prevLon = hrPoints[0].lon;
      const startMs = hrPoints[0].timeMs;
      raw = hrPoints.map((p, idx) => {
        if (idx > 0) {
          accKm += haversineKmLocal(prevLat, prevLon, p.lat, p.lon);
          prevLat = p.lat;
          prevLon = p.lon;
        }
        const km = p.distKm !== undefined ? p.distKm : accKm;
        const sec =
          startMs !== undefined && p.timeMs !== undefined && p.timeMs >= startMs
            ? Math.round((p.timeMs - startMs) / 1000)
            : Math.round((idx / Math.max(1, hrPoints.length - 1)) * (run.sec || 0));
        return { sec, km, hr: Math.round(p.hr), ele: p.ele };
      });
    } else {
      const splitsWithHr = (run.splits || []).filter((s) => s.avgHr && s.avgHr > 30);
      if (splitsWithHr.length >= 2) {
        let accSec = 0;
        raw = splitsWithHr.map((s) => {
          accSec += s.sec;
          return {
            sec: accSec,
            km: s.kmMarker,
            hr: s.avgHr as number,
            paceSec: s.paceSec > 0 ? s.paceSec : undefined,
          };
        });
        return raw;
      }
    }
  }

  if (raw.length < 2) return raw;

  // Compute smoothed paceSec using symmetric sliding window (~5% of track, clamped to [2, 10] samples)
  const hasKm = raw.some((p) => p.km !== undefined && p.km > 0);
  if (hasKm) {
    const win = Math.max(2, Math.min(10, Math.round(raw.length * 0.04)));
    for (let i = 0; i < raw.length; i++) {
      const a = Math.max(0, i - win);
      const b = Math.min(raw.length - 1, i + win);
      const dKm = (raw[b].km ?? 0) - (raw[a].km ?? 0);
      const dSec = raw[b].sec - raw[a].sec;
      if (dKm > 0.015 && dSec > 3) {
        const pace = Math.round(dSec / dKm);
        if (pace >= 130 && pace <= 660) {
          raw[i].paceSec = pace;
          continue;
        }
      }
      // Fallback to matching split pace if local GPS delta is too noisy or paused
      if (run.splits && run.splits.length > 0 && raw[i].km !== undefined) {
        const matchingSplit = run.splits.find((sp) => (raw[i].km as number) <= sp.kmMarker + 0.05);
        if (matchingSplit && matchingSplit.paceSec > 0) {
          raw[i].paceSec = matchingSplit.paceSec;
        }
      }
    }
  }

  return raw;
}
