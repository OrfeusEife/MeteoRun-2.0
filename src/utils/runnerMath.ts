import {
  MOON_PHASES,
  REGION_ALIASES,
  RUN_TYPE_META,
  WEATHER_CODE_TRANSLATIONS,
  WEATHER_ICONS,
} from '../constants/weather';
import type {
  CustomHrZone,
  HrZoneId,
  RunType,
  RunnerProfile,
  RunnerRecords,
  RunnerRun,
  WeatherAlert,
  WeatherForecastDay,
  WeatherHour,
} from '../types/meteo';

export function localDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseRunDate(s: string | undefined): Date | null {
  if (!s) return null;
  if (typeof s === 'string' && s.includes('-')) {
    const p = s.split('-');
    if (p.length === 3) {
      const d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10), 12);
      if (!isNaN(d.getTime())) return d;
    }
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

export function timeStringToSeconds(t: string | undefined): number {
  if (!t) return 0;
  const c = String(t).trim().replace(',', '.');
  if (c.includes(':')) {
    const p = c.split(':').map(Number);
    if (p.some(isNaN)) return 0;
    if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
    if (p.length === 2) return p[0] * 60 + p[1];
    if (p.length === 1) return p[0] * 60;
  } else {
    const n = parseFloat(c);
    if (!isNaN(n) && n > 0) return Math.round(n * 60);
  }
  return 0;
}

export function secondsToTimeString(s: number, withHours = false): string {
  if (!s || isNaN(s)) return '--:--';
  const rounded = Math.round(s);
  const h = Math.floor(rounded / 3600);
  const m = Math.floor((rounded % 3600) / 60);
  const sec = rounded % 60;
  if (h > 0 || withHours) {
    return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function formatPace(sec: number, distKm: number): string {
  if (!sec || !distKm || distKm <= 0) return '--:--/km';
  const p = Math.round(sec / distKm);
  const m = Math.floor(p / 60);
  const s = p % 60;
  return `${m}:${String(s).padStart(2, '0')}/km`;
}

export function riegelK(d: number): number {
  if (d <= 1) return 1.08;
  if (d <= 5) return 1.07;
  if (d <= 10) return 1.06;
  if (d <= 21.097) return 1.055;
  return 1.05;
}

export function getRunTypeMultiplier(t: RunType | string): number {
  return RUN_TYPE_META[(t as RunType) || 'easy']?.mult ?? RUN_TYPE_META.easy.mult;
}

export function parseSunTime(t: string | undefined): string {
  if (!t) return '--:--';
  const m = t.trim().match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!m) return t;
  let h = parseInt(m[1], 10);
  const min = m[2];
  const p = m[3];
  if (p) {
    const up = p.toUpperCase();
    if (up === 'PM' && h < 12) h += 12;
    if (up === 'AM' && h === 12) h = 0;
  }
  return `${String(h).padStart(2, '0')}:${min}`;
}

export function translateWeatherCondition(code: number, isDay: boolean, fallback = ''): string {
  const t = WEATHER_CODE_TRANSLATIONS[code];
  if (t) return isDay ? t.day : t.night;
  return fallback || (isDay ? 'Słonecznie' : 'Bezchmurnie');
}

export function translateMoon(phase: string | undefined): { name: string; icon: string } {
  if (!phase) return { name: 'Brak danych', icon: '🌙' };
  return MOON_PHASES[phase.toLowerCase().trim()] || { name: phase, icon: '🌙' };
}

export function getIconFileForCondition(code: number, text = ''): { day: string; night: string } {
  const tl = (text || '').toLowerCase();
  if (
    tl.includes('zadymien') ||
    tl.includes('smoke') ||
    tl.includes('haze') ||
    tl.includes('smog') ||
    tl.includes('mgł') ||
    tl.includes('fog')
  ) {
    return { day: '248.svg', night: '248.svg' };
  }
  return WEATHER_ICONS[code] || WEATHER_ICONS[1000];
}

export type PrecipLevel =
  | 'none'
  | 'drizzle'
  | 'rain-light'
  | 'rain-mod'
  | 'rain-heavy'
  | 'snow'
  | 'snow-heavy'
  | 'freezing'
  | 'storm'
  | 'fog'
  | 'smog';

export function getEffectivePrecipLevel(
  code: number,
  text: string,
  mm: number,
  dayChance = 0,
  dayTotalMm = 0
): PrecipLevel {
  const c = (text || '').toLowerCase();
  if (/burz|thunder|lightning/.test(c) || [1087, 1273, 1276, 1279, 1282].includes(code)) return 'storm';
  if (/marznąc|freezing|szadź/.test(c) || [1072, 1168, 1171, 1198, 1201].includes(code)) return 'freezing';
  if (/obfity.*śnieg|heavy.*snow|zawieja|zamieć/.test(c) || [1114, 1117, 1222, 1225, 1258, 1264].includes(code)) {
    return 'snow-heavy';
  }
  if (
    /śnieg|snow|grad|sleet|deszcz ze śniegiem/.test(c) ||
    [1066, 1069, 1204, 1207, 1210, 1213, 1216, 1219, 1237, 1249, 1252, 1255, 1261, 1279].includes(code)
  ) {
    return 'snow';
  }
  if (/mgł|fog/.test(c) || [1030, 1135, 1147].includes(code)) return 'fog';
  if (/zadymien|smoke|haze|smog/.test(c)) return 'smog';

  let l: PrecipLevel = 'none';
  if (mm >= 2.5) l = 'rain-heavy';
  else if (mm >= 0.5) l = 'rain-mod';
  else if (/ulewny|gwałtowna|obfity|torrential/.test(c) || [1192, 1195, 1246, 1276].includes(code)) l = 'rain-heavy';
  else if (/umiarkowan|moderate/.test(c) || [1186, 1189, 1243].includes(code)) l = 'rain-mod';
  else if (/mżawk|drizzle/.test(c) || [1150, 1153].includes(code)) l = 'drizzle';
  else if (/deszcz|rain/.test(c) || [1063, 1180, 1183, 1240, 1273].includes(code)) l = 'rain-light';
  else if (mm > 0.1) l = 'rain-light';

  const lv: PrecipLevel[] = ['drizzle', 'rain-light', 'rain-mod', 'rain-heavy'];
  const bi = lv.indexOf(l);
  if (bi >= 0) {
    let u = 0;
    if (dayTotalMm >= 20 && dayChance >= 80) u = 3;
    else if (dayTotalMm >= 12 && dayChance >= 75) u = 2;
    else if (dayTotalMm >= 6 && dayChance >= 70) u = 1;
    else if (dayChance >= 85 && dayTotalMm >= 4) u = 1;
    if (u > 0) l = lv[Math.min(bi + u, lv.length - 1)];
  }
  return l;
}

export function calculateRunningScore(
  t: number,
  w: number,
  mm: number,
  dp: number,
  aqi: number,
  code = 0,
  text = '',
  dC = 0,
  dM = 0
): number {
  let s = 10;
  if (t >= 10 && t <= 16) s -= 0;
  else if ((t >= 7 && t < 10) || (t > 16 && t <= 20)) s -= 1;
  else if ((t >= 2 && t < 7) || (t > 20 && t <= 24)) s -= 2.5;
  else if ((t >= -4 && t < 2) || (t > 24 && t <= 28)) s -= 4.5;
  else s -= 6.5;

  if (w > 38) s -= 3.5;
  else if (w > 24) s -= 2;
  else if (w > 16) s -= 0.8;

  const p = getEffectivePrecipLevel(code, text, mm, dC, dM);
  switch (p) {
    case 'storm':
      s -= 9;
      break;
    case 'freezing':
      s -= 8.5;
      break;
    case 'snow-heavy':
      s -= 6;
      break;
    case 'snow':
      s -= 3.5;
      break;
    case 'rain-heavy':
      s -= 7;
      break;
    case 'rain-mod':
      s -= 5;
      break;
    case 'rain-light':
      s -= 2.5;
      break;
    case 'drizzle':
      s -= 1;
      break;
    case 'fog':
      s -= 1.5;
      break;
    case 'smog':
      s -= 3;
      break;
  }

  if (dp > 20) s -= 3;
  else if (dp > 16) s -= 1.5;

  if (aqi >= 5) s -= 5;
  else if (aqi === 4) s -= 3.5;
  else if (aqi === 3) s -= 2;

  return Math.max(1, Math.min(10, Math.round(s * 10) / 10));
}

export function calculatePaceAdjustment(
  t: number,
  w: number,
  dp: number,
  mm: number,
  code = 0,
  text = '',
  dC = 0,
  dM = 0
): number {
  let a = 0;
  if (t > 15) a += Math.round((t - 15) * 1.6);
  else if (t < -5) a += Math.round(Math.abs(t + 5) * 1.2);
  if (w > 20) a += Math.round((w - 20) * 0.4);
  if (dp > 16) a += Math.round((dp - 16) * 1.5);

  const p = getEffectivePrecipLevel(code, text, mm, dC, dM);
  switch (p) {
    case 'storm':
      a += 60;
      break;
    case 'freezing':
      a += 50;
      break;
    case 'snow-heavy':
      a += 30;
      break;
    case 'snow':
      a += 15;
      break;
    case 'rain-heavy':
      a += 25;
      break;
    case 'rain-mod':
      a += 12;
      break;
    case 'rain-light':
      a += 5;
      break;
    case 'drizzle':
      a += 2;
      break;
    case 'fog':
      a += 4;
      break;
    case 'smog':
      a += 8;
      break;
  }
  return a;
}

export function getDewPointAnalysis(dp: number): { status: string; tone: 'good' | 'ok' | 'warn' | 'bad'; desc: string } {
  if (dp < 10) return { status: 'Suche i rześkie', tone: 'good', desc: 'Niska wilgotność — pot odparowuje swobodnie.' };
  if (dp <= 15) return { status: 'Optymalne', tone: 'ok', desc: 'Komfortowe warunki termiczne.' };
  if (dp <= 18) return { status: 'Spowolnione', tone: 'warn', desc: 'Odczuwalna wilgoć w powietrzu.' };
  return { status: 'Utrudnione', tone: 'bad', desc: 'Duchota — pij więcej wody i elektrolitów.' };
}

export function getRunningGear(
  feelsLike: number,
  precipMm: number,
  windKph: number,
  isDay: boolean
): { top: string; bot: string; acc: string } {
  let top = '';
  let bot = '';
  const acc: string[] = [];

  if (feelsLike >= 20) {
    top = 'Ultralekki singlet / koszulka';
    bot = 'Krótkie szorty';
  } else if (feelsLike >= 14) {
    top = 'Koszulka techniczna';
    bot = 'Krótkie spodenki';
  } else if (feelsLike >= 8) {
    top = 'Longsleeve lub t-shirt + rękawki';
    bot = 'Legginsy 3/4 lub spodenki';
  } else if (feelsLike >= 2) {
    top = 'Bielizna termo + longsleeve';
    bot = 'Długie legginsy';
    acc.push('Opaska / buff');
  } else {
    top = 'Bielizna termo + bluza / wiatrówka';
    bot = 'Ciepłe legginsy';
    acc.push('Czapka', 'Rękawiczki');
  }

  if (precipMm > 0.4 || windKph > 25) acc.push('Lekka wiatrówka');
  if (precipMm > 0.4) acc.push('Czapka z daszkiem');
  if (isDay && feelsLike >= 18) acc.push('Okulary przeciwsłoneczne');

  return { top, bot, acc: acc.length ? acc.join(', ') : 'Brak dodatkowych' };
}

export function generateDetailedRunnerTip(
  cond: string,
  t: number,
  w: number,
  mm: number,
  dp: number,
  code: number
): { headline: string; body: string; recovery: string } {
  const l = getEffectivePrecipLevel(code || 0, cond, mm);
  if (l === 'storm') {
    return {
      headline: 'Groźba wyładowań',
      body: 'Odpuść bieg w otwartym terenie lub lesie — poczekaj na przejście frontu.',
      recovery: '5–10 min rolowania i mobilności w domu zamiast wyjścia na zewnątrz.',
    };
  }
  if (l === 'freezing') {
    return {
      headline: 'Marznący deszcz i gołoledź',
      body: 'Ekstremalne ryzyko poślizgnięcia. Rozważ bieżnię mechaniczną lub bardzo ostrożny trucht.',
      recovery: 'Ciepły napój izotoniczny oraz rozciąganie łydek i pasma biodrowego.',
    };
  }
  if (l === 'snow-heavy') {
    return {
      headline: 'Obfity śnieg / zamieć',
      body: 'Skróć dystans i odłóż długie wybieganie — opór podłoża znacząco podnosi tętno.',
      recovery: 'Pamiętaj o posiłku białkowo-węglowodanowym do 45 minut po treningu.',
    };
  }
  if (l === 'snow') {
    return {
      headline: 'Warunki zimowe',
      body: 'Załóż buty z agresywnym bieżnikiem trailowym i uważaj na śliskich zakrętach.',
      recovery: '5–10 min rolowania i rozciągania po wejściu do ciepłego pomieszczenia.',
    };
  }
  if (l === 'rain-heavy') {
    return {
      headline: 'Ulewny deszcz',
      body: 'Zadbaj o odzież przeciwdeszczową i czapkę z daszkiem; celuj w spokojniejsze tempo.',
      recovery: 'Szybka zmiana mokrych ubrań, nawodnienie i rolowanie stóp.',
    };
  }
  if (l === 'rain-mod') {
    return {
      headline: 'Umiarkowany deszcz',
      body: 'Lekka wiatrówka wodoodporna i skarpety bezszwowe zabezpieczą stopy przed otarciami.',
      recovery: '5–10 min rolowania i rozciągania.',
    };
  }
  if (t > 24 || dp > 19) {
    return {
      headline: 'Wysoka temperatura / duchota',
      body: 'Pij dużo wody i elektrolitów; zwolnij tempo o 20–30 s/km i wybieraj zacienione trasy.',
      recovery: 'Uzupełnij sód i elektrolity oraz schłodź organizm przed rozciąganiem.',
    };
  }
  if (t < -2) {
    return {
      headline: 'Mróz',
      body: 'Rozgrzewkę zrób jeszcze w domu, osłoń szyję i dłonie oraz oddychaj częściowo przez buff.',
      recovery: 'Pamiętaj o ciepłym posiłku regeneracyjnym i spokojnym rozciąganiu.',
    };
  }
  if (w > 30) {
    return {
      headline: 'Silny wiatr',
      body: 'Zacznij bieg pod wiatr (gdy masz świeże nogi), a powrót zaplanuj z wiatrem w plecy.',
      recovery: '5–10 min rolowania pośladków i mięśni czworogłowych.',
    };
  }
  return {
    headline: 'Sprzyjające warunki treningowe',
    body: 'Dobra aura zarówno na spokojne rozbieganie, jak i mocniejszą jednostkę tempową.',
    recovery: '5–10 min rolowania i rozciągania oraz posiłek białkowo-węglowodanowy.',
  };
}

export function findBestRunningWindow(
  hours: WeatherHour[],
  days: WeatherForecastDay[],
  aqi: number,
  dayContext: { chance: number; totalMm: number }
): { badge: string; text: string } {
  if (!hours || hours.length < 2) {
    return { badge: 'Brak danych', text: 'Zbyt mało danych godzinowych do analizy okna.' };
  }
  const now = new Date();
  const nMs = now.getTime();
  const nH = now.getHours();

  const getCtx = (h: WeatherHour) => {
    if (!days) return dayContext;
    const f = days.find((d) => new Date(d.date).toDateString() === new Date(h.time).toDateString());
    return {
      chance: f?.day?.daily_chance_of_rain || 0,
      totalMm: f?.day?.totalprecip_mm || 0,
    };
  };

  const scoreHour = (h: WeatherHour) => {
    const c = getCtx(h);
    return calculateRunningScore(
      h.temp_c,
      h.wind_kph,
      h.precip_mm,
      h.dewpoint_c ?? 10,
      aqi || 1,
      h.condition?.code || 1000,
      h.condition?.text || '',
      c.chance,
      c.totalMm
    );
  };

  const precipHour = (h: WeatherHour) => {
    const c = getCtx(h);
    return getEffectivePrecipLevel(
      h.condition?.code || 1000,
      h.condition?.text || '',
      h.precip_mm,
      c.chance,
      c.totalMm
    );
  };

  const cur = hours.find((h) => {
    const d = new Date(h.time);
    return d.getHours() === nH && Math.abs(d.getTime() - nMs) < 3600000;
  });

  const cs = cur ? scoreHour(cur) : null;
  const rn = cur
    ? ['drizzle', 'rain-light', 'rain-mod', 'rain-heavy', 'storm', 'freezing', 'snow', 'snow-heavy'].includes(
        precipHour(cur)
      )
    : false;
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  // Also locate best upcoming hour in next 18 hours
  const upcoming = hours.filter((h) => new Date(h.time).getTime() >= nMs - 1800000).slice(0, 18);
  let bestHour: WeatherHour | null = null;
  let bestScore = -1;
  for (const h of upcoming) {
    const s = scoreHour(h);
    if (s > bestScore) {
      bestScore = s;
      bestHour = h;
    }
  }
  const bestTimeLabel = bestHour
    ? new Date(bestHour.time).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
    : '';

  if (cs !== null && cs >= 8 && !rn) {
    return {
      badge: 'Złote okno teraz',
      text: `Ocena ${cs.toFixed(1)}/10 o godz. ${hm}. Optymalna pora na wyjście na trening.`,
    };
  }
  if (cs !== null && cs >= 6.5) {
    return {
      badge: 'Dobre warunki',
      text: `Ocena ${cs.toFixed(1)}/10 o godz. ${hm}.${rn ? ' Występują opady — zabierz wiatrówkę.' : ''}${
        bestHour && bestScore > cs + 0.5 ? ` Najlepsze okno dziś: ok. ${bestTimeLabel} (${bestScore.toFixed(1)}/10).` : ''
      }`,
    };
  }
  return {
    badge: 'Umiarkowane warunki',
    text: `Aktualna ocena: ${cs !== null ? cs.toFixed(1) : '--'}/10.`,
  };
}

export function generateWeatherSummaryText(fd: WeatherForecastDay | undefined): string {
  if (!fd) return '';
  const d = fd.day;
  const mxT = Math.round(d.maxtemp_c);
  const mnT = Math.round(d.mintemp_c);
  const w = Math.round(d.maxwind_kph);
  const pr = d.totalprecip_mm;
  const rc = d.daily_chance_of_rain || 0;
  return `W ciągu doby temperatura od ${mnT}°C do ${mxT}°C. Prawdopodobieństwo deszczu wynosi ${rc}% (prognozowana suma opadów ok. ${pr.toFixed(1)} mm). Wiatr do ${w} km/h.`;
}

/** Daniels–Gilbert oxygen cost of running at speed v (m/min), ml/kg/min. */
function danielsCost(v: number): number {
  return -4.6 + 0.182258 * v + 0.000104 * v * v;
}

/** Fraction of VO2max sustainable for t minutes (Daniels–Gilbert). */
function danielsPctVo2max(tMin: number): number {
  return 0.8 + 0.1894393 * Math.exp(-0.012778 * tMin) + 0.2989558 * Math.exp(-0.1932605 * tMin);
}

/** VDOT ("effective VO2max") implied by a race result. Valid for roughly 3 km to the marathon. */
export function vdotFromRace(distKm: number, sec: number): number | null {
  if (!(distKm >= 3) || !(sec > 0)) return null;
  const tMin = sec / 60;
  const v = (distKm * 1000) / tMin;
  const vdot = danielsCost(v) / danielsPctVo2max(tMin);
  return Number.isFinite(vdot) && vdot > 15 && vdot < 90 ? vdot : null;
}

/** Race time (seconds) a runner with the given VDOT would run over distKm. */
export function raceSecondsFromVdot(vdot: number, distKm: number): number {
  let lo = Math.max(60, distKm * 100); // 600 m/min: far too fast
  let hi = distKm * 3600; // 1 km/h: far too slow
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    const v = vdotFromRaceUnchecked(distKm, mid);
    if (v > vdot) lo = mid;
    else hi = mid;
  }
  return Math.round((lo + hi) / 2);
}

function vdotFromRaceUnchecked(distKm: number, sec: number): number {
  const tMin = sec / 60;
  return danielsCost((distKm * 1000) / tMin) / danielsPctVo2max(tMin);
}

export type EffortSource = 'race' | 'pb' | 'vo2' | 'log' | 'profile';

export interface BestEffort {
  distKm: number;
  sec: number;
  source: EffortSource;
  /** Human-readable origin, e.g. "10 km 48:30". */
  label?: string;
}

/**
 * Reference effort used for pace zones, goal predictions and training plans.
 * Priority: 1) a race result (race-type run from the last 180 days or a personal record),
 * 2) a conservative VO2max estimate from heart rate, 3) logged runs (tempo/easy, adjusted by type),
 * 4) the easy pace entered in the profile.
 * Easy runs are intentionally NOT used while a race result or a VO2max estimate is available, because
 * deriving zones from easy pace is circular (the zones would simply reproduce the pace you already run).
 */
export function getBestEquivalentEffort(
  runs: RunnerRun[],
  records: RunnerRecords,
  profile: RunnerProfile,
  vo2Estimate?: number | null
): BestEffort {
  const eq10k = (km: number, sec: number) => sec * Math.pow(10 / km, riegelK(km));

  // 1) race evidence: race-type runs (last 180 days) and personal records
  const race: (BestEffort & { eq10k: number })[] = [];
  for (const r of runs) {
    if (r.type !== 'race') continue;
    const km = Number(r.km);
    let sec = Number(r.sec);
    if ((!sec || sec <= 0) && r.timeStr) sec = timeStringToSeconds(r.timeStr);
    if (!km || isNaN(km) || km < 1 || !sec || sec <= 0) continue;
    const dO = parseRunDate(r.date);
    const dA = dO ? (Date.now() - dO.getTime()) / 86400000 : 60;
    if (dA > 180) continue;
    race.push({ distKm: km, sec, source: 'race', label: `${Math.round(km * 10) / 10} km ${secondsToTimeString(sec)}`, eq10k: eq10k(km, sec) });
  }
  const pm: { key: keyof RunnerRecords; d: number; name: string }[] = [
    { key: 'd5k', d: 5, name: '5 km' },
    { key: 'd10k', d: 10, name: '10 km' },
    { key: 'd21k', d: 21.097, name: 'półmaraton' },
    { key: 'd42k', d: 42.195, name: 'maraton' },
  ];
  for (const pb of pm) {
    const s = timeStringToSeconds(records[pb.key]);
    if (s > 0) race.push({ distKm: pb.d, sec: s, source: 'pb', label: `${pb.name} ${records[pb.key]}`, eq10k: eq10k(pb.d, s) });
  }
  if (race.length > 0) {
    race.sort((a, b) => a.eq10k - b.eq10k);
    const { eq10k: _unused, ...best } = race[0];
    void _unused;
    return best;
  }

  // 2) conservative VO2max estimate from heart rate
  if (typeof vo2Estimate === 'number' && vo2Estimate >= 20 && vo2Estimate <= 80) {
    return { distKm: 10, sec: raceSecondsFromVdot(vo2Estimate, 10), source: 'vo2', label: `VO2max ≈ ${vo2Estimate.toFixed(1).replace('.', ',')}` };
  }

  // 3) logged runs (tempo/easy), adjusted by run type
  const lc = runs
    .map((r) => {
      const km = Number(r.km);
      let sec = Number(r.sec);
      if ((!sec || sec <= 0) && r.timeStr) sec = timeStringToSeconds(r.timeStr);
      if (!km || isNaN(km) || km < 1 || !sec || sec <= 0) return null;
      const dO = parseRunDate(r.date);
      const dA = dO ? (Date.now() - dO.getTime()) / 86400000 : 60;
      if (dA > 90) return null;
      const a = sec / getRunTypeMultiplier(r.type || 'easy');
      return {
        distKm: km,
        sec: a,
        eq10k: a * Math.pow(10 / km, riegelK(km)),
        source: 'log' as const,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.eq10k - b.eq10k);
  if (lc.length > 0) return { distKm: lc[0].distKm, sec: lc[0].sec, source: 'log' };

  // 4) profile easy pace
  const es = timeStringToSeconds(profile.easyPace || '05:30');
  const b = Math.max(180, es - 45);
  return { distKm: 10, sec: b * 10, source: 'profile' };
}

function normalizeRegion(s: string): string {
  return String(s || '')
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function getRegionAliases(region: string): Set<string> {
  const aliases = new Set<string>();
  if (!region) return aliases;
  const rLow = String(region).toLowerCase().trim();
  const rNorm = normalizeRegion(region);
  aliases.add(rNorm);
  if (REGION_ALIASES[rLow]) {
    REGION_ALIASES[rLow].forEach((a) => aliases.add(normalizeRegion(a)));
  }
  for (const [pl, enList] of Object.entries(REGION_ALIASES)) {
    const enNormList = enList.map(normalizeRegion);
    if (enNormList.includes(rNorm)) {
      aliases.add(normalizeRegion(pl));
      enNormList.forEach((a) => aliases.add(a));
      break;
    }
  }
  return aliases;
}

export function alertMatchesLocation(
  alert: WeatherAlert,
  location: { name?: string; region?: string }
): boolean | null {
  const areasRaw = alert.areas || alert.area || '';
  if (!areasRaw) return null;
  const areasNorm = normalizeRegion(areasRaw);
  if (areasNorm.includes('polska') || areasNorm.includes('poland')) return true;

  const regionAliases = getRegionAliases(location.region || '');
  const cityNorm = normalizeRegion(location.name || '');

  for (const alias of regionAliases) {
    if (alias && areasNorm.includes(alias)) return true;
  }
  if (cityNorm && areasNorm.includes(cityNorm)) return true;

  const parts = areasNorm
    .split(/[,;]/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3);

  for (const part of parts) {
    for (const alias of regionAliases) {
      if (alias && (part.includes(alias) || alias.includes(part))) return true;
    }
    if (cityNorm && (part.includes(cityNorm) || cityNorm.includes(part))) return true;
  }
  return false;
}

const ALERT_PHRASE_PL: [RegExp, string][] = [
  [/\bsevere thunderstorm warning\b/gi, 'Ostrzeżenie przed silną burzą'],
  [/\bthunderstorm warning\b/gi, 'Ostrzeżenie przed burzą'],
  [/\bthunderstorm watch\b/gi, 'Możliwe burze'],
  [/\bhigh wind warning\b/gi, 'Ostrzeżenie przed silnym wiatrem'],
  [/\bwind advisory\b/gi, 'Silny wiatr'],
  [/\bstrong wind\b/gi, 'Silny wiatr'],
  [/\bheavy rain\b/gi, 'Ulewny deszcz'],
  [/\bflood warning\b/gi, 'Ostrzeżenie powodziowe'],
  [/\bflash flood\b/gi, 'Gwałtowne podtopienia'],
  [/\bheat advisory\b/gi, 'Upał'],
  [/\bexcessive heat\b/gi, 'Silny upał'],
  [/\bextreme cold\b/gi, 'Silny mróz'],
  [/\bfrost advisory\b/gi, 'Przymrozki'],
  [/\bfreezing rain\b/gi, 'Marznący deszcz'],
  [/\bdense fog\b/gi, 'Gęsta mgła'],
  [/\bwinter storm\b/gi, 'Śnieżyca'],
  [/\bsnow warning\b/gi, 'Ostrzeżenie przed śniegiem'],
  [/\byellow warning\b/gi, 'Ostrzeżenie 1° (żółte)'],
  [/\borange warning\b/gi, 'Ostrzeżenie 2° (pomarańczowe)'],
  [/\bred warning\b/gi, 'Alarm 3° (czerwony)'],
];

export function translateAlertHeadlinePl(text: string): string {
  let out = String(text || '').trim();
  if (!out) return '';
  const extraPairs: [RegExp, string][] = [
    [/\bextreme low temperature warning\b/gi, 'Alarm 3°: ekstremalnie niska temperatura'],
    [/\borange low temperature warning\b/gi, 'Ostrzeżenie 2°: niska temperatura'],
    [/\byellow low temperature warning\b/gi, 'Ostrzeżenie 1°: niska temperatura'],
    [/\bred low temperature warning\b/gi, 'Alarm 3°: niska temperatura'],
    [/\byellow snow\s*\/?\s*ice warning\b/gi, 'Ostrzeżenie 1°: śnieg i oblodzenie'],
    [/\borange snow\s*\/?\s*ice warning\b/gi, 'Ostrzeżenie 2°: śnieg i oblodzenie'],
    [/\byellow ice warning\b/gi, 'Ostrzeżenie 1°: oblodzenie / gołoledź'],
    [/\borange ice warning\b/gi, 'Ostrzeżenie 2°: silne oblodzenie'],
    [/\byellow fog warning\b/gi, 'Ostrzeżenie 1°: gęsta mgła'],
    [/\byellow wind warning\b/gi, 'Ostrzeżenie 1°: silny wiatr'],
    [/\borange wind warning\b/gi, 'Ostrzeżenie 2°: bardzo silny wiatr'],
    [/\byellow rain warning\b/gi, 'Ostrzeżenie 1°: intensywny deszcz'],
    [/\borange rain warning\b/gi, 'Ostrzeżenie 2°: ulewny deszcz'],
    [/\byellow thunderstorm warning\b/gi, 'Ostrzeżenie 1°: burze'],
    [/\borange thunderstorm warning\b/gi, 'Ostrzeżenie 2°: silne burze'],
    [/\blow temperature\b/gi, 'Niska temperatura'],
    [/\bhigh temperature\b/gi, 'Wysoka temperatura'],
    [/\bice warning\b/gi, 'Ostrzeżenie przed oblodzeniem'],
    [/\bfog warning\b/gi, 'Ostrzeżenie przed mgłą'],
  ];
  for (const [pattern, replacement] of extraPairs) {
    out = out.replace(pattern, replacement);
  }
  for (const [pattern, replacement] of ALERT_PHRASE_PL) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export interface TrainingZoneItem {
  id: HrZoneId;
  name: string;
  pctLabel: string;
  hrMin: number;
  hrMax: number;
  paceLabel: string;
  barClass: string;
  purpose: string;
  isCustom?: boolean;
}

export function calculateDefaultHrZones(hrRestInput?: number, hrMaxInput?: number): CustomHrZone[] {
  const hrRest = Math.max(35, Math.min(100, Number(hrRestInput) || 55));
  const hrMax = Math.max(hrRest + 40, Math.min(225, Number(hrMaxInput) || 185));
  const hrr = hrMax - hrRest;
  const bpm = (pct: number) => Math.round(hrRest + hrr * pct);

  return [
    { id: 'Z1', hrMin: bpm(0.5), hrMax: bpm(0.6) },
    { id: 'Z2', hrMin: bpm(0.6), hrMax: bpm(0.7) },
    { id: 'Z3', hrMin: bpm(0.7), hrMax: bpm(0.8) },
    { id: 'Z4', hrMin: bpm(0.8), hrMax: bpm(0.9) },
    { id: 'Z5', hrMin: bpm(0.9), hrMax: hrMax },
  ];
}

export function calculateTrainingZones(
  profile: RunnerProfile,
  bestEffort: { distKm: number; sec: number }
): TrainingZoneItem[] {
  const hrRest = Math.max(35, Math.min(100, Number(profile.hrRest) || 55));
  const hrMax = Math.max(hrRest + 40, Math.min(225, Number(profile.hrMax) || 185));
  const defaults = calculateDefaultHrZones(hrRest, hrMax);
  const customList =
    Array.isArray(profile.customHrZones) && profile.customHrZones.length === 5 ? profile.customHrZones : null;

  // Derive equivalent 10 km pace in sec/km from Riegel effort
  const eq10kSec = bestEffort.sec * Math.pow(10 / Math.max(1, bestEffort.distKm), riegelK(10));
  const pace10k = Math.max(170, Math.min(480, eq10kSec / 10));
  const fmt = (secPerKm: number) => {
    const rounded = Math.round(secPerKm);
    const m = Math.floor(rounded / 60);
    const s = rounded % 60;
    return `${m}:${String(s).padStart(2, '0')}/km`;
  };

  const baseMeta: {
    id: HrZoneId;
    name: string;
    defaultPct: string;
    paceLabel: string;
    barClass: string;
    purpose: string;
  }[] = [
    {
      id: 'Z1',
      name: 'Regeneracja',
      defaultPct: '50–60%',
      paceLabel: `${fmt(pace10k * 1.32)}+`,
      barClass: 'bg-sky-500',
      purpose: 'Rozbieganie regeneracyjne',
    },
    {
      id: 'Z2',
      name: 'Baza tlenowa (Easy)',
      defaultPct: '60–70%',
      paceLabel: `${fmt(pace10k * 1.18)}–${fmt(pace10k * 1.28)}`,
      barClass: 'bg-emerald-500',
      purpose: 'Budowanie wytrzymałości',
    },
    {
      id: 'Z3',
      name: 'Tempo / Maraton',
      defaultPct: '70–80%',
      paceLabel: `${fmt(pace10k * 1.07)}–${fmt(pace10k * 1.14)}`,
      barClass: 'bg-amber-500',
      purpose: 'Biegi ciągłe i II zakres',
    },
    {
      id: 'Z4',
      name: 'Próg mleczanowy (LT)',
      defaultPct: '80–90%',
      paceLabel: `${fmt(pace10k * 0.99)}–${fmt(pace10k * 1.04)}`,
      barClass: 'bg-orange-500',
      purpose: 'Interwały tempowe',
    },
    {
      id: 'Z5',
      name: 'VO2max / Interwał',
      defaultPct: '90–100%',
      paceLabel: `${fmt(pace10k * 0.89)}–${fmt(pace10k * 0.96)}`,
      barClass: 'bg-red-500',
      purpose: 'Odcinki na maks. pułapie tlen.',
    },
  ];

  return baseMeta.map((meta, idx) => {
    const defZone = defaults[idx];
    const customZone = customList?.find((c) => c.id === meta.id) || customList?.[idx];
    const isCustom = Boolean(customZone && Number.isFinite(customZone.hrMin) && Number.isFinite(customZone.hrMax));
    const zMin = isCustom
      ? Math.max(40, Math.min(230, Math.round(customZone!.hrMin)))
      : defZone.hrMin;
    const zMax = isCustom
      ? Math.max(zMin, Math.min(235, Math.round(customZone!.hrMax)))
      : defZone.hrMax;
    const pctLabel = isCustom
      ? `${Math.round((zMin / hrMax) * 100)}–${Math.round((zMax / hrMax) * 100)}% max`
      : meta.defaultPct;

    return {
      id: meta.id,
      name: meta.name,
      pctLabel,
      hrMin: zMin,
      hrMax: zMax,
      paceLabel: meta.paceLabel,
      barClass: meta.barClass,
      purpose: meta.purpose,
      isCustom,
    };
  });
}

export interface WindAnalysis {
  degree: number;
  cardinal: string;
  directionNamePl: string;
  oppositeCardinal: string;
  gustDiff: number;
  statusLabel: string;
  advice: string;
}

export function getWindAnalysis(degRaw: number | undefined, windKph: number, gustKph?: number): WindAnalysis {
  const deg = ((Math.round(degRaw ?? 0) % 360) + 360) % 360;
  const dirs = [
    { short: 'N', full: 'Północny', opp: 'S' },
    { short: 'NE', full: 'Północno-wschodni', opp: 'SW' },
    { short: 'E', full: 'Wschodni', opp: 'W' },
    { short: 'SE', full: 'Południowo-wschodni', opp: 'NW' },
    { short: 'S', full: 'Południowy', opp: 'N' },
    { short: 'SW', full: 'Południowo-zachodni', opp: 'NE' },
    { short: 'W', full: 'Zachodni', opp: 'E' },
    { short: 'NW', full: 'Północno-zachodni', opp: 'SE' },
  ];
  const idx = Math.round(deg / 45) % 8;
  const info = dirs[idx];
  const effectiveGust = Math.max(windKph, gustKph ?? windKph);
  const gustDiff = Math.max(0, Math.round(effectiveGust - windKph));

  let statusLabel = 'Słaby wiatr';
  let advice = 'Minimalny opór powietrza — kierunek trasy nie ma dużego znaczenia.';
  if (windKph >= 35 || effectiveGust >= 50) {
    statusLabel = 'Silny wiatr / porywy';
    advice = `Rozpocznij pętlę na ${info.short} (pod wiatr), żeby wracać na ${info.opp} z wiatrem w plecy.`;
  } else if (windKph >= 20 || gustDiff >= 15) {
    statusLabel = 'Odczuwalny wiatr';
    advice = `Planuj podbieg lub pierwszą połowę trasy w kierunku ${info.short}, a powrót z wiatrem.`;
  } else if (windKph >= 10) {
    statusLabel = 'Umiarkowany powiew';
    advice = 'Przyjemna wentylacja. Lekki opór przy biegu pod wiatr.';
  }

  return {
    degree: deg,
    cardinal: info.short,
    directionNamePl: info.full,
    oppositeCardinal: info.opp,
    gustDiff,
    statusLabel,
    advice,
  };
}

export function getAirQualityAssessment(
  aqi: number,
  pm25?: number,
  pm10?: number
): {
  label: string;
  toneClass: string;
  guidance: string;
  pm25Note: string;
  pm10Note: string;
} {
  const safeAqi = Math.max(1, Math.min(6, Math.round(aqi || 1)));
  const labels: Record<number, { label: string; toneClass: string; guidance: string }> = {
    1: {
      label: 'Dobra',
      toneClass: 'text-emerald-600 dark:text-emerald-400',
      guidance: 'Model wskazuje czyste powietrze — odpowiednie warunki na każdy typ treningu.',
    },
    2: {
      label: 'Akceptowalna',
      toneClass: 'text-sky-600 dark:text-sky-400',
      guidance: 'Korzystne warunki z modelu. Osoby szczególnie wrażliwe mogą skrócić najmocniejsze akcenty.',
    },
    3: {
      label: 'Umiarkowana',
      toneClass: 'text-amber-600 dark:text-amber-400',
      guidance:
        'Umiarkowany indeks US EPA (obejmuje pyły PM oraz ozon O₃ — latem częsty przy słońcu). Wybieraj tereny zielone.',
    },
    4: {
      label: 'Podwyższona',
      toneClass: 'text-orange-600 dark:text-orange-400',
      guidance:
        'Model wskazuje podwyższone zanieczyszczenie (pyły lub ozon) — rozważ spokojniejsze tempo (Z1/Z2) z dala od ulic.',
    },
    5: {
      label: 'Zła',
      toneClass: 'text-red-600 dark:text-red-400',
      guidance:
        'Model wskazuje słabą jakość powietrza — ogranicz ciężki wysiłek na zewnątrz lub przenieś trening pod dach.',
    },
    6: {
      label: 'Bardzo zła',
      toneClass: 'text-red-700 dark:text-red-300',
      guidance:
        'Model wskazuje bardzo wysokie zanieczyszczenie — zdecydowanie rozważ trening pod dachem (odczyt modelowy, nie komunikat RSO).',
    },
  };

  const pm25Note =
    pm25 === undefined
      ? 'Brak odczytu'
      : pm25 <= 15
      ? 'Niskie (≤15)'
      : pm25 <= 35
      ? 'Podwyższone (>15)'
      : 'Wysokie (>35)';

  const pm10Note =
    pm10 === undefined
      ? 'Brak odczytu'
      : pm10 <= 50
      ? 'Poniżej progu 50'
      : pm10 <= 100
      ? 'Chwilowe >50 (próg dop.)'
      : pm10 <= 150
      ? 'Chwilowe >100 (próg inf.)'
      : 'Chwilowe >150 (próg alarm.)';

  return {
    ...labels[safeAqi],
    pm25Note,
    pm10Note,
  };
}

export interface SmogWarningInfo {
  level: 0 | 1 | 2 | 3 | 4;
  isElevated: boolean;
  qualityLabel: string;
  titleStatus: string;
  toneClass: string;
  badgeBgClass: string;
  message: string;
  pm10RefLabel: string;
  surfaceStatus: string;
}

/**
 * Evaluates instantaneous model air-quality values strictly for informational display.
 * Never claims an official smog alarm or 1°–3° scale — those belong exclusively to RSO/GIOŚ.
 * Reference thresholds for PM10 follow Polish 24h levels (50 / 100 / 150 µg/m³), clearly labeled
 * as instantaneous model comparisons rather than statutory 24-hour averages.
 */
export function getSmogWarning(
  aqi: number,
  pm25?: number,
  pm10?: number
): SmogWarningInfo {
  const safeAqi = Math.max(1, Math.min(6, Math.round(aqi || 1)));
  const p25 = typeof pm25 === 'number' && Number.isFinite(pm25) ? pm25 : null;
  const p10 = typeof pm10 === 'number' && Number.isFinite(pm10) ? pm10 : null;

  const pm10RefLabel =
    p10 === null
      ? 'Brak odczytu PM10 z modelu'
      : p10 > 150
      ? 'Chwilowe PM10 >150 µg/m³ (próg alarmowy 24h wg rozporządzenia, tu tylko odczyt chwilowy)'
      : p10 > 100
      ? 'Chwilowe PM10 >100 µg/m³ (próg informowania 24h wg rozporządzenia, tu tylko odczyt chwilowy)'
      : p10 > 50
      ? 'Chwilowe PM10 >50 µg/m³ (próg dopuszczalny 24h wg rozporządzenia, tu tylko odczyt chwilowy)'
      : 'PM10 ≤50 µg/m³ (poniżej dobowego progu dopuszczalnego)';

  let level: 0 | 1 | 2 | 3 | 4 = 0;
  if ((p10 !== null && p10 > 150) || safeAqi >= 6) {
    level = 4;
  } else if ((p10 !== null && p10 > 100) || (p25 !== null && p25 > 50) || safeAqi === 5) {
    level = 3;
  } else if ((p10 !== null && p10 > 50) || (p25 !== null && p25 > 25) || safeAqi === 4) {
    level = 2;
  } else if (safeAqi === 3 || (p25 !== null && p25 > 15)) {
    level = 1;
  }

  const isDustLow = (p10 === null || p10 <= 50) && (p25 === null || p25 <= 25);

  if (level === 4) {
    return {
      level,
      isElevated: true,
      qualityLabel: 'Bardzo zła',
      titleStatus: 'Bardzo zła',
      toneClass: 'text-red-600 dark:text-red-400',
      badgeBgClass: 'bg-red-500/12 text-red-700 dark:text-red-300 border-red-500/35',
      message:
        p10 !== null && p10 > 150
          ? 'Chwilowe PM10 przekracza 150 µg/m³ (odniesienie do progu alarmowego 24h, ale w modelu jest to wartość chwilowa). Rozważ przeniesienie treningu pod dach.'
          : 'Model wskazuje bardzo złą jakość powietrza (indeks US EPA uwzględnia pyły i ozon O₃). Rozważ trening w pomieszczeniu.',
      pm10RefLabel,
      surfaceStatus: 'Bardzo zła (model)',
    };
  }

  if (level === 3) {
    return {
      level,
      isElevated: true,
      qualityLabel: 'Zła',
      titleStatus: 'Zła',
      toneClass: 'text-orange-600 dark:text-orange-400',
      badgeBgClass: 'bg-orange-500/12 text-orange-700 dark:text-orange-300 border-orange-500/35',
      message:
        p10 !== null && p10 > 100
          ? 'Chwilowe PM10 przekracza 100 µg/m³ (odniesienie do poziomu informowania 24h — wartość chwilowa, nie dobowa). Ogranicz mocny wysiłek na zewnątrz.'
          : 'Model wskazuje złą jakość powietrza (pyły PM lub ozon O₃). Ogranicz intensywność do spokojnego biegu lub wybierz bieżnię.',
      pm10RefLabel,
      surfaceStatus: 'Zła (model)',
    };
  }

  if (level === 2) {
    return {
      level,
      isElevated: true,
      qualityLabel: 'Podwyższona',
      titleStatus: 'Podwyższona',
      toneClass: 'text-amber-600 dark:text-amber-400',
      badgeBgClass: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/35',
      message:
        p10 !== null && p10 > 50
          ? 'Chwilowe PM10 przekracza 50 µg/m³ (odniesienie do poziomu dopuszczalnego 24h). Wybieraj parki lub las z dala od ruchu ulicznego.'
          : 'Model wskazuje podwyższone zanieczyszczenie powietrza (PM2.5/PM10 lub ozon O₃). Wrażliwe osoby powinny złagodzić tempo.',
      pm10RefLabel,
      surfaceStatus: 'Podwyższona (model)',
    };
  }

  if (level === 1) {
    return {
      level,
      isElevated: true,
      qualityLabel: 'Umiarkowana',
      titleStatus: 'Umiarkowana',
      toneClass: 'text-amber-600 dark:text-amber-400',
      badgeBgClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
      message: isDustLow
        ? 'Indeks US EPA jest umiarkowany przy niskich pyłach — może go podnosić ozon (O₃) lub inne gazy, zwłaszcza latem. Dobry czas na spokojny bieg w cieniu.'
        : 'Umiarkowana jakość powietrza w ocenie modelu. Wrażliwi biegacze powinni unikać ruchliwych arterii.',
      pm10RefLabel,
      surfaceStatus: 'Umiarkowana (model)',
    };
  }

  return {
    level: 0,
    isElevated: false,
    qualityLabel: 'Dobra',
    titleStatus: 'Dobra',
    toneClass: 'text-emerald-600 dark:text-emerald-400',
    badgeBgClass: 'bg-[var(--surface-muted)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
    message:
      'Model wskazuje dobrą jakość powietrza — niskie stężenia pyłów PM2.5/PM10 i brak podwyższonego indeksu US EPA.',
    pm10RefLabel,
    surfaceStatus: 'Dobra (model)',
  };
}

export interface HydrationPlan {
  hourlyMl: number;
  totalMl: number;
  sodiumMg: number;
  carryAdvice: string;
  intensityNote: string;
  weatherImpactNote: string;
  weatherFactors: string[];
}

export interface HydrationWeatherOptions {
  humidityPct?: number;
  uv?: number;
  isDay?: boolean;
}

export function calculateHydrationPlan(
  tempC: number,
  dewPointC: number,
  windKph: number,
  weightKg: number,
  durationMin: number,
  intensity: 'easy' | 'tempo',
  weatherOpts: HydrationWeatherOptions = {}
): HydrationPlan {
  const safeWeight = Math.max(40, Math.min(130, Number(weightKg) || 75));
  const humidity = weatherOpts.humidityPct;
  const uv = weatherOpts.uv ?? 0;
  const isDay = weatherOpts.isDay ?? true;

  const basePerHour = 360 + (safeWeight - 65) * 4.5;

  // Heat & cold thermal sweat adjustments
  let heatFactor = 0;
  if (tempC > 12) {
    heatFactor = (tempC - 12) * 26;
  } else if (tempC >= 4) {
    heatFactor = Math.max(-65, (tempC - 12) * 8);
  } else {
    // Cold air suppresses sweat slightly less aggressively due to thermal layers & respiratory loss
    heatFactor = -70;
    if (humidity !== undefined && humidity < 60) {
      heatFactor += 25;
    }
  }

  // Dew point & relative humidity effects on evaporation
  const dewPenalty = dewPointC > 14 ? (dewPointC - 14) * 22 : 0;
  let humidityPenalty = 0;
  if (humidity !== undefined) {
    if (humidity >= 75 && tempC >= 14) {
      humidityPenalty = (humidity - 75) * 2.2;
    } else if (humidity <= 40) {
      // Dry air increases unnoticed insensible & respiratory fluid loss
      humidityPenalty = 25;
    }
  }

  // Convective wind cooling (only effective in >= 8°C)
  const windCooling = tempC >= 8 ? Math.min(60, windKph * 1.4) : 0;

  // Solar / UV radiant heat load during daytime
  const solarFactor = isDay && uv >= 5 ? Math.min(75, (uv - 4) * 18) : 0;

  const effortMult = intensity === 'tempo' ? 1.24 : 1.0;

  const rawAdjusted = (basePerHour + heatFactor + dewPenalty + humidityPenalty + solarFactor - windCooling) * effortMult;
  const hourlyMl = Math.max(250, Math.min(1400, Math.round(rawAdjusted / 25) * 25));
  const totalMl = Math.round((hourlyMl * (durationMin / 60)) / 25) * 25;

  const sodiumPerLiter =
    tempC >= 22 || dewPointC >= 16 || (humidity !== undefined && humidity >= 82 && tempC >= 18)
      ? 720
      : tempC >= 12
      ? 500
      : 380;
  const sodiumMg = Math.round((totalMl / 1000) * sodiumPerLiter);

  let carryAdvice = 'Bez bidonu — nawodnij się przed i po biegu.';
  if (totalMl >= 900) {
    carryAdvice = 'Kamizelka biegowa lub 2× softflask 500 ml + tabletka z elektrolitami.';
  } else if (totalMl >= 450) {
    carryAdvice = 'Zabierz softflask 500 ml (woda + elektrolity).';
  } else if (durationMin >= 60 || totalMl >= 275) {
    carryAdvice = 'Mały softflask 250 ml lub pas biegowy zwiększy komfort.';
  }

  const weatherFactors: string[] = [
    `Temp. ${tempC.toFixed(0)}°C`,
    `Punkt rosy ${dewPointC.toFixed(0)}°C`,
    ...(humidity !== undefined ? [`Wilg. ${Math.round(humidity)}%`] : []),
    `Wiatr ${Math.round(windKph)} km/h`,
    ...(isDay && uv >= 3 ? [`UV ${Math.round(uv)}`] : []),
  ];

  let weatherImpactNote = 'Umiarkowane warunki termiczne — standardowe zapotrzebowanie na płyny.';
  if (tempC >= 24 || dewPointC >= 17) {
    weatherImpactNote =
      'Wysoka temperatura i duszne powietrze mocno podnoszą potliwość oraz zapotrzebowanie na sód.';
  } else if (tempC >= 18 && isDay && uv >= 6) {
    weatherImpactNote =
      'Silne nasłonecznienie (UV) przyspiesza nagrzewanie organizmu i stratę płynów mimo umiarkowanej temperatury.';
  } else if (tempC <= 3) {
    weatherImpactNote =
      humidity !== undefined && humidity <= 55
        ? 'Zimne i suche powietrze zmniejsza potliwość, ale zwiększa utratę wody przez oddychanie.'
        : 'Chłód ogranicza pocenie — po treningu warto uzupełnić ciepłe płyny z elektrolitami.';
  } else if (humidity !== undefined && humidity >= 80) {
    weatherImpactNote = 'Wysoka wilgotność utrudnia odparowanie potu — chłodzenie organizmu jest mniej wydajne.';
  } else if (windKph >= 20 && tempC >= 8) {
    weatherImpactNote = 'Chłodzący wiatr ułatwia termoregulację, lekko obniżając tempo pocenia.';
  }

  return {
    hourlyMl,
    totalMl,
    sodiumMg,
    carryAdvice,
    intensityNote:
      intensity === 'tempo'
        ? 'Wyższe tempo zwiększa produkcję ciepła i stratę elektrolitów o ~24%.'
        : 'Spokojny wysiłek tlenowy o umiarkowanej potliwości.',
    weatherImpactNote,
    weatherFactors,
  };
}

export function getVisibilityAnalysis(
  visKm: number | undefined,
  cloudPct: number | undefined,
  isDay: boolean,
  precipMm: number
): {
  visLabel: string;
  cloudLabel: string;
  headlampLabel: string;
  toneClass: string;
  desc: string;
} {
  const vis = visKm !== undefined ? Math.max(0, visKm) : 10;
  const cloud = cloudPct !== undefined ? Math.max(0, Math.min(100, cloudPct)) : 0;

  let headlampLabel = 'Dobra widoczność';
  let toneClass = 'text-emerald-600 dark:text-emerald-400';
  let desc = 'Warunki optyczne sprzyjają szybkiemu bieganiu bez dodatkowego oświetlenia.';

  if (!isDay) {
    headlampLabel = 'Zalecana czołówka i odblaski';
    toneClass = 'text-amber-600 dark:text-amber-400';
    desc = 'Po zmroku lub przed świtem włącz lampkę czołową i załóż elementy odblaskowe.';
  } else if (vis < 3 || precipMm >= 2) {
    headlampLabel = 'Ograniczona widoczność';
    toneClass = 'text-orange-600 dark:text-orange-400';
    desc = `Widoczność ${vis.toFixed(1)} km — wybierz jasną odzież lub kamizelkę odblaskową.`;
  } else if (cloud >= 85) {
    headlampLabel = 'Mocne zachmurzenie';
    toneClass = 'text-sky-600 dark:text-sky-400';
    desc = 'Pełne zachmurzenie przyciemnia leśne ścieżki — na zmierzchu przyda się lampka.';
  }

  return {
    visLabel: `${vis.toFixed(1)} km`,
    cloudLabel: `${Math.round(cloud)}%`,
    headlampLabel,
    toneClass,
    desc,
  };
}

export function getPressureBiometAnalysis(pressureMb: number): {
  status: string;
  toneClass: string;
  desc: string;
} {
  const p = Math.round(pressureMb || 1013);
  if (p < 1002) {
    return {
      status: 'Niskie ciśnienie (Niż)',
      toneClass: 'text-amber-600 dark:text-amber-400',
      desc: '',
    };
  }
  if (p <= 1022) {
    return {
      status: 'Ciśnienie w normie',
      toneClass: 'text-emerald-600 dark:text-emerald-400',
      desc: '',
    };
  }
  return {
    status: 'Wysokie ciśnienie (Wyż)',
    toneClass: 'text-sky-600 dark:text-sky-400',
    desc: '',
  };
}

export function getGoldenHourWindow(
  sunriseStr: string,
  sunsetStr: string
): {
  dawnWindow: string;
  duskWindow: string;
  dayLengthLabel: string;
} {
  const parseMin = (t: string): number | null => {
    if (!t.includes(':')) return null;
    const [h, m] = t.split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return null;
    return h * 60 + m;
  };
  const fmt = (totalMin: number) => {
    const safe = ((totalMin % 1440) + 1440) % 1440;
    return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
  };

  const sMin = parseMin(sunriseStr);
  const eMin = parseMin(sunsetStr);
  if (sMin === null || eMin === null) {
    return { dawnWindow: '--:--', duskWindow: '--:--', dayLengthLabel: '--h --m' };
  }
  const len = Math.max(0, eMin - sMin);
  return {
    dawnWindow: `${fmt(sMin - 25)}–${fmt(sMin + 35)}`,
    duskWindow: `${fmt(eMin - 40)}–${fmt(eMin + 25)}`,
    dayLengthLabel: `${Math.floor(len / 60)}h ${len % 60}m`,
  };
}

const COUNTRY_PL_MAP: Record<string, string> = {
  poland: 'Polska',
  germany: 'Niemcy',
  'czech republic': 'Czechy',
  czechia: 'Czechy',
  slovakia: 'Słowacja',
  ukraine: 'Ukraina',
  lithuania: 'Litwa',
  belarus: 'Białoruś',
  'united kingdom': 'Wielka Brytania',
  uk: 'Wielka Brytania',
  'united states of america': 'USA',
  usa: 'USA',
  italy: 'Włochy',
  spain: 'Hiszpania',
  france: 'Francja',
  austria: 'Austria',
  switzerland: 'Szwajcaria',
  norway: 'Norwegia',
  sweden: 'Szwecja',
  netherlands: 'Holandia',
  belgium: 'Belgia',
  croatia: 'Chorwacja',
  greece: 'Grecja',
  portugal: 'Portugalia',
  hungary: 'Węgry',
  romania: 'Rumunia',
  bulgaria: 'Bułgaria',
  turkey: 'Turcja',
  egypt: 'Egipt',
  ireland: 'Irlandia',
  denmark: 'Dania',
  finland: 'Finlandia',
};

export function formatLocationHeader(location: {
  name: string;
  region?: string;
  country?: string;
  tz_id?: string;
  localtime?: string;
}): {
  subtitle: string;
  title: string;
} {
  const rawCountry = (location.country || '').trim();
  const countryPl = COUNTRY_PL_MAP[rawCountry.toLowerCase()] || rawCountry;

  let localTimeStr = '';
  if (location.tz_id) {
    try {
      localTimeStr = new Intl.DateTimeFormat('pl-PL', {
        timeZone: location.tz_id,
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date());
    } catch {
      localTimeStr = '';
    }
  }
  if (!localTimeStr && location.localtime) {
    const timePart = location.localtime.split(' ')[1];
    if (timePart) localTimeStr = timePart.slice(0, 5);
  }

  const subtitleParts = [countryPl, localTimeStr ? `czas lokalny ${localTimeStr}` : ''].filter(Boolean);

  let regionPl = (location.region || '').trim();
  if (regionPl) {
    const regNorm = normalizeRegion(regionPl);
    for (const [plKey, aliases] of Object.entries(REGION_ALIASES)) {
      if (normalizeRegion(plKey) === regNorm || aliases.some((a) => normalizeRegion(a) === regNorm)) {
        regionPl = plKey.charAt(0).toUpperCase() + plKey.slice(1);
        break;
      }
    }
  }

  const cityName = (location.name || '').trim();
  const showRegion = regionPl && normalizeRegion(regionPl) !== normalizeRegion(cityName);

  return {
    subtitle: subtitleParts.join(' · '),
    title: showRegion ? `${cityName}, ${regionPl}` : cityName,
  };
}




