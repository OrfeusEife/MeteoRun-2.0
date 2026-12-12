import { POLAND_VOIVODESHIPS, findVoivodeshipByLatLon } from '../constants/polandMap';
import { REGION_ALIASES, WEATHER_PROXY_BASE } from '../constants/weather';
import type {
  RegionalAlert,
  RegionalAlertCategory,
  RegionalAlertSeverity,
  RegionalWarningsState,
  VoivodeshipId,
} from '../types/meteo';

const RSO_FEED_URL = 'https://komunikaty.tvp.pl/komunikatyxml/wszystkie/wszystkie/0?_format=json';
const IMGW_METEO_URL = 'https://danepubliczne.imgw.pl/api/data/warningsmeteo';
const RSO_CACHE_KEY = 'meteoRsoCache_v2';
const CACHE_TTL_MS = 10 * 60 * 1000;

export const SEVERITY_RANK: Record<RegionalAlertSeverity, number> = {
  info: 1,
  low: 2,
  medium: 3,
  high: 4,
};

export const SEVERITY_LABELS: Record<RegionalAlertSeverity, string> = {
  high: 'Alarm / 3°',
  medium: 'Ostrzeżenie 2°',
  low: 'Ostrzeżenie 1°',
  info: 'Komunikat RSO',
};

export const CATEGORY_LABELS: Record<RegionalAlertCategory, string> = {
  meteo: 'Meteorologiczne',
  hydro: 'Hydrologiczne',
  air: 'Jakość powietrza',
  road: 'Drogowe',
  general: 'Ogólne / Bezpieczeństwo',
  water: 'Woda pitna',
  security: 'Bezpieczeństwo (RCB)',
};

const TERYT_TO_ID: Record<string, VoivodeshipId> = Object.fromEntries(
  POLAND_VOIVODESHIPS.map((v) => [v.terytPrefix, v.id])
) as Record<string, VoivodeshipId>;

const RSO_ID_TO_ID: Record<string, VoivodeshipId> = Object.fromEntries(
  POLAND_VOIVODESHIPS.map((v) => [v.rsoId, v.id])
) as Record<string, VoivodeshipId>;

const SLUG_SET = new Set<string>(POLAND_VOIVODESHIPS.map((v) => v.id));

function normalizePl(s: string): string {
  return String(s || '')
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/\s+/g, ' ');
}

const CITY_VOIVODESHIP_FALLBACK: Record<string, VoivodeshipId> = {
  warszawa: 'mazowieckie',
  warsaw: 'mazowieckie',
  radom: 'mazowieckie',
  plock: 'mazowieckie',
  krakow: 'malopolskie',
  cracow: 'malopolskie',
  tarnow: 'malopolskie',
  zakopane: 'malopolskie',
  lodz: 'lodzkie',
  wroclaw: 'dolnoslaskie',
  walbrzych: 'dolnoslaskie',
  legnica: 'dolnoslaskie',
  poznan: 'wielkopolskie',
  kalisz: 'wielkopolskie',
  konin: 'wielkopolskie',
  gdansk: 'pomorskie',
  gdynia: 'pomorskie',
  sopot: 'pomorskie',
  slupsk: 'pomorskie',
  szczecin: 'zachodniopomorskie',
  koszalin: 'zachodniopomorskie',
  bydgoszcz: 'kujawsko-pomorskie',
  torun: 'kujawsko-pomorskie',
  lublin: 'lubelskie',
  bialystok: 'podlaskie',
  katowice: 'slaskie',
  gliwice: 'slaskie',
  czestochowa: 'slaskie',
  bielsko: 'slaskie',
  rzeszow: 'podkarpackie',
  kielce: 'swietokrzyskie',
  olsztyn: 'warminsko-mazurskie',
  elblag: 'warminsko-mazurskie',
  opole: 'opolskie',
  'zielona gora': 'lubuskie',
  'gorzow wielkopolski': 'lubuskie',
};

export function toVoivodeshipId(raw: string | undefined | null): VoivodeshipId | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (RSO_ID_TO_ID[trimmed]) return RSO_ID_TO_ID[trimmed];

  const norm = normalizePl(trimmed).replace(/\s*-\s*/g, '-');
  if (SLUG_SET.has(norm)) return norm as VoivodeshipId;

  for (const v of POLAND_VOIVODESHIPS) {
    if (normalizePl(v.name) === norm || v.id === norm) return v.id;
  }

  for (const [plKey, aliases] of Object.entries(REGION_ALIASES)) {
    const plSlug = normalizePl(plKey).replace(/\s*-\s*/g, '-');
    if (norm === plSlug || aliases.some((a) => normalizePl(a) === norm || norm.includes(normalizePl(a)))) {
      if (SLUG_SET.has(plSlug)) return plSlug as VoivodeshipId;
    }
  }
  return null;
}

export function resolveLocationVoivodeship(location?: {
  name?: string;
  region?: string;
  country?: string;
  lat?: number;
  lon?: number;
}): VoivodeshipId | null {
  if (!location) return null;

  const countryNorm = normalizePl(location.country || '');
  if (countryNorm && !countryNorm.includes('poland') && !countryNorm.includes('polska')) {
    return null;
  }

  if (typeof location.lat === 'number' && typeof location.lon === 'number') {
    const byCoords = findVoivodeshipByLatLon(location.lat, location.lon);
    if (byCoords) return byCoords;
  }

  const fromRegion = toVoivodeshipId(location.region);
  if (fromRegion) return fromRegion;

  const cityNorm = normalizePl(location.name || '');
  for (const [city, vId] of Object.entries(CITY_VOIVODESHIP_FALLBACK)) {
    if (cityNorm === city || cityNorm.includes(city)) return vId;
  }
  return null;
}

function parsePlDateTime(raw: string | undefined): number | null {
  if (!raw) return null;
  const clean = String(raw).trim();
  if (!clean || clean.startsWith('9999-')) return null;
  const iso = clean.includes('T') ? clean : clean.replace(' ', 'T');
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d.getTime();
}

function isNotExpired(validTo: string | undefined): boolean {
  if (!validTo || String(validTo).startsWith('9999-')) return true;
  const ts = parsePlDateTime(validTo);
  if (ts === null) return true;
  return ts >= Date.now();
}

/** True for a security communiqué that announces the end of the threat (e.g. "ALERT RCB ZAKOŃCZENIE"). */
export function isSecurityAllClear(alert: RegionalAlert): boolean {
  return /zakonczen|zakonczyl|odwolan|koniec alarmu/.test(normalizePl(`${alert.title} ${alert.shortcut}`));
}

/** A notice is shown until it ends (upcoming ones are shown too). */
export function isNoticeCurrent(alert: RegionalAlert, nowMs = Date.now()): boolean {
  if (!alert.validTo || String(alert.validTo).startsWith('9999-')) return true;
  const ts = parsePlDateTime(alert.validTo);
  return ts === null || ts >= nowMs;
}

export function isAlertOngoing(alert: RegionalAlert, nowMs = Date.now()): boolean {
  const fromTs = parsePlDateTime(alert.validFrom);
  const toTs = parsePlDateTime(alert.validTo);
  const started = fromTs === null || fromTs <= nowMs;
  const notEnded = toTs === null || toTs >= nowMs;
  return started && notEnded;
}

function normalizePhenomenonKey(title: string): string {
  return normalizePl(title)
    .replace(/\/\s*[123]\b/g, '')
    .replace(/\bstopnia\b/g, '')
    .replace(/\b[123]\./g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

interface RawRsoProvince {
  id?: string;
  name?: string;
  slug_name?: string;
}

interface RawRsoNewsItem {
  id: number | string;
  title?: string;
  shortcut?: string;
  content?: string;
  rso_alarm?: string | number;
  valid_from?: string;
  valid_to?: string;
  river_name?: string;
  location_name?: string;
  provinces?: Record<string, RawRsoProvince> | RawRsoProvince[];
}

interface RawImgwMeteoItem {
  id: string;
  nazwa_zdarzenia?: string;
  stopien?: string | number;
  prawdopodobienstwo?: string | number;
  obowiazuje_od?: string;
  obowiazuje_do?: string;
  tresc?: string;
  komentarz?: string;
  biuro?: string;
  teryt?: string[];
}

function classifyRsoItem(item: RawRsoNewsItem): {
  category: RegionalAlertCategory;
  severity: RegionalAlertSeverity;
  degree?: number;
} {
  const hay = normalizePl(`${item.title || ''} ${item.shortcut || ''} ${item.content || ''}`);

  let degree: number | undefined;
  if (
    hay.includes('trzeciego stopnia') ||
    /\b(3\s*(stopni|°)|iii\s*stopni|\/3\b|czerwon[ey])/i.test(hay) ||
    hay.includes('3°')
  ) {
    degree = 3;
  } else if (
    hay.includes('drugiego stopnia') ||
    /\b(2\s*(stopni|°)|ii\s*stopni|\/2\b|pomaranczow[ey])/i.test(hay) ||
    hay.includes('2°')
  ) {
    degree = 2;
  } else if (
    hay.includes('pierwszego stopnia') ||
    /\b(1\s*(stopni|°)|i\s*stopni|\/1\b|zolt[ey])/i.test(hay) ||
    hay.includes('1°')
  ) {
    degree = 1;
  }

  // Civil-protection / security communiqués (e.g. RCB alerts about air attacks on Ukraine, scrambled aircraft)
  // are neither meteo nor air quality, although they contain words like "powietrzny".
  const isSecurity =
    /\b(atak\w*\s+(powietrzn|rakiet|dron|lotnicz|zbrojn)|alarm\w*\s+powietrzn|przestrzen\w*\s+powietrzn|naruszeni\w+\s+(polskiej\s+)?(przestrzeni|granic)|poderwan\w+|mysliw\w+|lotnictw\w+|rakiet\w+|dron(y|ow|ami|em|a)?\b|schron\w*|zagrozeni\w+\s+atak\w*|ostrzezeni\w+\s+(przed\s+)?atak\w*)/.test(hay);

  let category: RegionalAlertCategory = 'general';
  // "zanieczyszczenie" alone also appears in drinking-water notices, which are not air-quality alerts
  // (and are not meteo either), so it only counts as air when the text does not talk about water.
  const mentionsWater = /\b(wod[aeyuąę]|wodoci|kranow|studn)/.test(hay);
  const mentionsAir = hay.includes('pm10') || hay.includes('pm2') || hay.includes('smog') || hay.includes('powietrz');
  if (isSecurity) {
    category = 'security';
  } else if (mentionsAir || (hay.includes('zanieczyszczeni') && !mentionsWater)) {
    category = 'air';
  } else if (
    mentionsWater &&
    (hay.includes('spozyci') || hay.includes('zdatn') || hay.includes('przydatnosc') || hay.includes('wodociag'))
  ) {
    category = 'water';
  } else if (item.river_name || hay.includes('stany wod') || hay.includes('hydrolog') || hay.includes('rzek') || hay.includes('wezbran')) {
    category = 'hydro';
  } else if (
    hay.includes('imgw') ||
    hay.includes('opady') ||
    hay.includes('mroz') ||
    hay.includes('wiatr') ||
    hay.includes('burz') ||
    hay.includes('mgly') ||
    hay.includes('oblodz') ||
    hay.includes('upal') ||
    hay.includes('snieg') ||
    hay.includes('przymrozk')
  ) {
    category = 'meteo';
  } else if (hay.includes('drog') || hay.includes('granic') || hay.includes('utrudnien') || hay.includes('kolejk')) {
    category = 'road';
  }

  let severity: RegionalAlertSeverity = 'info';
  if (String(item.rso_alarm) === '1' || degree === 3) {
    severity = degree === 1 ? 'low' : degree === 2 ? 'medium' : 'high';
  } else if (degree === 2) {
    severity = 'medium';
  } else if (degree === 1 || category === 'meteo' || category === 'air') {
    severity = 'low';
  }

  return { category, severity, degree };
}

function parseRsoPayload(newses: RawRsoNewsItem[]): RegionalAlert[] {
  const out: RegionalAlert[] = [];
  for (const item of newses) {
    if (!isNotExpired(item.valid_to)) continue;
    const rawProvs = Array.isArray(item.provinces)
      ? item.provinces
      : item.provinces
      ? Object.values(item.provinces)
      : [];

    const provSet = new Set<VoivodeshipId>();
    for (const p of rawProvs) {
      const id = toVoivodeshipId(p.slug_name) || toVoivodeshipId(p.name) || toVoivodeshipId(p.id);
      if (id) provSet.add(id);
    }
    if (provSet.size === 0) continue;

    const { category, severity, degree } = classifyRsoItem(item);
    // Everything is parsed: meteo/air items become warnings, the rest become separate notices (see fetchRegionalWarnings).

    out.push({
      id: `rso-${item.id}`,
      source: 'RSO',
      category,
      title: (item.title || 'Komunikat RSO').trim(),
      shortcut: (item.shortcut || '').trim(),
      content: (item.content || '').replace(/\r\n/g, '\n').trim(),
      severity,
      degree,
      isRsoAlarm: String(item.rso_alarm) === '1',
      provinces: Array.from(provSet),
      validFrom: item.valid_from || '',
      validTo: item.valid_to || '',
      riverName: item.river_name || undefined,
      locationName: item.location_name || undefined,
    });
  }
  return out;
}

async function fetchWithTimeout(url: string, ms = 5000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchRsoFeed(): Promise<RawRsoNewsItem[] | null> {
  try {
    const cachedRaw = localStorage.getItem(RSO_CACHE_KEY);
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw) as { ts: number; newses: RawRsoNewsItem[] };
      if (Date.now() - cached.ts < CACHE_TTL_MS && Array.isArray(cached.newses)) {
        return cached.newses;
      }
    }
  } catch {
    // ignore cache error
  }

  const encoded = encodeURIComponent(RSO_FEED_URL);
  const candidates: { url: string; wrapped?: boolean }[] = [
    { url: `${WEATHER_PROXY_BASE}/rso` },
    { url: RSO_FEED_URL },
    { url: `https://api.allorigins.win/raw?url=${encoded}` },
    { url: `https://api.allorigins.win/get?url=${encoded}`, wrapped: true },
    { url: `https://api.cors.lol/?url=${encoded}` },
    { url: `https://api.codetabs.com/v1/proxy?quest=${encoded}` },
  ];

  for (const candidate of candidates) {
    try {
      const res = await fetchWithTimeout(candidate.url, 4800);
      if (!res.ok) continue;
      const json = await res.json();
      const payload = candidate.wrapped && typeof json?.contents === 'string' ? JSON.parse(json.contents) : json;
      if (Array.isArray(payload?.newses)) {
        try {
          localStorage.setItem(RSO_CACHE_KEY, JSON.stringify({ ts: Date.now(), newses: payload.newses }));
        } catch {
          // ignore quota error
        }
        return payload.newses as RawRsoNewsItem[];
      }
    } catch {
      // try next fallback
    }
  }
  return null;
}

async function fetchImgwMeteoFeed(): Promise<{ meteo: RegionalAlert[]; ok: boolean }> {
  const meteo: RegionalAlert[] = [];
  let ok = false;

  for (const url of [`${WEATHER_PROXY_BASE}/imgw`, IMGW_METEO_URL]) {
    try {
      const res = await fetchWithTimeout(url, 6500);
      if (!res.ok) continue;
      const items = (await res.json()) as RawImgwMeteoItem[];
      if (Array.isArray(items)) {
        ok = true;
        for (const item of items) {
          if (!isNotExpired(item.obowiazuje_do)) continue;
          const provSet = new Set<VoivodeshipId>();
          for (const t of item.teryt || []) {
            const p = TERYT_TO_ID[String(t).slice(0, 2)];
            if (p) provSet.add(p);
          }
          if (provSet.size === 0) continue;
          const deg = Number(item.stopien) || 1;
          const severity: RegionalAlertSeverity = deg >= 3 ? 'high' : deg === 2 ? 'medium' : 'low';
          meteo.push({
            id: `imgw-m-${item.id}`,
            source: 'IMGW-Meteo',
            category: 'meteo',
            title: (item.nazwa_zdarzenia || 'Ostrzeżenie IMGW').trim(),
            shortcut: `IMGW-PIB · Ostrzeżenie ${deg}. stopnia${
              item.prawdopodobienstwo ? ` (${item.prawdopodobienstwo}%)` : ''
            }`,
            content: [item.tresc, item.komentarz && item.komentarz !== 'Brak.' ? item.komentarz : '']
              .filter(Boolean)
              .join('\n'),
            severity,
            degree: deg,
            provinces: Array.from(provSet),
            validFrom: item.obowiazuje_od || '',
            validTo: item.obowiazuje_do || '',
            probability: item.prawdopodobienstwo ? String(item.prawdopodobienstwo) : undefined,
            office: item.biuro || undefined,
          });
        }
        break;
      }
    } catch {
      // try next fallback
    }
  }

  return { meteo, ok };
}

function mergeAlerts(rsoAlerts: RegionalAlert[], imgwAlerts: RegionalAlert[]): RegionalAlert[] {
  const merged: RegionalAlert[] = [];
  const coveredRsoKeys = new Set<string>();

  for (const imgw of imgwAlerts) {
    const titleNorm = normalizePl(imgw.title);
    let matchedRso = false;
    let matchedRsoAlarm = false;

    for (const rso of rsoAlerts) {
      const rsoTitleNorm = normalizePl(rso.title);
      const sharesTitle = rsoTitleNorm.includes(titleNorm) || titleNorm.includes(rsoTitleNorm);
      const isImgwCopy = normalizePl(rso.shortcut).includes('imgw') || rso.category === 'meteo';
      const sharesProvince = rso.provinces.some((p) => imgw.provinces.includes(p));

      if (sharesTitle && isImgwCopy && sharesProvince) {
        matchedRso = true;
        for (const p of rso.provinces) {
          if (imgw.provinces.includes(p)) {
            coveredRsoKeys.add(`${rso.id}::${p}`);
          }
        }
        if (rso.isRsoAlarm) matchedRsoAlarm = true;
      }
    }

    merged.push({
      ...imgw,
      source: matchedRso ? 'RSO + IMGW' : imgw.source,
      isRsoAlarm: matchedRsoAlarm || imgw.isRsoAlarm,
    });
  }

  for (const rso of rsoAlerts) {
    const remainingProvinces = rso.provinces.filter((p) => !coveredRsoKeys.has(`${rso.id}::${p}`));
    if (remainingProvinces.length > 0) {
      merged.push({ ...rso, provinces: remainingProvinces });
    }
  }

  return merged;
}

export function resolveRegionalAlerts(alerts: RegionalAlert[], nowMs = Date.now()): RegionalAlert[] {
  const activeOrUpcoming = alerts.filter((alert) => {
    if (!alert.validTo || String(alert.validTo).startsWith('9999-')) return true;
    const ts = parsePlDateTime(alert.validTo);
    return ts === null || ts >= nowMs;
  });

  // Deduplicate advance/overlapping alerts per (province, phenomenon):
  // Keep ongoing alert first (or nearest upcoming if none ongoing yet), suppressing follow-up waves until current ends.
  const winnerByProvinceAndPhenomenon = new Map<string, RegionalAlert>();

  const pickBetterForProvince = (curr: RegionalAlert, cand: RegionalAlert): RegionalAlert => {
    const currOngoing = isAlertOngoing(curr, nowMs);
    const candOngoing = isAlertOngoing(cand, nowMs);
    if (currOngoing !== candOngoing) {
      return candOngoing ? cand : curr;
    }

    if (currOngoing && candOngoing) {
      const sevDiff = SEVERITY_RANK[cand.severity] - SEVERITY_RANK[curr.severity];
      if (sevDiff !== 0) return sevDiff > 0 ? cand : curr;
      const currEnd = parsePlDateTime(curr.validTo) ?? Number.MAX_SAFE_INTEGER;
      const candEnd = parsePlDateTime(cand.validTo) ?? Number.MAX_SAFE_INTEGER;
      if (candEnd !== currEnd) return candEnd < currEnd ? cand : curr;
      return cand.source.includes('IMGW') && !curr.source.includes('IMGW') ? cand : curr;
    }

    const currStart = parsePlDateTime(curr.validFrom) ?? Number.MAX_SAFE_INTEGER;
    const candStart = parsePlDateTime(cand.validFrom) ?? Number.MAX_SAFE_INTEGER;
    if (candStart !== currStart) return candStart < currStart ? cand : curr;
    const rankDiff = SEVERITY_RANK[cand.severity] - SEVERITY_RANK[curr.severity];
    if (rankDiff !== 0) return rankDiff > 0 ? cand : curr;
    return curr;
  };

  for (const alert of activeOrUpcoming) {
    const phenom = normalizePhenomenonKey(alert.title);
    for (const p of alert.provinces) {
      const key = `${p}::${phenom}`;
      const existing = winnerByProvinceAndPhenomenon.get(key);
      if (!existing) {
        winnerByProvinceAndPhenomenon.set(key, alert);
      } else {
        winnerByProvinceAndPhenomenon.set(key, pickBetterForProvince(existing, alert));
      }
    }
  }

  const deduped: RegionalAlert[] = [];
  for (const alert of activeOrUpcoming) {
    const phenom = normalizePhenomenonKey(alert.title);
    const winningProvinces = alert.provinces.filter(
      (p) => winnerByProvinceAndPhenomenon.get(`${p}::${phenom}`)?.id === alert.id
    );
    if (winningProvinces.length > 0) {
      deduped.push({ ...alert, provinces: winningProvinces });
    }
  }

  return deduped.sort((a, b) => {
    const aOn = isAlertOngoing(a, nowMs) ? 1 : 0;
    const bOn = isAlertOngoing(b, nowMs) ? 1 : 0;
    if (aOn !== bOn) return bOn - aOn;
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    const tA = parsePlDateTime(a.validFrom) ?? Number.MAX_SAFE_INTEGER;
    const tB = parsePlDateTime(b.validFrom) ?? Number.MAX_SAFE_INTEGER;
    return tA - tB;
  });
}

export async function fetchRegionalWarnings(): Promise<RegionalWarningsState> {
  const [rsoRaw, imgw] = await Promise.all([fetchRsoFeed(), fetchImgwMeteoFeed()]);

  const rsoParsed = rsoRaw ? parseRsoPayload(rsoRaw) : [];
  const isWarning = (a: RegionalAlert) => a.category === 'meteo' || a.category === 'air';
  const rsoAlerts = rsoParsed.filter(isWarning);
  const notices = rsoParsed.filter((a) => !isWarning(a));
  const combined = mergeAlerts(rsoAlerts, imgw.meteo);

  const rsoLoaded = rsoRaw !== null;
  const imgwLoaded = imgw.ok;

  return {
    alerts: combined,
    notices,
    loading: false,
    fetchedAt: new Date().toISOString(),
    rsoLoaded,
    imgwLoaded,
    error: !rsoLoaded && !imgwLoaded ? 'Nie udało się połączyć z RSO ani IMGW-PIB.' : null,
  };
}

export interface ProvinceAlertSummary {
  count: number;
  maxSeverity: RegionalAlertSeverity | null;
  alerts: RegionalAlert[];
}

export function summarizeAlertsByProvince(alerts: RegionalAlert[]): Record<VoivodeshipId, ProvinceAlertSummary> {
  const map = Object.fromEntries(
    POLAND_VOIVODESHIPS.map((v) => [v.id, { count: 0, maxSeverity: null, alerts: [] }])
  ) as unknown as Record<VoivodeshipId, ProvinceAlertSummary>;

  for (const alert of alerts) {
    if (!isNotExpired(alert.validTo)) continue;
    for (const p of alert.provinces) {
      const entry = map[p];
      if (!entry) continue;
      entry.alerts.push(alert);
      entry.count += 1;
      if (!entry.maxSeverity || SEVERITY_RANK[alert.severity] > SEVERITY_RANK[entry.maxSeverity]) {
        entry.maxSeverity = alert.severity;
      }
    }
  }
  return map;
}

export function formatAlertDateTime(raw: string): string {
  if (!raw) return '—';
  if (String(raw).startsWith('9999-')) return 'do odwołania';
  const ts = parsePlDateTime(raw);
  if (ts === null) return raw;
  return new Date(ts).toLocaleString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
