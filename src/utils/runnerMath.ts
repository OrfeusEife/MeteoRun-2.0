import {
  MOON_PHASES,
  REGION_ALIASES,
  RUN_TYPE_META,
  WEATHER_CODE_TRANSLATIONS,
  WEATHER_ICONS,
} from '../constants/weather';
import type {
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
  if (dp < 10) return { status: 'Błyskawiczne', tone: 'good', desc: 'Pot odparowuje bez przeszkód.' };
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
    text: `Aktualna ocena: ${cs ? cs.toFixed(1) : '--'}/10.${
      bestHour ? ` Najkorzystniejsze okno w prognozie: ${bestTimeLabel} (${bestScore.toFixed(1)}/10).` : ''
    }`,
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

export function getBestEquivalentEffort(
  runs: RunnerRun[],
  records: RunnerRecords,
  profile: RunnerProfile
): { distKm: number; sec: number; source: 'log' | 'pb' | 'profile' } {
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

  if (lc.length > 0) return lc[0];

  const pm: { key: keyof RunnerRecords; d: number }[] = [
    { key: 'd5k', d: 5 },
    { key: 'd10k', d: 10 },
    { key: 'd21k', d: 21.097 },
    { key: 'd42k', d: 42.195 },
  ];
  const pc: { distKm: number; sec: number; eq10k: number; source: 'pb' }[] = [];
  for (const pb of pm) {
    const s = timeStringToSeconds(records[pb.key]);
    if (s > 0) {
      pc.push({ distKm: pb.d, sec: s, source: 'pb', eq10k: s * Math.pow(10 / pb.d, riegelK(pb.d)) });
    }
  }
  if (pc.length > 0) {
    pc.sort((a, b) => a.eq10k - b.eq10k);
    return pc[0];
  }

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

function simpleHash(str: string): string {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(36);
}

async function tryGoogleGtx(texts: string[], source: string, target: string): Promise<string[]> {
  const out: string[] = [];
  for (const text of texts) {
    if (!text || text.trim().length < 2) {
      out.push(text);
      continue;
    }
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${source}&tl=${target}&dt=t&q=${encodeURIComponent(
      text.slice(0, 1500)
    )}`;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const translated = (data?.[0] || []).map((p: unknown[]) => (p?.[0] as string) || '').join('').trim();
      out.push(translated || text);
    } catch {
      out.push(text);
    }
  }
  return out;
}

async function tryMyMemory(texts: string[], source: string, target: string): Promise<string[]> {
  const out: string[] = [];
  for (const text of texts) {
    if (!text || text.trim().length < 2) {
      out.push(text);
      continue;
    }
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text.slice(0, 500)
    )}&langpair=${source}|${target}`;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const translated = data?.responseData?.translatedText as string | undefined;
      if (translated && !/MYMEMORY WARNING/i.test(translated)) out.push(translated);
      else out.push(text);
    } catch {
      out.push(text);
    }
  }
  return out;
}

export async function translateBatch(texts: string[], source = 'en', target = 'pl'): Promise<string[]> {
  if (!texts || texts.length === 0) return texts;
  const results = new Array<string>(texts.length).fill('');
  const toTranslate: { i: number; text: string; key: string }[] = [];

  texts.forEach((t, i) => {
    const clean = String(t || '').trim();
    if (!clean || clean.length < 2) {
      results[i] = clean;
      return;
    }
    const key = `tr_${target}_${simpleHash(clean)}`;
    try {
      const cached = localStorage.getItem(key);
      if (cached) {
        results[i] = cached;
        return;
      }
    } catch {
      // ignore storage errors
    }
    toTranslate.push({ i, text: clean, key });
  });

  if (toTranslate.length === 0) return results;
  const batchTexts = toTranslate.map((x) => x.text);

  try {
    const res = await tryGoogleGtx(batchTexts, source, target);
    let anyTranslated = false;
    toTranslate.forEach((item, idx) => {
      const tr = res[idx] || item.text;
      results[item.i] = tr;
      if (tr !== item.text) {
        anyTranslated = true;
        try {
          localStorage.setItem(item.key, tr);
        } catch {
          // ignore
        }
      }
    });
    if (anyTranslated) return results;
  } catch {
    // fallback to MyMemory
  }

  try {
    const res = await tryMyMemory(batchTexts, source, target);
    toTranslate.forEach((item, idx) => {
      const tr = res[idx] || item.text;
      results[item.i] = tr;
      if (tr !== item.text) {
        try {
          localStorage.setItem(item.key, tr);
        } catch {
          // ignore
        }
      }
    });
    return results;
  } catch {
    toTranslate.forEach((item) => {
      results[item.i] = item.text;
    });
    return results;
  }
}
