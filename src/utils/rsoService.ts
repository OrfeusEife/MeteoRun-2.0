import { POLAND_VOIVODESHIPS, VOIVODESHIP_BY_ID, findVoivodeshipByLatLon } from '../constants/polandMap';
import { REGION_ALIASES, WEATHER_PROXY_BASE } from '../constants/weather';
import type {
  PolishAdminArea,
  RegionalAlert,
  RegionalAlertCategory,
  RegionalAlertSeverity,
  RegionalWarningsState,
  VoivodeshipId,
  WarningScopeLevel,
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

const ADMIN_CACHE_KEY = 'meteoAdminAreaCache_v1';
const ADMIN_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const adminAreaMemoryCache = new Map<string, PolishAdminArea>();

function cleanCommuneDisplay(raw: string): string {
  return String(raw || '')
    .replace(/\s*\((?:miasto|obszar wiejski|gmina(?:\s+miejska|\s+wiejska|\s+miejsko-wiejska)?)\)\s*$/i, '')
    .trim();
}

export function formatPowiatDisplay(raw: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (/^powiat\s+/i.test(clean)) return clean;
  return `powiat ${clean}`;
}

export async function resolvePolishAdminArea(location?: {
  name?: string;
  region?: string;
  country?: string;
  lat?: number;
  lon?: number;
}): Promise<PolishAdminArea | null> {
  if (!location) return null;
  const voivodeshipId = resolveLocationVoivodeship(location);
  if (!voivodeshipId) return null;

  const voivodeshipName = VOIVODESHIP_BY_ID[voivodeshipId]?.displayName || voivodeshipId;
  const fallbackArea: PolishAdminArea = {
    voivodeshipId,
    voivodeshipName,
    powiatName: '',
    gminaName: String(location.name || '').trim(),
    teryt4: '',
    teryt6: '',
    source: 'fallback',
  };

  if (typeof location.lat !== 'number' || typeof location.lon !== 'number') {
    return fallbackArea;
  }

  const cacheKey = `${location.lat.toFixed(3)},${location.lon.toFixed(3)}`;
  const memHit = adminAreaMemoryCache.get(cacheKey);
  if (memHit) return memHit;

  try {
    const rawCache = localStorage.getItem(ADMIN_CACHE_KEY);
    if (rawCache) {
      const parsed = JSON.parse(rawCache) as Record<string, { ts: number; data: PolishAdminArea }>;
      const entry = parsed?.[cacheKey];
      if (entry && Date.now() - entry.ts < ADMIN_CACHE_TTL_MS && entry.data?.voivodeshipId) {
        adminAreaMemoryCache.set(cacheKey, entry.data);
        return entry.data;
      }
    }
  } catch {
    // ignore cache read errors
  }

  try {
    const xy = `${location.lon.toFixed(5)},${location.lat.toFixed(5)},4326`;
    const uldkUrl = `https://uldk.gugik.gov.pl/?request=GetCommuneByXY&xy=${encodeURIComponent(xy)}&result=voivodeship,county,commune,teryt`;
    const res = await fetchWithTimeout(uldkUrl, 3600);
    if (!res.ok) return fallbackArea;
    const text = (await res.text()).trim();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2 || lines[0] !== '0') return fallbackArea;

    const [rawVoiv = '', rawCounty = '', rawCommune = '', rawTeryt = ''] = lines[1].split('|');
    const resolvedVoivId = toVoivodeshipId(rawVoiv) || voivodeshipId;
    const digits = rawTeryt.replace(/\D/g, '');
    const teryt4 = digits.slice(0, 4);
    const teryt6 = digits.slice(0, 6);
    const gminaName = cleanCommuneDisplay(rawCommune) || fallbackArea.gminaName;
    const powiatName = rawCounty.trim();

    const area: PolishAdminArea = {
      voivodeshipId: resolvedVoivId,
      voivodeshipName: VOIVODESHIP_BY_ID[resolvedVoivId]?.displayName || voivodeshipName,
      powiatName,
      gminaName,
      teryt4,
      teryt6,
      source: 'uldk',
    };

    adminAreaMemoryCache.set(cacheKey, area);
    try {
      const rawCache = localStorage.getItem(ADMIN_CACHE_KEY);
      const parsed = rawCache
        ? (JSON.parse(rawCache) as Record<string, { ts: number; data: PolishAdminArea }>)
        : {};
      const keys = Object.keys(parsed);
      if (keys.length >= 30) {
        const oldest = keys.sort((a, b) => (parsed[a]?.ts || 0) - (parsed[b]?.ts || 0))[0];
        if (oldest) delete parsed[oldest];
      }
      parsed[cacheKey] = { ts: Date.now(), data: area };
      localStorage.setItem(ADMIN_CACHE_KEY, JSON.stringify(parsed));
    } catch {
      // ignore quota errors
    }

    return area;
  } catch {
    return fallbackArea;
  }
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
  city?: string;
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
  latitude?: number | string | null;
  longitude?: number | string | null;
  river_name?: string;
  location_name?: string;
  provinces?: Record<string, RawRsoProvince> | RawRsoProvince[];
}

function stripAdminPrefix(s: string): string {
  return normalizePl(s)
    .replace(/\b(?:powiatu|powiatow|powiaty|powiat|pow\.)\b/g, ' ')
    .replace(/\b(?:gminy|gmina|gm\.|m\.st\.|miasta|miasto|m\.)\b/g, ' ')
    .replace(/\b(?:obszar\s+wiejski|miejsko-wiejska|wiejska|miejska)\b/g, ' ')
    .replace(/[^a-z0-9\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeGeoWord(w: string): string {
  let out = w.trim();
  if (out.length >= 6) {
    out = out
      .replace(/(?:skiego|skiemu|skiej|skich|skimi|skim)$/, 'ski')
      .replace(/(?:ckiego|ckiemu|ckiej|ckich|ckimi|ckim)$/, 'cki')
      .replace(/(?:dzkiego|dzkiemu|dzkiej|dzkich|dzkimi|dzkim)$/, 'dzki');
  }
  if (out.length >= 5) {
    out = out.replace(/(?:ska|cka|dzka)$/, (m) => `${m.slice(0, -1)}i`);
  }
  if (out.length >= 5) {
    out = out.replace(/(?:ach|ami|owi|iem|ow|ie|iu|ej|em|ym|om|[aeiyou])$/, '');
    out = out.replace(/c$/, 'k').replace(/dz$/, 'd');
  } else if (out.length === 4) {
    out = out.replace(/[aeiyou]$/, '');
  }
  return out;
}

export function matchesPolishGeoName(a: string, b: string): boolean {
  const cleanA = stripAdminPrefix(a);
  const cleanB = stripAdminPrefix(b);
  if (!cleanA || !cleanB) return false;
  if (cleanA === cleanB) return true;

  const wordsA = cleanA.split(/[\s-]+/).filter((w) => w.length >= 2);
  const wordsB = cleanB.split(/[\s-]+/).filter((w) => w.length >= 2);
  if (wordsA.length === 0 || wordsB.length === 0) return false;

  const stemsA = wordsA.map(normalizeGeoWord);
  const stemsB = wordsB.map(normalizeGeoWord);

  if (stemsA.length === stemsB.length) {
    return stemsA.every((sa, i) => {
      const sb = stemsB[i];
      if (sa === sb) return true;
      const minLen = Math.min(sa.length, sb.length);
      if (minLen >= 5 && (sa.startsWith(sb) || sb.startsWith(sa))) return true;
      return false;
    });
  }

  // Handle e.g. "Bielsko" vs "Bielsko-Biała" or "Lidzbark" vs "Lidzbark Warmiński"
  if (stemsA.length === 1 && stemsA[0].length >= 5 && stemsB.includes(stemsA[0])) return true;
  if (stemsB.length === 1 && stemsB[0].length >= 5 && stemsA.includes(stemsB[0])) return true;
  return false;
}

function splitPolishList(raw: string): string[] {
  return raw
    // NB: \b is ASCII-only in JS, so \bi\b would cut "iławski" into "i" + "ławski"; split on whitespace-delimited conjunctions
    .split(/,|;|\s+oraz\s+|\s+i\s+/i)
    .map((s) => s.replace(/^[:\s\-]+|[:\s\-]+$/g, '').trim())
    .filter((s) => s.length >= 3 && !/^(?:wszystk|cal[ey]g?o|wojewodzt|obszar|teren|dla|na|w|z|od|do|o)$/i.test(normalizePl(s)));
}

function extractRsoGeoTargets(item: RawRsoNewsItem, rawProvs: RawRsoProvince[]): {
  targetCounties: string[];
  targetCountiesByProvince: Record<string, string[]>;
  targetMunicipalities: string[];
  latitude?: number;
  longitude?: number;
} {
  const counties = new Set<string>();
  const countiesByProv: Record<string, Set<string>> = {};
  const addCounty = (name: string, prov: string) => {
    counties.add(name);
    (countiesByProv[prov] ||= new Set<string>()).add(name);
  };
  const munis = new Set<string>();

  for (const p of rawProvs) {
    const city = String(p.city || '').trim();
    if (city) munis.add(city);
  }
  const locName = String(item.location_name || '').trim();
  if (locName) munis.add(locName);

  const combined = `${item.title || ''}\n${item.shortcut || ''}\n${item.content || ''}`;
  const combinedNorm = normalizePl(combined);
  const mentionsWholeProvince = /cal(?:ego|ym|e)\s+wojewodztw|wszystkich\s+powiat/.test(combinedNorm);

  if (!mentionsWholeProvince) {
    const countyRegex =
      /(?:na\s+terenie:?\s+)?\bpowiat(?:y|ów|u|owi|em|ach)?\s*:?\s*([^.;\n()]+)/gi;
    let m: RegExpExecArray | null;
    while ((m = countyRegex.exec(combined)) !== null) {
      let segment = m[1];
      segment = segment.split(/\b(?:o\s+siln|w\s+spraw|dotycz|od\s+dnia|do\s+dnia|prognoz|ludnoś|w\s+godz|obowiąz|ostrzeg|komunikat)\b/i)[0];
      // Which voivodeship is this list attributed to? Use the closest "województwo X" / "woj. X" right before it.
      const before = combined.slice(Math.max(0, m.index - 90), m.index);
      let attributed = '*';
      const vRx = /(?:wojew[oó]dztw\w*|woj\.)\s+([A-Za-ząćęłńóśźżĄĆĘŁŃÓŚŹŻ]+(?:\s*-\s*[A-Za-ząćęłńóśźżĄĆĘŁŃÓŚŹŻ]+)?)/gi;
      let vm: RegExpExecArray | null;
      while ((vm = vRx.exec(before)) !== null) {
        const id = toVoivodeshipId(vm[1]);
        if (id) attributed = id;
      }
      for (const entry of splitPolishList(segment)) {
        const cleaned = entry.replace(/^(?:powiat(?:y|ów|u)?|pow\.)\s+/i, '').trim();
        if (cleaned.length >= 3 && cleaned.length <= 45) {
          addCounty(cleaned, attributed);
        }
      }
    }

    const powDotRegex = /\bpow\.\s*([A-ZĄĆĘŁŃÓŚŹŻa-ząćęłńóśźż\-]{3,32})/gi;
    while ((m = powDotRegex.exec(combined)) !== null) {
      counties.add(m[1].trim());
    }
  }

  // Municipality / city / village extraction
  const muniPatterns = [
    /\bgmin(?:a|y|ie|ę|ą)?\s+([A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźżA-ZĄĆĘŁŃÓŚŹŻ\-]{2,32}(?:\s+[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż\-]{2,24})?)/g,
    /\bgm\.\s*([A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźżA-ZĄĆĘŁŃÓŚŹŻ\-]{2,32})/g,
    /\bm\.\s*([A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźżA-ZĄĆĘŁŃÓŚŹŻ\-]{2,32}(?:\s+[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż\-]{2,24})?)/g,
    /\bw\s+miejscowości\s+([A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż\-]{2,32}(?:\s+[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż\-]{2,24})?)/gi,
    /TEST\s+SYREN\s*[-–—]\s*([A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźżA-ZĄĆĘŁŃÓŚŹŻ\-]{2,32}(?:\s+[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż\-]{2,24})?)/gi,
  ];
  for (const rx of muniPatterns) {
    let m: RegExpExecArray | null;
    while ((m = rx.exec(combined)) !== null) {
      const val = m[1].trim();
      if (val && !/^(?:dnia|godz|roku|ul\.|nr)$/i.test(val)) {
        munis.add(val);
      }
    }
  }

  const latNum = item.latitude !== null && item.latitude !== undefined ? Number(item.latitude) : NaN;
  const lonNum = item.longitude !== null && item.longitude !== undefined ? Number(item.longitude) : NaN;
  const validCoords =
    Number.isFinite(latNum) &&
    Number.isFinite(lonNum) &&
    latNum >= 48.8 &&
    latNum <= 55.0 &&
    lonNum >= 14.0 &&
    lonNum <= 24.3;

  return {
    targetCounties: Array.from(counties),
    targetCountiesByProvince: Object.fromEntries(Object.entries(countiesByProv).map(([k, v]) => [k, Array.from(v)])),
    targetMunicipalities: Array.from(munis),
    ...(validCoords ? { latitude: latNum, longitude: lonNum } : {}),
  };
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
    const { targetCounties, targetCountiesByProvince, targetMunicipalities, latitude, longitude } = extractRsoGeoTargets(item, rawProvs);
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
      ...(targetCounties.length > 0 ? { targetCounties, targetCountiesByProvince } : {}),
      ...(targetMunicipalities.length > 0 ? { targetMunicipalities } : {}),
      ...(latitude !== undefined && longitude !== undefined ? { latitude, longitude } : {}),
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
          const terytCodes = Array.from(
            new Set((item.teryt || []).map((t) => String(t).trim()).filter(Boolean))
          );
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
            ...(terytCodes.length > 0 ? { terytCodes } : {}),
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

function getAlertAreaSignature(alert: RegionalAlert, provinceId: VoivodeshipId): string {
  if (alert.terytCodes && alert.terytCodes.length > 0) {
    const provPrefix = VOIVODESHIP_BY_ID[provinceId]?.terytPrefix || '';
    const relevant = alert.terytCodes.filter((t) => !provPrefix || t.startsWith(provPrefix)).sort();
    if (relevant.length > 0) return `teryt:${relevant.join(',')}`;
  }
  if (alert.targetCounties && alert.targetCounties.length > 0) {
    return `cnt:${alert.targetCounties.map((c) => normalizePl(c)).sort().join(',')}`;
  }
  if (alert.targetMunicipalities && alert.targetMunicipalities.length > 0) {
    return `mun:${alert.targetMunicipalities.map((m) => normalizePl(m)).sort().join(',')}`;
  }
  return 'prov';
}

export function resolveRegionalAlerts(alerts: RegionalAlert[], nowMs = Date.now()): RegionalAlert[] {
  const activeOrUpcoming = alerts.filter((alert) => {
    if (!alert.validTo || String(alert.validTo).startsWith('9999-')) return true;
    const ts = parsePlDateTime(alert.validTo);
    return ts === null || ts >= nowMs;
  });

  // Deduplicate advance/overlapping alerts per (province, sub-area, phenomenon) so non-overlapping counties stay intact.
  const winnerByAreaAndPhenomenon = new Map<string, RegionalAlert>();

  const pickBetterForArea = (curr: RegionalAlert, cand: RegionalAlert): RegionalAlert => {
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
      const key = `${p}::${getAlertAreaSignature(alert, p)}::${phenom}`;
      const existing = winnerByAreaAndPhenomenon.get(key);
      if (!existing) {
        winnerByAreaAndPhenomenon.set(key, alert);
      } else {
        winnerByAreaAndPhenomenon.set(key, pickBetterForArea(existing, alert));
      }
    }
  }

  const deduped: RegionalAlert[] = [];
  for (const alert of activeOrUpcoming) {
    const phenom = normalizePhenomenonKey(alert.title);
    const winningProvinces = alert.provinces.filter(
      (p) => winnerByAreaAndPhenomenon.get(`${p}::${getAlertAreaSignature(alert, p)}::${phenom}`)?.id === alert.id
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

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function alertMatchesScope(
  alert: RegionalAlert,
  opts: {
    provinceId: VoivodeshipId | null;
    adminArea: PolishAdminArea | null;
    scope: WarningScopeLevel;
    userCoords?: { lat?: number; lon?: number };
    userCityName?: string;
  }
): boolean {
  const { provinceId, adminArea, scope, userCoords, userCityName } = opts;
  if (!provinceId || !alert.provinces.includes(provinceId)) return false;
  if (scope === 'voivodeship') return true;

  // Powiat names repeat across voivodeships, so use only the list attributed to the user's voivodeship (plus unattributed names).
  const byProv = alert.targetCountiesByProvince;
  const counties: string[] =
    byProv && Object.keys(byProv).length > 0
      ? [...(byProv[provinceId] || []), ...(byProv['*'] || [])]
      : alert.targetCounties || [];

  const cityName = (adminArea?.gminaName || userCityName || '').trim();
  const powiatName = (adminArea?.powiatName || '').trim();

  // 1. Exact TERYT matching (IMGW-Meteo)
  if (alert.terytCodes && alert.terytCodes.length > 0) {
    if (adminArea?.teryt4) {
      return alert.terytCodes.some((code) => {
        if (scope === 'gmina' && code.length >= 6 && adminArea.teryt6) {
          return code.slice(0, 6) === adminArea.teryt6;
        }
        return code.slice(0, 4) === adminArea.teryt4;
      });
    }
    if (counties.length > 0 && powiatName) {
      return counties.some(
        (c) => matchesPolishGeoName(c, powiatName) || (cityName ? matchesPolishGeoName(c, cityName) : false)
      );
    }
    return true;
  }

  const distKm =
    typeof alert.latitude === 'number' &&
    typeof alert.longitude === 'number' &&
    typeof userCoords?.lat === 'number' &&
    typeof userCoords?.lon === 'number'
      ? haversineKm(userCoords.lat, userCoords.lon, alert.latitude, alert.longitude)
      : null;

  const countyMatched = Boolean(
    counties.length > 0 &&
      (powiatName || cityName) &&
      counties.some(
        (c) =>
          (powiatName && matchesPolishGeoName(c, powiatName)) ||
          (cityName && matchesPolishGeoName(c, cityName))
      )
  );

  const muniMatched = Boolean(
    alert.targetMunicipalities &&
      alert.targetMunicipalities.length > 0 &&
      (cityName || powiatName) &&
      alert.targetMunicipalities.some(
        (m) =>
          (cityName && matchesPolishGeoName(m, cityName)) ||
          (scope === 'powiat' && powiatName && matchesPolishGeoName(m, powiatName))
      )
  );

  const hasCounties = counties.length > 0;
  const hasMunis = Boolean(alert.targetMunicipalities && alert.targetMunicipalities.length > 0);

  if (scope === 'gmina') {
    if (hasMunis) {
      if (muniMatched) return true;
      if (countyMatched && hasCounties) return true;
      if (distKm !== null && distKm <= 18) return true;
      return false;
    }
    if (hasCounties) {
      if (!powiatName) return true;
      return countyMatched;
    }
    if (distKm !== null) {
      return distKm <= 18;
    }
    return true;
  }

  // scope === 'powiat'
  if (hasCounties) {
    // Powiat unknown (ULDK unavailable): never hide a warning the user may be covered by.
    if (!powiatName) return true;
    // Powiat known: the listed powiats decide (no distance fallback, the scope is the powiat).
    return countyMatched || muniMatched;
  }
  if (hasMunis) {
    return muniMatched || (distKm !== null && distKm <= 35);
  }
  if (distKm !== null) {
    return distKm <= 35;
  }
  return true;
}

export function filterAlertsByScope(
  alerts: RegionalAlert[],
  opts: {
    provinceId: VoivodeshipId | null;
    adminArea: PolishAdminArea | null;
    scope: WarningScopeLevel;
    userCoords?: { lat?: number; lon?: number };
    userCityName?: string;
    dedupeByPhenomenon?: boolean;
  }
): RegionalAlert[] {
  const matched = alerts.filter((a) => alertMatchesScope(a, opts));
  if (!opts.dedupeByPhenomenon) return matched;

  // For the active single-location feed, collapse multiple waves of the same meteo phenomenon (keep ongoing or nearest upcoming).
  const byPhenom = new Map<string, RegionalAlert>();
  for (const a of matched) {
    const key = `${a.category}::${normalizePhenomenonKey(a.title)}`;
    if (!byPhenom.has(key)) {
      byPhenom.set(key, a);
    }
  }
  return Array.from(byPhenom.values());
}

export function formatAlertTargetSummary(
  alert: RegionalAlert,
  adminArea: PolishAdminArea | null
): string | null {
  if (alert.terytCodes && alert.terytCodes.length > 0) {
    const matchesMyCounty = Boolean(
      adminArea?.teryt4 && alert.terytCodes.some((t) => t.slice(0, 4) === adminArea.teryt4)
    );
    const total = alert.terytCodes.length;
    if (matchesMyCounty && adminArea?.powiatName) {
      return total > 1
        ? `${formatPowiatDisplay(adminArea.powiatName)} (+${total - 1} in.)`
        : formatPowiatDisplay(adminArea.powiatName);
    }
    return `${total} ${total === 1 ? 'powiat' : total < 5 ? 'powiaty' : 'powiatów'} (TERYT)`;
  }
  if (alert.targetMunicipalities && alert.targetMunicipalities.length > 0 && alert.targetCounties && alert.targetCounties.length > 0) {
    return `${alert.targetMunicipalities.slice(0, 2).join(', ')} · pow. ${alert.targetCounties.slice(0, 2).join(', ')}`;
  }
  if (alert.targetCounties && alert.targetCounties.length > 0) {
    const shown = alert.targetCounties.slice(0, 3).join(', ');
    const extra = alert.targetCounties.length > 3 ? ` +${alert.targetCounties.length - 3}` : '';
    return `pow. ${shown}${extra}`;
  }
  if (alert.targetMunicipalities && alert.targetMunicipalities.length > 0) {
    const shown = alert.targetMunicipalities.slice(0, 3).join(', ');
    const extra = alert.targetMunicipalities.length > 3 ? ` +${alert.targetMunicipalities.length - 3}` : '';
    return shown + extra;
  }
  return null;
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
