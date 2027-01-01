/**
 * MeteoRun — warstwa dostawców prognozy pogody.
 *
 * Dostawcy:
 *  - weatherapi:  WeatherAPI.com z WŁASNYM kluczem użytkownika (localStorage).
 *                 Jedyny dostawca z AQI i oficjalnymi alertami; wywoływany wprost
 *                 z przeglądarki (API pozwala na CORS z kluczem w URL).
 *  - open-meteo:  darmowy, bez klucza (domyślny w trybie Auto), also pełni rolę
 *                 uzupełniacza dni poza zakresem dostawcy (wschód/zachód słońca, strefa czasowa).
 *  - yr-no:       MET Norway / yr.no, darmowy, bez klucza. Wywoływany wprost —
 *                 przeglądarka wysyła Origin/Referer, co MET akceptuje zamiast
 *                 własnego User-Agent (którego fetch() nie może ustawiać).
 *  - wttr.in:     darmowy, bez klucza (format j1; 3 dni prognozy + astronomia).
 *  - brightsky:   DWD "Bright Sky", darmowy, bez klucza (dane niemieckiej służby,
 *                  prognozy globalne, kody ikon DWD).
 *  - 7timer:      7Timer! CIVIL (model GFS), bez klucza. API nie wysyła nagłówków
 *                  CORS, więc zapytanie idzie przez naszego workera (`/7timer`).
 *
 * Każdy adapter normalizuje dane do formatu WeatherAPI (WeatherApiResponse), dzięki
 * czemu reszta aplikacji (wykresy, ostrzeżenia, panel biegacza) nie musi wiedzieć,
 * który dostawca odpowiedział. Dni poza zakresem dostawcy dopełnia Open-Meteo.
 */

import { WEATHER_CODE_TRANSLATIONS, WEATHER_ICONS, WEATHER_PROXY_BASE } from '../constants/weather';
import type {
  WeatherApiResponse,
  WeatherCondition,
  WeatherForecastDay,
  WeatherHour,
} from '../types/meteo';

// ---------------------------------------------------------------------------
// Identyfikatory i ustawienia dostawcy
// ---------------------------------------------------------------------------

export type WeatherProviderId =
  | 'auto'
  | 'weatherapi'
  | 'open-meteo'
  | 'yr-no'
  | 'wttr'
  | 'brightsky'
  | '7timer';

const LS_PROVIDER_KEY = 'meteoWeatherProvider';
const LS_API_KEY = 'meteoWeatherApiKey';

export const WEATHER_API_SIGNUP_URL = 'https://www.weatherapi.com/';

export interface WeatherProviderMeta {
  id: WeatherProviderId;
  label: string;
  desc: string;
  needsKey?: boolean;
}

export const PROVIDER_OPTIONS: WeatherProviderMeta[] = [
  {
    id: 'auto',
    label: 'Auto (z automatycznym fallbackiem)',
    desc: 'WeatherAPI (jeśli wpiszesz klucz), a następnie Open-Meteo, yr.no, wttr.in, Bright Sky i 7Timer — działa pierwszy dostawca, który odpowie.',
  },
  {
    id: 'weatherapi',
    label: 'WeatherAPI.com',
    desc: 'Prognoza 10 dni, jakość powietrza (AQI) i oficjalne alerty pogodowe. Wymaga darmowego klucza API wpisanego poniżej.',
    needsKey: true,
  },
  {
    id: 'open-meteo',
    label: 'Open-Meteo',
    desc: 'Darmowy, bez klucza. Prognoza godzinowa do 16 dni. Bez AQI i oficjalnych alertów.',
  },
  {
    id: 'yr-no',
    label: 'yr.no (MET Norway)',
    desc: 'Darmowa prognoza norweskiej służby meteorologicznej, bez klucza. Ok. 9–10 dni.',
  },
  {
    id: 'wttr',
    label: 'wttr.in',
    desc: 'Darmowy, bez klucza. Prognoza na 3 dni (co 3 h) wraz z fazami księżyca; dalsze dni dopełnia Open-Meteo.',
  },
  {
    id: 'brightsky',
    label: 'Bright Sky (DWD)',
    desc: 'Darmowe dane niemieckiej służby DWD, bez klucza. Najgęstsze w Niemczech, poza nimi prognoza globalna o niższej gęstości.',
  },
  {
    id: '7timer',
    label: '7Timer! (model GFS)',
    desc: 'Darmowy, bez klucza. 8 dni co 3 h (model NOAA GFS). Zapytania przechodzą przez naszego Workera (API bez CORS).',
  },
];

export function getActiveProviderLabel(id: string): string {
  return PROVIDER_OPTIONS.find((p) => p.id === id)?.label || id;
}

function safeLocalGet(key: string): string {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function safeLocalSet(key: string, value: string): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // quota / privacy mode — ignore
  }
}

const PROVIDER_IDS: WeatherProviderId[] = [
  'auto',
  'weatherapi',
  'open-meteo',
  'yr-no',
  'wttr',
  'brightsky',
  '7timer',
];

export function getWeatherProviderId(): WeatherProviderId {
  const raw = safeLocalGet(LS_PROVIDER_KEY);
  return (PROVIDER_IDS as string[]).includes(raw) ? (raw as WeatherProviderId) : 'auto';
}

export function setWeatherProviderId(id: WeatherProviderId): void {
  safeLocalSet(LS_PROVIDER_KEY, id === 'auto' ? '' : id);
}

export function getWeatherApiKey(): string {
  return safeLocalGet(LS_API_KEY).trim();
}

export function setWeatherApiKey(key: string): void {
  safeLocalSet(LS_API_KEY, key.trim());
}

const FREE_CHAIN: WeatherProviderId[] = ['open-meteo', 'yr-no', 'wttr', 'brightsky', '7timer'];

/** Ordered list of providers to try for the given preference. */
export function resolveProviderChain(preferred: WeatherProviderId, hasKey: boolean): WeatherProviderId[] {
  if (preferred === 'auto') return hasKey ? ['weatherapi', ...FREE_CHAIN] : FREE_CHAIN;
  if (preferred === 'weatherapi') return ['weatherapi'];
  return [preferred, 'open-meteo'];
}

// ---------------------------------------------------------------------------
// Pomocnicze — fetch, czasy, warunki
// ---------------------------------------------------------------------------

export class WeatherProviderError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'WeatherProviderError';
    this.status = status;
  }
}

function extractApiError(body: unknown): string {
  if (!body || typeof body !== 'object') return '';
  const obj = body as Record<string, unknown>;
  const err = obj.error;
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object') {
    const msg = (err as Record<string, unknown>).message;
    if (typeof msg === 'string') return msg;
  }
  if (typeof obj.reason === 'string') return obj.reason;
  if (typeof obj.message === 'string') return obj.message;
  return '';
}

export async function fetchJson<T>(url: string, opts: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<T> {
  const controller = new AbortController();
  const timer = opts.timeoutMs ? window.setTimeout(() => controller.abort(), opts.timeoutMs) : null;
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort();
    else opts.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    if (!res.ok) {
      const msg = extractApiError(body) || `HTTP ${res.status}`;
      throw new WeatherProviderError(msg, res.status);
    }
    if (body == null) throw new WeatherProviderError('Pusta lub nieprawidłowa odpowiedź API', res.status);
    return body as T;
  } finally {
    if (timer) window.clearTimeout(timer);
  }
}

function pad2(n: number): string {
  return String(Math.trunc(n)).padStart(2, '0');
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function num(v: unknown): number | undefined {
  if (typeof v === 'number' && isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v))) return Number(v);
  return undefined;
}

const COMPASS_DEG: Record<string, number> = {
  N: 0, NNE: 22, NE: 45, ENE: 67, E: 90, ESE: 112, SE: 135, SSE: 157,
  S: 180, SSW: 202, SW: 225, WSW: 247, W: 270, WNW: 292, NW: 315, NNW: 337,
};

export function compassToDeg(dir: unknown): number | undefined {
  if (typeof dir !== 'string') return undefined;
  const v = COMPASS_DEG[dir.trim().toUpperCase()];
  return typeof v === 'number' ? v : undefined;
}

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

// --- lokalne czasy (Intl, z obsługą stref i DST) ---------------------------

const dateFmtCache = new Map<string, Intl.DateTimeFormat>();
const hourFmtCache = new Map<string, Intl.DateTimeFormat>();

function getDateFmt(tz: string): Intl.DateTimeFormat {
  let fmt = dateFmtCache.get(tz);
  if (!fmt) {
    try {
      fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    } catch {
      fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' });
    }
    dateFmtCache.set(tz, fmt);
  }
  return fmt;
}

function getHourFmt(tz: string): Intl.DateTimeFormat {
  let fmt = hourFmtCache.get(tz);
  if (!fmt) {
    try {
      fmt = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    } catch {
      fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    }
    hourFmtCache.set(tz, fmt);
  }
  return fmt;
}

function fmtParts(fmt: Intl.DateTimeFormat, t: number): Record<string, string> {
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(new Date(t))) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  return parts;
}

export function localDateKey(t: number, tz: string): string {
  const parts = fmtParts(getDateFmt(tz), t);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function localHourFloat(t: number, tz: string): number {
  const parts = fmtParts(getHourFmt(tz), t);
  const h = Number(parts.hour ?? '0');
  const m = Number(parts.minute ?? '0');
  return h + m / 60;
}

/** '07:46' / '2026-12-30T07:46' → '07:46 AM' (format jak WeatherAPI). */
function toTwelveHour(iso: string | undefined): string {
  if (!iso) return '';
  const m = iso.match(/T(\d{2}):(\d{2})/);
  if (!m) return '';
  let h = Number(m[1]);
  const mm = m[2];
  const suffix = h >= 12 ? 'PM' : 'AM';
  h %= 12;
  if (h === 0) h = 12;
  return `${pad2(h)}:${mm} ${suffix}`;
}

/** 'HH:MM AM/PM' → minuty od północy; brak → null. */
function parseTwelveHour(s: string | undefined): number | null {
  if (!s) return null;
  const m = s.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (/PM/i.test(m[3])) h += 12;
  return h * 60 + Number(m[2]);
}

export function isDaytime(t: number, tz: string, sunrise?: string, sunset?: string): boolean {
  const rise = parseTwelveHour(sunrise ? toTwelveHour(sunrise) : sunrise);
  const set = parseTwelveHour(sunset ? toTwelveHour(sunset) : sunset);
  if (rise == null || set == null) {
    const h = Math.floor(localHourFloat(t, tz));
    return h >= 7 && h < 19;
  }
  const parts = fmtParts(getHourFmt(tz), t);
  const minutes = Number(parts.hour ?? '0') * 60 + Number(parts.minute ?? '0');
  return minutes >= rise && minutes < set;
}

function nowLocalString(tz: string): string {
  const t = Date.now();
  return `${localDateKey(t, tz)} ${pad2(Math.floor(localHourFloat(t, tz)))}:${pad2(localHourFloat(t, tz) % 1 * 60)}`;
}

// --- fazy księżyca ----------------------------------------------------------

const SYNODIC_MS = 29.530588853 * 86400000;
const KNOWN_NEW_MOON_UTC = Date.UTC(2000, 0, 6, 18, 14);

/** Frakcja synodycznego cyklu (0 = nów, 0.5 = pełnia). */
function moonPhaseFraction(t: number): number {
  const days = (t - KNOWN_NEW_MOON_UTC) / 86400000;
  const cycle = 29.530588853;
  return ((((days % cycle) + cycle) % cycle) / cycle);
}

/** Procent oświetlenia tarczy (0-100) — przybliżenie geometryczne fazy. */
export function moonIlluminationPercent(t: number): number {
  return Math.round(((1 - Math.cos(2 * Math.PI * moonPhaseFraction(t))) / 2) * 100);
}

/** Dzień cyklu księżyca (1-30). */
export function moonCycleDay(t: number): number {
  return Math.min(30, Math.floor(moonPhaseFraction(t) * 29.530588853) + 1);
}

/** Etykieta fazy księżyca (angielska, title-case — sprowadzana do lowercase w MOON_PHASES). */
export function moonPhaseLabel(t: number): string {
  const phase = moonPhaseFraction(t);
  if (phase < 0.033 || phase >= 0.967) return 'New Moon';
  if (phase < 0.217) return 'Waxing Crescent';
  if (phase < 0.283) return 'First Quarter';
  if (phase < 0.467) return 'Waxing Gibbous';
  if (phase < 0.533) return 'Full Moon';
  if (phase < 0.717) return 'Waning Gibbous';
  if (phase < 0.783) return 'Last Quarter';
  return 'Waning Crescent';
}

// ---条件 (kody WeatherAPI) ----------------------------------------------------

export function buildCondition(code: number, isDay: boolean): WeatherCondition {
  const safe = WEATHER_CODE_TRANSLATIONS[code] ? code : 1006;
  const variant = isDay ? 'day' : 'night';
  const text = WEATHER_CODE_TRANSLATIONS[safe][variant] || WEATHER_CODE_TRANSLATIONS[safe].day;
  const iconName = WEATHER_ICONS[safe]?.[variant] || WEATHER_ICONS[safe]?.day || '119.svg';
  return {
    code: safe,
    text,
    icon: `//cdn.weatherapi.com/weather/64x64/${variant}/${iconName.replace('.svg', '.png')}`,
  };
}

/** WMO weather code (Open-Meteo, 7Timer częściowo) → kod WeatherAPI. */
export function mapWmoToWeatherApiCode(wmo: number): number {
  if (wmo === 0) return 1000;
  if (wmo === 1 || wmo === 2) return 1003;
  if (wmo === 3) return 1006;
  if (wmo === 45 || wmo === 48) return wmo === 45 ? 1030 : 1147;
  if (wmo === 51 || wmo === 53 || wmo === 55) return 1153;
  if (wmo === 56 || wmo === 57) return 1168;
  if (wmo === 61) return 1183;
  if (wmo === 63) return 1189;
  if (wmo === 65) return 1195;
  if (wmo === 66 || wmo === 67) return 1198;
  if (wmo === 71) return 1213;
  if (wmo === 73) return 1219;
  if (wmo === 75) return 1225;
  if (wmo === 77) return 1237;
  if (wmo === 80) return 1240;
  if (wmo === 81) return 1243;
  if (wmo === 82) return 1246;
  if (wmo === 85) return 1255;
  if (wmo === 86) return 1258;
  if (wmo === 95) return 1273;
  if (wmo === 96 || wmo === 99) return 1276;
  return 1006;
}

// ---------------------------------------------------------------------------
// Normalizacja: punkty natywne → dni prognozy (24 h/dzień, agregacje dobowe)
// ---------------------------------------------------------------------------

interface NativePoint {
  /** Chwila absolutna (epoch ms UTC). */
  t: number;
  /** Kod warunki w konwencji WeatherAPI. */
  code: number;
  temp?: number;
  feels?: number;
  /** km/h */
  wind?: number;
  windDir?: number;
  /** km/h */
  gust?: number;
  /** hPa */
  pressure?: number;
  /** mm na godzinę (tempo opadu). */
  precipRate?: number;
  /** % */
  precipProb?: number;
  /** % */
  humidity?: number;
  dew?: number;
  /** % zachmurzenia */
  cloud?: number;
  uv?: number;
  /** Świadome rozstrzygnięcie dzień/noc przez dostawcę (np. typ pogody 7Timer "…day/night"). */
  isDayOverride?: boolean;
}

interface DayAstro {
  sunrise?: string;
  sunset?: string;
  moonrise?: string;
  moonset?: string;
  moonPhase?: string;
  moonIllumination?: number;
}

interface OpenMeteoSupplement {
  tz: string;
  utcOffsetSec: number;
  daily: Array<{ date: string; sunrise?: string; sunset?: string }>;
}

interface BuildForecastOptions {
  lat: number;
  lon: number;
  tz: string;
  supplement?: OpenMeteoSupplement | null;
  resolveAstro?: (dateKey: string) => DayAstro | undefined;
  /** Maksymalna liczba dni (wliczając dzisiaj). Domyślnie 11. */
  maxDays?: number;
}

interface InterpolatedSample {
  code: number;
  temp: number;
  feels?: number;
  wind?: number;
  windDir?: number;
  gust?: number;
  pressure?: number;
  precipRate?: number;
  precipProb?: number;
  humidity?: number;
  dew?: number;
  isDayOverride?: boolean;
}

function lerp(a: number, b: number, f: number): number {
  return a + (b - a) * f;
}

function sampleAtHour(dayPoints: NativePoint[], tz: string, hour: number): InterpolatedSample | null {
  if (!dayPoints.length) return null;
  const items = dayPoints.map((p) => ({ p, hf: localHourFloat(p.t, tz) }));
  // Punkt dokładnie w tej godzinie?
  const exact = items.find((it) => Math.abs(it.hf - hour) < 0.01);
  if (exact && items.length === 1) {
    const p = exact.p;
    return { code: p.code, temp: p.temp ?? 0, feels: p.feels, wind: p.wind, windDir: p.windDir, gust: p.gust, pressure: p.pressure, precipRate: p.precipRate, precipProb: p.precipProb, humidity: p.humidity, dew: p.dew, isDayOverride: p.isDayOverride };
  }
  // Znajdź otaczające punkty (hf niemonotoniczne przy DST — przyjmujemy monotoniczność w ramach dnia).
  let prev = items[0];
  let next = items[items.length - 1];
  for (let i = 0; i < items.length - 1; i++) {
    if (items[i].hf <= hour && hour <= items[i + 1].hf) {
      prev = items[i];
      next = items[i + 1];
      break;
    }
  }
  if (hour <= items[0].hf) { prev = next = items[0]; }
  if (hour >= items[items.length - 1].hf) { prev = next = items[items.length - 1]; }
  const span = next.hf - prev.hf;
  const f = span > 0.01 ? Math.min(1, Math.max(0, (hour - prev.hf) / span)) : 0;
  const a = prev.p;
  const b = next.p;
  const blend = (x?: number, y?: number): number | undefined => {
    if (x == null && y == null) return undefined;
    if (x == null) return y;
    if (y == null) return x;
    return lerp(x, y, f);
  };
  // Warunek i prawdopodobieństwo opadów: najbliższy punkt (dyskretne).
  const nearest = Math.abs(prev.hf - hour) <= Math.abs(next.hf - hour) ? a : b;
  return {
    code: nearest.code,
    temp: blend(a.temp, b.temp) ?? nearest.temp ?? 0,
    feels: blend(a.feels, b.feels),
    wind: blend(a.wind, b.wind),
    windDir: blend(a.windDir, b.windDir),
    gust: blend(a.gust, b.gust),
    pressure: blend(a.pressure, b.pressure),
    precipRate: nearest.precipRate,
    precipProb: nearest.precipProb,
    humidity: blend(a.humidity, b.humidity),
    dew: blend(a.dew, b.dew),
    isDayOverride: nearest.isDayOverride,
  };
}

function makeLocation(
  name: string | undefined,
  lat: number,
  lon: number,
  tzId: string,
  region?: string,
  country?: string
): WeatherApiResponse['location'] {
  return {
    name: name && name.trim() ? name.trim() : `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
    region: region || '',
    country: country || '',
    lat,
    lon,
    tz_id: tzId,
    localtime: nowLocalString(tzId),
  };
}

function buildForecastFromPoints(points: NativePoint[], opts: BuildForecastOptions): WeatherForecastDay[] {
  const { tz, supplement, maxDays = 11 } = opts;
  const resolveAstro =
    opts.resolveAstro ||
    ((dateKey: string): DayAstro | undefined => {
      const d = supplement?.daily?.find((x) => x.date === dateKey);
      return d ? { sunrise: d.sunrise, sunset: d.sunset } : undefined;
    });

  const sorted = [...points].sort((a, b) => a.t - b.t);
  const byDate = new Map<string, NativePoint[]>();
  for (const p of sorted) {
    const key = localDateKey(p.t, tz);
    const arr = byDate.get(key);
    if (arr) arr.push(p);
    else byDate.set(key, [p]);
  }

  const dates = [...byDate.keys()].sort();
  const forecastday: WeatherForecastDay[] = [];

  for (const dateKey of dates) {
    if (forecastday.length >= maxDays) break;
    const dayPoints = byDate.get(dateKey)!;
    const astro = resolveAstro(dateKey);
    const hours: WeatherHour[] = [];
    let noonSample: InterpolatedSample | null = null;

    for (let h = 0; h < 24; h++) {
      const sample = sampleAtHour(dayPoints, tz, h);
      if (!sample) continue;
      if (h === 13) noonSample = sample;
      const tApprox = Date.parse(`${dateKey}T${pad2(h)}:00:00Z`);
      const day = sample.isDayOverride ?? isDaytime(tApprox, tz, astro?.sunrise, astro?.sunset);
      hours.push({
        time: `${dateKey}T${pad2(h)}:00`,
        temp_c: round1(sample.temp),
        feelslike_c: round1(sample.feels ?? sample.temp),
        wind_kph: Math.round(sample.wind ?? 0),
        wind_degree: sample.windDir != null ? Math.round(sample.windDir) : undefined,
        gust_kph: sample.gust != null ? Math.round(sample.gust) : undefined,
        pressure_mb: sample.pressure != null ? Math.round(sample.pressure) : undefined,
        precip_mm: round1(sample.precipRate ?? 0),
        chance_of_rain: sample.precipProb != null ? Math.round(sample.precipProb) : undefined,
        humidity: Math.round(sample.humidity ?? 0),
        dewpoint_c: sample.dew != null ? round1(sample.dew) : undefined,
        is_day: day ? 1 : 0,
        condition: buildCondition(sample.code, day),
      });
    }
    if (!hours.length) continue;

    const temps = hours.map((x) => x.temp_c);
    const maxT = Math.max(...temps);
    const minT = Math.min(...temps);
    const maxWind = Math.max(...hours.map((x) => x.wind_kph));
    const totalPrecip = hours.reduce((acc, x) => acc + (x.precip_mm || 0), 0);
    const chances = hours.map((x) => x.chance_of_rain).filter((x): x is number => x != null);
    const dayIsDay = isDaytime(Date.parse(`${dateKey}T13:00:00Z`), tz, astro?.sunrise, astro?.sunset);

    forecastday.push({
      date: dateKey,
      day: {
        maxtemp_c: round1(maxT),
        mintemp_c: round1(minT),
        maxwind_kph: Math.round(maxWind),
        totalprecip_mm: round1(totalPrecip),
        daily_chance_of_rain: chances.length ? Math.round(Math.max(...chances)) : undefined,
        condition: buildCondition(noonSample ? noonSample.code : 1006, dayIsDay),
      },
      astro: (() => {
        const noonT = Date.parse(`${dateKey}T12:00:00Z`);
        return {
          sunrise: astro?.sunrise ? toTwelveHour(astro.sunrise) || astro.sunrise : '',
          sunset: astro?.sunset ? toTwelveHour(astro.sunset) || astro.sunset : '',
          moonrise: astro?.moonrise || '',
          moonset: astro?.moonset || '',
          moon_phase: astro?.moonPhase || moonPhaseLabel(noonT),
          moon_illumination: astro?.moonIllumination ?? moonIlluminationPercent(noonT),
          moon_cycle_day: moonCycleDay(noonT),
        };
      })(),
      hour: hours,
    });
  }

  return forecastday;
}

// ---------------------------------------------------------------------------
// Uzupełnienie Open-Meteo: strefa czasowa + wschód/zachód słońca
// ---------------------------------------------------------------------------

interface OpenMeteoSupplementResponse {
  timezone?: string;
  utc_offset_seconds?: number;
  daily?: { time?: string[]; sunrise?: string[]; sunset?: string[] };
}

export async function fetchOpenMeteoSupplement(
  lat: number,
  lon: number,
  signal?: AbortSignal
): Promise<OpenMeteoSupplement | null> {
  try {
    const data = await fetchJson<OpenMeteoSupplementResponse>(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
        '&daily=sunrise,sunset&forecast_days=16&timezone=auto',
      { signal, timeoutMs: 6000 }
    );
    const times = data?.daily?.time || [];
    if (!times.length) return null;
    const sunrise = data?.daily?.sunrise || [];
    const sunset = data?.daily?.sunset || [];
    return {
      tz: data?.timezone || deviceTimeZone(),
      utcOffsetSec: typeof data?.utc_offset_seconds === 'number' ? data.utc_offset_seconds : 0,
      daily: times.map((date, i) => ({ date, sunrise: sunrise[i], sunset: sunset[i] })),
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Dopełnienie prognozy do 10 nadchodzących dni (Open-Meteo, bez klucza)
// ---------------------------------------------------------------------------

interface OpenMeteoDailyExtendResponse {
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    wind_speed_10m_max?: number[];
    precipitation_sum?: number[];
    precipitation_probability_max?: number[];
  };
}

export async function extendForecastToTenUpcomingDays(data: WeatherApiResponse): Promise<WeatherApiResponse> {
  const existingDays = data.forecast?.forecastday || [];
  const todayDateStr = data.location?.localtime?.slice(0, 10) || existingDays[0]?.date || '';
  const existingUpcomingCount = existingDays.filter((d) => d.date !== todayDateStr).length;
  if (existingUpcomingCount >= 10) return data;

  const lat = data.location?.lat;
  const lon = data.location?.lon;
  if (typeof lat !== 'number' || typeof lon !== 'number') return data;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,precipitation_sum,precipitation_probability_max' +
        '&forecast_days=12&timezone=auto',
      { signal: controller.signal }
    );
    if (!res.ok) return data;
    const om = (await res.json()) as OpenMeteoDailyExtendResponse;
    const times = om.daily?.time || [];
    if (times.length === 0) return data;

    const existingDates = new Set(existingDays.map((d) => d.date));
    const lastKnownDate = existingDays[existingDays.length - 1]?.date || '';
    const extras: WeatherForecastDay[] = [];
    const fallbackAstro = existingDays[existingDays.length - 1]?.astro || {
      sunrise: '06:30 AM',
      sunset: '05:30 PM',
      moonrise: '',
      moonset: '',
      moon_phase: 'Waxing Crescent',
    };

    for (let i = 0; i < times.length && existingUpcomingCount + extras.length < 10; i++) {
      const dateStr = times[i];
      if (!dateStr || dateStr === todayDateStr || existingDates.has(dateStr) || (lastKnownDate && dateStr <= lastKnownDate)) continue;
      const wmo = om.daily?.weather_code?.[i] ?? 3;
      const waCode = mapWmoToWeatherApiCode(wmo);
      const iconName = WEATHER_ICONS[waCode]?.day || '119.svg';
      const iconPng = iconName.replace('.svg', '.png');
      const textPl = WEATHER_CODE_TRANSLATIONS[waCode]?.day || 'Pochmurno';

      extras.push({
        date: dateStr,
        day: {
          maxtemp_c: Number(om.daily?.temperature_2m_max?.[i] ?? 0),
          mintemp_c: Number(om.daily?.temperature_2m_min?.[i] ?? 0),
          maxwind_kph: Math.round(Number(om.daily?.wind_speed_10m_max?.[i] ?? 0)),
          totalprecip_mm: Number(om.daily?.precipitation_sum?.[i] ?? 0),
          daily_chance_of_rain: Math.round(Number(om.daily?.precipitation_probability_max?.[i] ?? 0)),
          condition: { code: waCode, text: textPl, icon: `//cdn.weatherapi.com/weather/64x64/day/${iconPng}` },
        },
        astro: fallbackAstro,
        hour: [],
      });
    }

    if (extras.length === 0) return data;
    return {
      ...data,
      forecast: { forecastday: [...existingDays, ...extras] },
    };
  } catch {
    return data;
  } finally {
    window.clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Dostawca: WeatherAPI.com (własny klucz użytkownika, wywołanie wprost)
// ---------------------------------------------------------------------------

function mapWeatherApiError(raw: string, status?: number): string {
  if (status === 401 || status === 403 || /invalid key|api key|unauthorized/i.test(raw)) {
    return 'Nieprawidłowy klucz WeatherAPI. Sprawdź go w Ustawienia → Pogoda.';
  }
  if (/no matching location/i.test(raw)) {
    return 'Nie znaleziono takiego miasta. Sprawdź pisownię lub wybierz podpowiedź z listy.';
  }
  if (/quota|limit|exceeded/i.test(raw)) {
    return 'Przekroczono limit zapytań WeatherAPI na tym kluczu. Spróbuj później lub wybierz innego dostawcę.';
  }
  return raw || 'WeatherAPI zwróciło błąd';
}

export async function fetchWeatherApiForecast(
  key: string,
  q: string,
  opts: { signal?: AbortSignal } = {}
): Promise<WeatherApiResponse> {
  const url =
    `https://api.weatherapi.com/v1/forecast.json?key=${encodeURIComponent(key.trim())}` +
    `&q=${encodeURIComponent(q)}&days=10&aqi=yes&alerts=yes&lang=pl`;
  try {
    const data = await fetchJson<WeatherApiResponse & { error?: { message?: string } }>(url, {
      ...opts,
      timeoutMs: 9000,
    });
    if (data.error) throw new WeatherProviderError(mapWeatherApiError(data.error.message || ''), 200);
    if (!data.forecast?.forecastday?.length) throw new WeatherProviderError('WeatherAPI: pusta prognoza', 200);
    return { ...data, provider: 'weatherapi' };
  } catch (err) {
    if (err instanceof WeatherProviderError) {
      throw new Error(err.status === 401 || err.status === 403 ? mapWeatherApiError('', err.status) : err.message);
    }
    throw err;
  }
}

export interface WeatherApiSearchItem {
  id?: number;
  name: string;
  region?: string;
  country?: string;
  lat: number;
  lon: number;
}

export async function searchWeatherApi(
  key: string,
  query: string,
  signal?: AbortSignal
): Promise<WeatherApiSearchItem[]> {
  const url =
    `https://api.weatherapi.com/v1/search.json?key=${encodeURIComponent(key.trim())}&q=${encodeURIComponent(query)}`;
  try {
    const list = await fetchJson<WeatherApiSearchItem[]>(url, { signal, timeoutMs: 7000 });
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Dostawca: Open-Meteo (bez klucza)
// ---------------------------------------------------------------------------

interface OpenMeteoForecastResponse {
  timezone?: string;
  utc_offset_seconds?: number;
  current?: Record<string, number | string | undefined>;
  current_units?: Record<string, string>;
  hourly?: {
    time?: string[];
    temperature_2m?: (number | null)[];
    apparent_temperature?: (number | null)[];
    precipitation?: (number | null)[];
    precipitation_probability?: (number | null)[];
    weather_code?: (number | null)[];
    wind_speed_10m?: (number | null)[];
    wind_direction_10m?: (number | null)[];
    wind_gusts_10m?: (number | null)[];
    pressure_msl?: (number | null)[];
    relative_humidity_2m?: (number | null)[];
    dew_point_2m?: (number | null)[];
    cloud_cover?: (number | null)[];
    is_day?: number[];
  };
  daily?: {
    time?: string[];
    sunrise?: string[];
    sunset?: string[];
  };
}

export interface ProviderContext {
  displayName?: string;
  region?: string;
  country?: string;
  signal?: AbortSignal;
}

export async function fetchOpenMeteoForecast(lat: number, lon: number, ctx: ProviderContext = {}): Promise<WeatherApiResponse> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,dew_point_2m,uv_index' +
    '&hourly=temperature_2m,apparent_temperature,precipitation,precipitation_probability,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl,relative_humidity_2m,dew_point_2m,cloud_cover,is_day' +
    '&daily=sunrise,sunset&timezone=auto&forecast_days=16&wind_speed_unit=kmh';
  const data = await fetchJson<OpenMeteoForecastResponse>(url, { ...ctx, timeoutMs: 9000 });

  const tz = data.timezone || deviceTimeZone();
  const offsetSec = typeof data.utc_offset_seconds === 'number' ? data.utc_offset_seconds : 0;

  const times = data.hourly?.time || [];
  const points: NativePoint[] = [];
  for (let i = 0; i < times.length; i++) {
    const iso = times[i];
    if (!iso) continue;
    const t = Date.parse(`${iso}:00Z`) - offsetSec * 1000;
    if (!isFinite(t)) continue;
    const temp = num(data.hourly?.temperature_2m?.[i]);
    if (temp == null) continue;
    points.push({
      t,
      code: mapWmoToWeatherApiCode(num(data.hourly?.weather_code?.[i]) ?? 3),
      temp,
      feels: num(data.hourly?.apparent_temperature?.[i]),
      wind: num(data.hourly?.wind_speed_10m?.[i]),
      windDir: num(data.hourly?.wind_direction_10m?.[i]),
      gust: num(data.hourly?.wind_gusts_10m?.[i]),
      pressure: num(data.hourly?.pressure_msl?.[i]),
      precipRate: num(data.hourly?.precipitation?.[i]) ?? 0,
      precipProb: num(data.hourly?.precipitation_probability?.[i]),
      humidity: num(data.hourly?.relative_humidity_2m?.[i]),
      dew: num(data.hourly?.dew_point_2m?.[i]),
      cloud: num(data.hourly?.cloud_cover?.[i]),
    });
  }
  if (!points.length) throw new Error('Open-Meteo: brak danych prognozy');

  const supplement: OpenMeteoSupplement = {
    tz,
    utcOffsetSec: offsetSec,
    daily: (data.daily?.time || []).map((date, i) => ({
      date,
      sunrise: data.daily?.sunrise?.[i],
      sunset: data.daily?.sunset?.[i],
    })),
  };

  const forecastday = buildForecastFromPoints(points, { lat, lon, tz, supplement });
  if (!forecastday.length) throw new Error('Open-Meteo: brak dni prognozy');

  const cur = data.current || {};
  const nowT = Date.now();
  const curIsDay = num(cur.is_day) === 1 || isDaytime(nowT, tz, supplement.daily[0]?.sunrise, supplement.daily[0]?.sunset);
  const curCode = mapWmoToWeatherApiCode(num(cur.weather_code) ?? 3);
  const todayAstro = supplement.daily.find((d) => d.date === localDateKey(nowT, tz));

  return {
    location: makeLocation(ctx.displayName, lat, lon, tz, ctx.region, ctx.country),
    current: {
      temp_c: round1(num(cur.temperature_2m) ?? 0),
      feelslike_c: round1(num(cur.apparent_temperature) ?? num(cur.temperature_2m) ?? 0),
      wind_kph: Math.round(num(cur.wind_speed_10m) ?? 0),
      wind_degree: num(cur.wind_direction_10m) != null ? Math.round(num(cur.wind_direction_10m)!) : undefined,
      gust_kph: num(cur.wind_gusts_10m) != null ? Math.round(num(cur.wind_gusts_10m)!) : undefined,
      pressure_mb: Math.round(num(cur.pressure_msl) ?? 1013),
      precip_mm: round1(num(cur.precipitation) ?? 0),
      humidity: Math.round(num(cur.relative_humidity_2m) ?? 0),
      cloud: num(cur.cloud_cover) != null ? Math.round(num(cur.cloud_cover)!) : undefined,
      dewpoint_c: num(cur.dew_point_2m) != null ? round1(num(cur.dew_point_2m)!) : undefined,
      uv: Math.round(num(cur.uv_index) ?? 0),
      is_day: curIsDay ? 1 : 0,
      condition: buildCondition(curCode, curIsDay),
    },
    forecast: { forecastday },
    provider: 'open-meteo',
  };
}

// ---------------------------------------------------------------------------
// Dostawca: yr.no / MET Norway (bez klucza, wprost z przeglądarki)
// ---------------------------------------------------------------------------

interface YrNoDetails {
  air_temperature?: number;
  apparent_air_temperature?: number;
  relative_humidity?: number;
  dew_point_temperature?: number;
  air_pressure_at_sea_level?: number;
  cloud_area_fraction?: number;
  wind_speed?: number; // m/s
  wind_from_direction?: number;
  ultraviolet_index_clear_sky?: number;
}

interface YrNoResponse {
  properties?: {
    timeseries?: Array<{
      time?: string;
      data?: {
        instant?: { details?: YrNoDetails };
        next_1_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } };
        next_6_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } };
      };
    }>;
  };
}

const YR_SYMBOL_TO_WA: Record<string, number> = {
  clearsky: 1000,
  fair: 1003,
  partlycloudy: 1003,
  cloudy: 1009,
  fog: 1135,
  lightrain: 1183,
  rain: 1189,
  heavyrain: 1195,
  lightrainshowers: 1240,
  rainshowers: 1243,
  heavyrainshowers: 1246,
  lightrainandthunder: 1273,
  rainandthunder: 1276,
  heavyrainandthunder: 1276,
  lightrainshowersandthunder: 1273,
  rainshowersandthunder: 1276,
  heavyrainshowersandthunder: 1276,
  lightrain_sleet: 1198,
  rain_sleet: 1201,
  heavyrain_sleet: 1201,
  lightrainshowers_sleet: 1249,
  rainshowers_sleet: 1252,
  heavyrainshowers_sleet: 1252,
  lightsnow: 1213,
  snow: 1219,
  heavysnow: 1225,
  lightsnowshowers: 1255,
  snowshowers: 1258,
  heavysnowshowers: 1258,
  lightsnowandthunder: 1279,
  snowandthunder: 1282,
  heavysnowandthunder: 1282,
  lightsnowshowersandthunder: 1279,
  snowshowersandthunder: 1282,
  heavysnowshowersandthunder: 1282,
};

export function mapYrSymbol(symbol: string | undefined): number {
  const s = (symbol || '').toLowerCase().trim();
  if (!s) return 1006;
  const base = s.replace(/_(day|night)$/, '');
  const direct = YR_SYMBOL_TO_WA[base];
  if (direct != null) return direct;
  if (s.includes('thunder')) return s.includes('snow') ? 1279 : 1273;
  if (s.includes('sleet')) return 1249;
  if (s.includes('snow')) return s.startsWith('heavy') ? 1225 : s.includes('shower') ? 1255 : 1213;
  if (s.includes('rain')) return s.startsWith('heavy') ? 1195 : s.includes('shower') ? 1243 : 1189;
  if (s.includes('fog')) return 1135;
  if (s.includes('cloudy')) return s.startsWith('partly') ? 1003 : 1009;
  if (s.includes('clear') || s.includes('fair')) return 1000;
  return 1006;
}

export async function fetchYrNoForecast(lat: number, lon: number, ctx: ProviderContext = {}): Promise<WeatherApiResponse> {
  const supplement = await fetchOpenMeteoSupplement(lat, lon, ctx.signal);
  const tz = supplement?.tz || deviceTimeZone();

  const data = await fetchJson<YrNoResponse>(
    `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`,
    { ...ctx, timeoutMs: 9000 }
  );
  const series = data?.properties?.timeseries || [];
  const points: NativePoint[] = [];
  for (const entry of series) {
    const t = entry.time ? Date.parse(entry.time) : NaN;
    if (!isFinite(t)) continue;
    const det = entry.data?.instant?.details || {};
    const n1 = entry.data?.next_1_hours;
    const n6 = entry.data?.next_6_hours;
    const symbol = n1?.summary?.symbol_code || n6?.summary?.symbol_code;
    const precipRate = num(n1?.details?.precipitation_amount);
    const temp = num(det.air_temperature);
    if (temp == null) continue;
    points.push({
      t,
      code: mapYrSymbol(symbol),
      temp,
      feels: num(det.apparent_air_temperature),
      humidity: num(det.relative_humidity),
      dew: num(det.dew_point_temperature),
      pressure: num(det.air_pressure_at_sea_level),
      wind: det.wind_speed != null ? det.wind_speed * 3.6 : undefined,
      windDir: num(det.wind_from_direction),
      gust: undefined,
      cloud: num(det.cloud_area_fraction),
      precipRate: precipRate ?? undefined,
      uv: num(det.ultraviolet_index_clear_sky),
    });
  }
  if (!points.length) throw new Error('yr.no: brak danych prognozy');

  const forecastday = buildForecastFromPoints(points, { lat, lon, tz, supplement });
  if (!forecastday.length) throw new Error('yr.no: brak dni prognozy');

  const nowT = Date.now();
  let nearest = points[0];
  let bestDist = Math.abs(points[0].t - nowT);
  for (const p of points) {
    const d = Math.abs(p.t - nowT);
    if (d < bestDist) { bestDist = d; nearest = p; }
  }
  const todayAstro = supplement?.daily?.find((d) => d.date === localDateKey(nowT, tz));
  const curIsDay = isDaytime(nowT, tz, todayAstro?.sunrise, todayAstro?.sunset);

  return {
    location: makeLocation(ctx.displayName, lat, lon, tz, ctx.region, ctx.country),
    current: {
      temp_c: round1(nearest.temp ?? 0),
      feelslike_c: round1(nearest.feels ?? nearest.temp ?? 0),
      wind_kph: Math.round(nearest.wind ?? 0),
      wind_degree: nearest.windDir != null ? Math.round(nearest.windDir) : undefined,
      gust_kph: nearest.gust != null ? Math.round(nearest.gust) : undefined,
      pressure_mb: Math.round(nearest.pressure ?? 1013),
      precip_mm: round1(nearest.precipRate ?? 0),
      humidity: Math.round(nearest.humidity ?? 0),
      cloud: nearest.cloud != null ? Math.round(nearest.cloud) : undefined,
      dewpoint_c: nearest.dew != null ? round1(nearest.dew) : undefined,
      uv: Math.round(nearest.uv ?? 0),
      is_day: curIsDay ? 1 : 0,
      condition: buildCondition(nearest.code, curIsDay),
    },
    forecast: { forecastday },
    provider: 'yr-no',
  };
}

// ---------------------------------------------------------------------------
// Dostawca: wttr.in (bez klucza, format j1)
// ---------------------------------------------------------------------------

/** Kody WorldWeatherOnline (wttr.in) → kody WeatherAPI. */
const WWO_TO_WA: Record<number, number> = {
  113: 1000, 116: 1003, 119: 1006, 122: 1009, 143: 1030, 149: 1030,
  176: 1063, 179: 1066, 182: 1069, 185: 1072, 200: 1087,
  227: 1114, 230: 1117, 248: 1135, 260: 1147,
  263: 1150, 266: 1153, 281: 1168, 284: 1171,
  293: 1180, 296: 1183, 299: 1186, 302: 1189, 305: 1192, 308: 1195,
  311: 1198, 314: 1201, 317: 1204, 320: 1207,
  323: 1210, 326: 1213, 329: 1216, 332: 1219, 335: 1222, 338: 1225,
  350: 1237, 353: 1240, 356: 1243, 359: 1246,
  362: 1249, 365: 1252, 368: 1255, 371: 1258,
  374: 1261, 377: 1264,
  386: 1273, 389: 1276, 392: 1279, 395: 1282,
};

export function mapWwoToWeatherApiCode(code: number): number {
  const direct = WWO_TO_WA[code];
  if (direct != null) return direct;
  // Fallback heurystyczny po dziesiątkach.
  if (code >= 386) return 1276;
  if (code >= 374) return 1261;
  if (code >= 368) return 1255;
  if (code >= 362) return 1249;
  if (code >= 353) return 1243;
  if (code >= 350) return 1237;
  if (code >= 323) return 1219;
  if (code >= 317) return 1204;
  if (code >= 311) return 1198;
  if (code >= 293) return 1189;
  if (code >= 281) return 1168;
  if (code >= 263) return 1153;
  if (code >= 248) return 1135;
  if (code >= 200) return 1087;
  if (code >= 176) return 1063;
  if (code >= 143) return 1030;
  if (code >= 122) return 1009;
  if (code >= 119) return 1006;
  if (code >= 116) return 1003;
  return 1000;
}

interface WttrHourly {
  time?: string;
  tempC?: string;
  FeelsLikeC?: string;
  windspeedKmph?: string;
  winddirDegree?: string;
  WindGustKmph?: string;
  pressure?: string;
  precipMM?: string;
  chanceofrain?: string;
  humidity?: string;
  DewPointC?: string;
  cloudcover?: string;
  weatherCode?: string;
  visibility?: string;
}

interface WttrResponse {
  current_condition?: Array<{
    temp_C?: string;
    FeelsLikeC?: string;
    windspeedKmph?: string;
    winddirDegree?: string;
    pressure?: string;
    precipMM?: string;
    humidity?: string;
    uvIndex?: string;
    weatherCode?: string;
    visibility?: string;
    cloudcover?: string;
    observation_time?: string;
  }>;
  weather?: Array<{
    date?: string;
    maxtempC?: string;
    mintempC?: string;
    uvIndex?: string;
    astronomy?: Array<{
      sunrise?: string;
      sunset?: string;
      moonrise?: string;
      moonset?: string;
      moon_phase?: string;
      moon_illumination?: string;
    }>;
    hourly?: WttrHourly[];
  }>;
}

export async function fetchWttrForecast(lat: number, lon: number, ctx: ProviderContext = {}): Promise<WeatherApiResponse> {
  const data = await fetchJson<WttrResponse>(`https://wttr.in/${lat},${lon}?format=j1`, { ...ctx, timeoutMs: 9000 });
  const days = data.weather || [];
  if (!days.length) throw new Error('wttr.in: brak danych prognozy');

  // wttr.in podaje czasy lokalne dla lokalizacji (bez przesunięcia UTC).
  // Traktujemy je jako "czas ściany" w pseudo-strefie UTC, żeby grupowanie działało spójnie.
  const tz = 'UTC';
  const points: NativePoint[] = [];
  const astroByDate = new Map<string, DayAstro>();

  for (const day of days) {
    const dateKey = day.date || '';
    if (!dateKey) continue;
    const astroRaw = day.astronomy?.[0];
    if (astroRaw) {
      astroByDate.set(dateKey, {
        sunrise: astroRaw.sunrise,
        sunset: astroRaw.sunset,
        moonrise: astroRaw.moonrise && !/no moon/i.test(astroRaw.moonrise) ? astroRaw.moonrise : '',
        moonset: astroRaw.moonset && !/no moon/i.test(astroRaw.moonset) ? astroRaw.moonset : '',
        moonPhase: astroRaw.moon_phase,
        moonIllumination: num(astroRaw.moon_illumination),
      });
    }
    for (const h of day.hourly || []) {
      const hourStr = h.time || '0';
      const hh = Math.floor(Number(hourStr) / 100);
      const mm = Number(hourStr) % 100;
      const t = Date.parse(`${dateKey}T${pad2(hh)}:${pad2(mm)}:00Z`);
      if (!isFinite(t)) continue;
      const temp = num(h.tempC);
      if (temp == null) continue;
      const precip = num(h.precipMM);
      points.push({
        t,
        code: mapWwoToWeatherApiCode(num(h.weatherCode) ?? 122),
        temp,
        feels: num(h.FeelsLikeC),
        wind: num(h.windspeedKmph),
        windDir: num(h.winddirDegree),
        gust: num(h.WindGustKmph),
        pressure: num(h.pressure),
        // precipMM to suma za 3-godzinny blok → tempo na godzinę.
        precipRate: precip != null ? precip / 3 : undefined,
        precipProb: num(h.chanceofrain),
        humidity: num(h.humidity),
        dew: num(h.DewPointC),
        cloud: num(h.cloudcover),
      });
    }
  }
  if (!points.length) throw new Error('wttr.in: brak danych godzinowych');

  const forecastday = buildForecastFromPoints(points, {
    lat,
    lon,
    tz,
    resolveAstro: (dateKey) => astroByDate.get(dateKey),
  });
  if (!forecastday.length) throw new Error('wttr.in: brak dni prognozy');

  // "Teraz" — observation_time z current_condition (czas lokalny lokalizacji).
  const cc = data.current_condition?.[0];
  let nowT = points[0].t;
  if (cc?.observation_time) {
    const obsMin = parseTwelveHour(cc.observation_time);
    const firstDate = localDateKey(points[0].t, tz);
    if (obsMin != null) nowT = Date.parse(`${firstDate}T00:00:00Z`) + obsMin * 60000;
  }
  let nearest = points[0];
  let bestDist = Math.abs(points[0].t - nowT);
  for (const p of points) {
    const d = Math.abs(p.t - nowT);
    if (d < bestDist) { bestDist = d; nearest = p; }
  }
  const todayAstro = astroByDate.get(localDateKey(nowT, tz));
  const curIsDay = isDaytime(nowT, tz, todayAstro?.sunrise, todayAstro?.sunset);
  const curCode = cc ? mapWwoToWeatherApiCode(num(cc.weatherCode) ?? nearest.code) : nearest.code;

  return {
    location: makeLocation(ctx.displayName, lat, lon, tz, ctx.region, ctx.country),
    current: {
      temp_c: round1(num(cc?.temp_C) ?? nearest.temp ?? 0),
      feelslike_c: round1(num(cc?.FeelsLikeC) ?? nearest.feels ?? nearest.temp ?? 0),
      wind_kph: Math.round(num(cc?.windspeedKmph) ?? nearest.wind ?? 0),
      wind_degree: num(cc?.winddirDegree) != null ? Math.round(num(cc!.winddirDegree)!) : undefined,
      pressure_mb: Math.round(num(cc?.pressure) ?? nearest.pressure ?? 1013),
      precip_mm: round1(num(cc?.precipMM) ?? nearest.precipRate ?? 0),
      humidity: Math.round(num(cc?.humidity) ?? nearest.humidity ?? 0),
      cloud: num(cc?.cloudcover) != null ? Math.round(num(cc!.cloudcover)!) : undefined,
      vis_km: num(cc?.visibility) != null ? Number(cc!.visibility) : undefined,
      uv: Math.round(num(cc?.uvIndex) ?? 0),
      is_day: curIsDay ? 1 : 0,
      condition: buildCondition(curCode, curIsDay),
    },
    forecast: { forecastday },
    provider: 'wttr',
  };
}

// ---------------------------------------------------------------------------
// Dostawca: DWD Bright Sky (bez klucza)
// ---------------------------------------------------------------------------

interface BrightSkyRecord {
  timestamp?: string;
  temperature?: number;
  dew_point?: number;
  relative_humidity?: number;
  pressure_msl?: number;
  wind_speed?: number; // km/h (units=dwd)
  wind_direction?: number;
  wind_gust_speed?: number;
  cloud_cover?: number;
  precipitation?: number; // mm
  precipitation_probability?: number;
  icon?: string | number;
}

interface BrightSkyWeatherResponse {
  weather?: BrightSkyRecord[];
}

interface BrightSkyCurrentRecord extends BrightSkyRecord {
  wind_speed_10?: number;
  wind_direction_10?: number;
  wind_gust_speed_10?: number;
  visibility?: number;
  precipitation_10?: number;
}

interface BrightSkyCurrentResponse {
  weather?: BrightSkyCurrentRecord;
}

/**
 * Kody ikon DWD (WMO 4677, "wettercode") → kody WeatherAPI.
 * Tabela przybliżona; nieznane kody trafiają do heurystyki po dziesiątkach
 * albo do oceny po zachmurzeniu.
 */
function mapDwdIcon(icon: string | number | undefined, cloudCover?: number): number {
  const n = Number(icon);
  if (!isFinite(n)) {
    if (cloudCover == null) return 1006;
    return cloudCover >= 80 ? 1009 : cloudCover >= 50 ? 1006 : cloudCover >= 25 ? 1003 : 1000;
  }
  const exact: Record<number, number> = {
    0: 1000, 1: 1003, 2: 1003, 3: 1006, 4: 1135, 5: 1153, 6: 1189, 7: 1219, 8: 1249, 9: 1273,
    10: 1030, 11: 1030,
    51: 1153, 53: 1153, 55: 1153, 56: 1168, 57: 1171,
    61: 1183, 63: 1189, 65: 1195, 66: 1198, 67: 1201,
    71: 1213, 73: 1219, 75: 1225, 77: 1219, 78: 1225,
    80: 1240, 81: 1243, 82: 1246, 83: 1249, 84: 1252, 85: 1255, 86: 1258, 87: 1258, 88: 1258,
    90: 1087, 91: 1087, 92: 1273, 95: 1273, 96: 1276, 99: 1276,
  };
  if (exact[n] != null) return exact[n];
  const decade = Math.floor(n / 10) * 10;
  const byDecade: Record<number, number> = { 20: 1153, 30: 1189, 40: 1135, 50: 1153, 60: 1189, 70: 1219, 80: 1243, 90: 1273 };
  if (byDecade[decade] != null) return byDecade[decade];
  if (cloudCover == null) return 1006;
  return cloudCover >= 80 ? 1009 : cloudCover >= 50 ? 1006 : cloudCover >= 25 ? 1003 : 1000;
}

/** Przybliżona odczuwalna temperatura (wind chill przy zimno+wiatr, inaczej = temperatura). */
function approximateFeelsLike(tempC?: number, windKph?: number): number | undefined {
  if (tempC == null) return undefined;
  const v = windKph ?? 0;
  if (tempC <= 10 && v >= 5) {
    const v16 = Math.pow(v, 0.16);
    return 13.12 + 0.6215 * tempC - 11.37 * v16 + 0.3965 * tempC * v16;
  }
  return tempC;
}

function addDaysToKey(dateKey: string, days: number): string {
  const t = Date.parse(`${dateKey}T12:00:00Z`) + days * 86400000;
  return localDateKey(t, 'UTC');
}

export async function fetchBrightSkyForecast(lat: number, lon: number, ctx: ProviderContext = {}): Promise<WeatherApiResponse> {
  const supplement = await fetchOpenMeteoSupplement(lat, lon, ctx.signal);
  const tz = supplement?.tz || deviceTimeZone();
  const todayKey = localDateKey(Date.now(), tz);

  const weatherData = await fetchJson<BrightSkyWeatherResponse>(
    `https://api.brightsky.dev/weather?lat=${lat}&lon=${lon}` +
      `&date=${todayKey}&last_date=${addDaysToKey(todayKey, 10)}&tz=${encodeURIComponent(tz)}&units=dwd&max_dist=50000`,
    { ...ctx, timeoutMs: 9000 }
  );
  const records = weatherData?.weather || [];
  if (!records.length) throw new Error('Bright Sky: brak danych prognozy');

  const points: NativePoint[] = [];
  for (const r of records) {
    const t = r.timestamp ? Date.parse(r.timestamp) : NaN;
    if (!isFinite(t)) continue;
    const temp = num(r.temperature);
    if (temp == null) continue;
    points.push({
      t,
      code: mapDwdIcon(r.icon, num(r.cloud_cover)),
      temp,
      feels: approximateFeelsLike(temp, num(r.wind_speed)),
      humidity: num(r.relative_humidity),
      dew: num(r.dew_point),
      pressure: num(r.pressure_msl),
      wind: num(r.wind_speed),
      windDir: num(r.wind_direction),
      gust: num(r.wind_gust_speed),
      precipRate: num(r.precipitation) ?? 0,
      precipProb: num(r.precipitation_probability),
      cloud: num(r.cloud_cover),
    });
  }
  if (!points.length) throw new Error('Bright Sky: brak danych godzinowych');

  const forecastday = buildForecastFromPoints(points, { lat, lon, tz, supplement });
  if (!forecastday.length) throw new Error('Bright Sky: brak dni prognozy');

  // Aktualnie — /current_weather (niekrytyczne; fallback: najbliższy punkt).
  let cur: BrightSkyCurrentRecord | null = null;
  try {
    const curData = await fetchJson<BrightSkyCurrentResponse>(
      `https://api.brightsky.dev/current_weather?lat=${lat}&lon=${lon}&units=dwd`,
      { signal: ctx.signal, timeoutMs: 6000 }
    );
    cur = curData?.weather || null;
  } catch {
    cur = null;
  }

  const nowT = Date.now();
  let nearest = points[0];
  let bestDist = Math.abs(points[0].t - nowT);
  for (const p of points) {
    const d = Math.abs(p.t - nowT);
    if (d < bestDist) { bestDist = d; nearest = p; }
  }
  const todayAstro = supplement?.daily?.find((d) => d.date === todayKey);
  const curIsDay = isDaytime(nowT, tz, todayAstro?.sunrise, todayAstro?.sunset);
  const curTemp = num(cur?.temperature) ?? nearest.temp ?? 0;
  const curWind = num(cur?.wind_speed_10) ?? nearest.wind ?? 0;

  return {
    location: makeLocation(ctx.displayName, lat, lon, tz, ctx.region, ctx.country),
    current: {
      temp_c: round1(curTemp),
      feelslike_c: round1(approximateFeelsLike(curTemp, curWind) ?? curTemp),
      wind_kph: Math.round(curWind),
      wind_degree: (num(cur?.wind_direction_10) ?? nearest.windDir) != null ? Math.round(num(cur?.wind_direction_10) ?? nearest.windDir ?? 0) : undefined,
      gust_kph: (num(cur?.wind_gust_speed_10) ?? nearest.gust) != null ? Math.round(num(cur?.wind_gust_speed_10) ?? nearest.gust ?? 0) : undefined,
      pressure_mb: Math.round(num(cur?.pressure_msl) ?? nearest.pressure ?? 1013),
      precip_mm: round1(num(cur?.precipitation_10) ?? nearest.precipRate ?? 0),
      humidity: Math.round(num(cur?.relative_humidity) ?? nearest.humidity ?? 0),
      cloud: num(cur?.cloud_cover) != null ? Math.round(num(cur!.cloud_cover)!) : undefined,
      vis_km: num(cur?.visibility) != null ? round1(num(cur!.visibility)! / 1000) : undefined,
      uv: 0,
      is_day: curIsDay ? 1 : 0,
      condition: buildCondition(mapDwdIcon(cur?.icon, num(cur?.cloud_cover)), curIsDay),
    },
    forecast: { forecastday },
    provider: 'brightsky',
  };
}

// ---------------------------------------------------------------------------
// Dostawca: 7Timer! CIVIL (przez Workera — API bez nagłówków CORS)
// ---------------------------------------------------------------------------

interface SevenTimerPoint {
  timepoint?: number;
  cloudcover?: number;
  temp2m?: number;
  rh2m?: string;
  wind10m?: { direction?: string; speed?: number };
  prec_type?: string;
  prec_amount?: number;
  weather?: string;
}

interface SevenTimerResponse {
  init?: string;
  dataseries?: SevenTimerPoint[];
}

// Środki przedziałów skali wiatru (m/s) wg dokumentacji 7Timer.
const SEVEN_WIND_MS = [0, 0.15, 1.85, 5.7, 9.4, 14, 20.85, 28.55, 36];
// Środek przedziału zachmurzenia (%) dla skali 1-9.
const SEVEN_CLOUD_PCT = [0, 3, 12, 25, 37, 50, 62, 75, 87, 97];
// Środkowe tempo opadu (mm/h) dla skali 0-9.
const SEVEN_PRECIP_RATE = [0, 0.125, 0.625, 2.5, 7, 13, 23, 40, 62.5, 85];

const SEVEN_WEATHER_TO_WA: Record<string, number> = {
  clear: 1000,
  pcloudy: 1003,
  mcloudy: 1006,
  cloudy: 1009,
  humid: 1135,
  lightrain: 1183,
  oshower: 1240,
  ishower: 1240,
  lightsnow: 1213,
  rain: 1195,
  snow: 1225,
  rainsnow: 1249,
  ts: 1087,
  tsrain: 1273,
};

function mapSevenTimerWeather(weather: string | undefined): number {
  const w = (weather || '').toLowerCase();
  const base = w.replace(/(day|night)$/, '');
  return SEVEN_WEATHER_TO_WA[base] ?? 1006;
}

function sevenTimerIsDay(weather: string | undefined): boolean | undefined {
  const w = (weather || '').toLowerCase();
  if (w.endsWith('day')) return true;
  if (w.endsWith('night')) return false;
  return undefined;
}

function parseSevenInit(init: string | undefined): number {
  if (!init || !/^\d{10}$/.test(init)) return NaN;
  return Date.UTC(
    Number(init.slice(0, 4)),
    Number(init.slice(4, 6)) - 1,
    Number(init.slice(6, 8)),
    Number(init.slice(8, 10))
  );
}

export async function fetch7TimerForecast(lat: number, lon: number, ctx: ProviderContext = {}): Promise<WeatherApiResponse> {
  const supplement = await fetchOpenMeteoSupplement(lat, lon, ctx.signal);
  const tz = supplement?.tz || deviceTimeZone();

  const latR = Math.round(lat * 1000) / 1000;
  const lonR = Math.round(lon * 1000) / 1000;
  const data = await fetchJson<SevenTimerResponse>(
    `${WEATHER_PROXY_BASE}/7timer?lat=${latR}&lon=${lonR}`,
    { ...ctx, timeoutMs: 10000 }
  );
  const initT = parseSevenInit(data?.init);
  if (!isFinite(initT)) throw new Error('7Timer: nieprawidłowany czas modelu');

  const points: NativePoint[] = [];
  for (const d of data?.dataseries || []) {
    const t = initT + (Number(d.timepoint) || 0) * 3600000;
    const temp = num(d.temp2m);
    if (temp == null) continue;
    const rhRaw = typeof d.rh2m === 'string' ? d.rh2m.replace('%', '').trim() : '';
    const humidity = rhRaw !== '' && isFinite(Number(rhRaw)) ? Number(rhRaw) : undefined;
    const windSpeedIdx = Math.min(8, Math.max(0, Number(d.wind10m?.speed) || 0));
    const precType = (d.prec_type || 'none').toLowerCase();
    const precIdx = Math.min(9, Math.max(0, Number(d.prec_amount) || 0));
    const cloudIdx = Math.min(9, Math.max(0, Number(d.cloudcover) || 0));
    points.push({
      t,
      code: mapSevenTimerWeather(d.weather),
      temp,
      humidity,
      wind: SEVEN_WIND_MS[windSpeedIdx] * 3.6,
      windDir: compassToDeg(d.wind10m?.direction),
      precipRate: precType === 'none' ? 0 : precIdx === 0 ? 0.05 : SEVEN_PRECIP_RATE[precIdx],
      cloud: SEVEN_CLOUD_PCT[cloudIdx],
      uv: undefined,
      isDayOverride: sevenTimerIsDay(d.weather),
    });
  }
  if (!points.length) throw new Error('7Timer: brak danych prognozy');

  // 7Timer nie ma ciśnienia — pomijamy (pole opcjonalne w godzinach).
  const forecastday = buildForecastFromPoints(points, { lat, lon, tz, supplement });
  if (!forecastday.length) throw new Error('7Timer: brak dni prognozy');

  const nowT = Date.now();
  let nearest = points[0];
  let bestDist = Math.abs(points[0].t - nowT);
  for (const p of points) {
    const d = Math.abs(p.t - nowT);
    if (d < bestDist) { bestDist = d; nearest = p; }
  }
  const todayAstro = supplement?.daily?.find((d) => d.date === localDateKey(nowT, tz));
  const curIsDay = nearest.isDayOverride ?? isDaytime(nowT, tz, todayAstro?.sunrise, todayAstro?.sunset);

  return {
    location: makeLocation(ctx.displayName, lat, lon, tz, ctx.region, ctx.country),
    current: {
      temp_c: round1(nearest.temp ?? 0),
      feelslike_c: round1(nearest.temp ?? 0),
      wind_kph: Math.round(nearest.wind ?? 0),
      wind_degree: nearest.windDir,
      pressure_mb: 1013,
      precip_mm: round1(nearest.precipRate ?? 0),
      humidity: Math.round(nearest.humidity ?? 0),
      uv: 0,
      is_day: curIsDay ? 1 : 0,
      condition: buildCondition(nearest.code, curIsDay),
    },
    forecast: { forecastday },
    provider: '7timer',
  };
}

// ---------------------------------------------------------------------------
// Łańcuch dostawców — główny punkt wejścia
// ---------------------------------------------------------------------------

export interface ForecastRequest {
  /** Współrzędne po rozwiązaniu nazwy miasta (geocoding w citySearch). */
  lat?: number;
  lon?: number;
  /** Zapytanie dla WeatherAPI (nazwa miasta, 'lat,lon' lub 'auto:ip'). */
  query?: string;
  displayName?: string;
  region?: string;
  country?: string;
}

async function fetchProviderForecast(
  id: WeatherProviderId,
  lat: number,
  lon: number,
  ctx: ProviderContext
): Promise<WeatherApiResponse> {
  switch (id) {
    case 'open-meteo':
      return fetchOpenMeteoForecast(lat, lon, ctx);
    case 'yr-no':
      return fetchYrNoForecast(lat, lon, ctx);
    case 'wttr':
      return fetchWttrForecast(lat, lon, ctx);
    case 'brightsky':
      return fetchBrightSkyForecast(lat, lon, ctx);
    case '7timer':
      return fetch7TimerForecast(lat, lon, ctx);
    default:
      throw new Error(`Nieznany dostawca: ${id}`);
  }
}

const reverseGeoCache = new Map<string, string | null>();

/**
 * Odwrotne geokodowanie (BigDataCloud, bez klucza, CORS) — nazwa miejscowości
 * dla współrzędnych. Niekrytyczne: przy błędzie zwraca null (zostają współrzędne).
 * Stary WeatherAPI sam zwracał nazwę dla zapytań "lat,lon"; dostawcy bez klucza
 * nie — GPS i ręcznie wpisane współrzędze potrzebują tego, żeby nazwa nie znikała.
 */
export async function reverseGeocodeName(lat: number, lon: number): Promise<string | null> {
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (reverseGeoCache.has(cacheKey)) return reverseGeoCache.get(cacheKey) ?? null;
  let name: string | null = null;
  try {
    const data = await fetchJson<{
      city?: string;
      locality?: string;
      principalSubdivision?: string;
      countryName?: string;
    }>(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=pl`,
      { timeoutMs: 4000 }
    );
    const candidate = [data?.city, data?.locality, data?.principalSubdivision, data?.countryName].find(
      (v) => typeof v === 'string' && v.trim() !== ''
    );
    name = typeof candidate === 'string' ? candidate.trim() : null;
  } catch {
    name = null;
  }
  reverseGeoCache.set(cacheKey, name);
  return name;
}

/** Rozwiązuje lokalizację z IP odwiedzającego (gdy brak klucza WeatherAPI dla auto:ip). */
export async function resolveIpLocation(): Promise<{ lat: number; lon: number; name: string; country?: string } | null> {
  try {
    const data = await fetchJson<{ latitude?: number; longitude?: number; city?: string; country_name?: string }>(
      'https://ipapi.co/json/',
      { timeoutMs: 4000 }
    );
    if (typeof data?.latitude === 'number' && typeof data?.longitude === 'number') {
      return {
        lat: data.latitude,
        lon: data.longitude,
        name: data.city || `${data.latitude.toFixed(2)},${data.longitude.toFixed(2)}`,
        country: data.country_name,
      };
    }
  } catch {
    // ignore — wywołanie zdecyduje o dalszym fallbacku
  }
  return null;
}

/**
 * Pobiera prognozę wg preferencji użytkownika, próbując dostawców po kolei.
 * Zwraca dane w formacie WeatherAPI z ustawionym polem `provider`.
 */
export async function fetchForecastViaProviders(req: ForecastRequest, signal?: AbortSignal): Promise<WeatherApiResponse> {
  let request = req;
  const preferred = getWeatherProviderId();
  const key = getWeatherApiKey();

  // auto:ip bez klucza WeatherAPI → rozwiąż IP na współrzędne po stronie klienta.
  if (request.query === 'auto:ip' && request.lat == null && !key) {
    const ipLoc = await resolveIpLocation();
    if (ipLoc) {
      request = {
        lat: ipLoc.lat,
        lon: ipLoc.lon,
        displayName: request.displayName || ipLoc.name,
        country: request.country || ipLoc.country,
      };
    }
  }

  // Współrzędne bez nazwy (GPS, ręczne "lat,lon") → dopnij nazwę miejsca
  // reverse geocodingiem, żeby w UI nie lądowały gołe współrzędne.
  if (request.lat != null && request.lon != null && !(request.displayName && request.displayName.trim())) {
    const geoName = await reverseGeocodeName(request.lat, request.lon);
    if (geoName) request = { ...request, displayName: geoName };
  }

  const chain = resolveProviderChain(preferred, !!key);
  if (!chain.length) throw new Error('Brak dostępnych dostawców prognozy.');

  const errors: string[] = [];
  for (const id of chain) {
    try {
      let data: WeatherApiResponse;
      if (id === 'weatherapi') {
        if (!key) {
          errors.push('WeatherAPI: brak klucza (Ustawienia → Pogoda)');
          continue;
        }
        const q = request.lat != null && request.lon != null ? `${request.lat},${request.lon}` : request.query || '';
        if (!q) {
          errors.push('WeatherAPI: brak zapytania');
          continue;
        }
        data = await fetchWeatherApiForecast(key, q, { signal });
        if (request.displayName) {
          data = { ...data, location: { ...data.location, name: request.displayName } };
        }
        // WeatherAPI nie zwraca oświetlenia ani dnia cyklu księżyca — dopełnij wyliczeniem.
        data = {
          ...data,
          forecast: {
            forecastday: (data.forecast?.forecastday || []).map((d) => {
              const noonT = Date.parse(`${d.date}T12:00:00Z`);
              return {
                ...d,
                astro: {
                  ...d.astro,
                  moon_illumination: moonIlluminationPercent(noonT),
                  moon_cycle_day: moonCycleDay(noonT),
                },
              };
            }),
          },
        };
      } else {
        if (request.lat == null || request.lon == null) {
          errors.push(`${getActiveProviderLabel(id)}: brak współrzędnych`);
          continue;
        }
        data = await fetchProviderForecast(
          id,
          request.lat,
          request.lon,
          { displayName: request.displayName, region: request.region, country: request.country, signal }
        );
      }
      const extended = await extendForecastToTenUpcomingDays(data);
      return extended;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'nieznany błąd';
      errors.push(`${getActiveProviderLabel(id)}: ${msg}`);
    }
  }

  const tail = errors.slice(-3).join(' | ');
  throw new Error(`Nie udało się pobrać prognozy od żadnego dostawcy (${tail}).`);
}