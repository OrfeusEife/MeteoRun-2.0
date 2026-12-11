import { WEATHER_CODE_TRANSLATIONS, WEATHER_ICONS, WEATHER_PROXY_BASE } from '../constants/weather';
import type { WeatherApiResponse, WeatherForecastDay } from '../types/meteo';

export interface CitySuggestion {
  id: string;
  name: string;
  admin1?: string;
  country?: string;
  lat: number;
  lon: number;
  population?: number;
}

const POLISH_CHAR_MAP: Record<string, string> = {
  ą: 'a',
  ć: 'c',
  ę: 'e',
  ł: 'l',
  ń: 'n',
  ó: 'o',
  ś: 's',
  ź: 'z',
  ż: 'z',
  Ą: 'A',
  Ć: 'C',
  Ę: 'E',
  Ł: 'L',
  Ń: 'N',
  Ó: 'O',
  Ś: 'S',
  Ź: 'Z',
  Ż: 'Z',
};

export function stripPolishAndAccents(text: string): string {
  return text
    .replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, (ch) => POLISH_CHAR_MAP[ch] || ch)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function normalizeLookupKey(text: string): string {
  return stripPolishAndAccents(text)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const POLISH_CITY_EXONYMS: Record<string, string> = {
  // Włochy
  mediolan: 'Milan',
  rzym: 'Rome',
  wenecja: 'Venice',
  florencja: 'Florence',
  neapol: 'Naples',
  turyn: 'Turin',
  genua: 'Genoa',
  bolonia: 'Bologna',
  padwa: 'Padua',
  werona: 'Verona',
  piza: 'Pisa',
  syrakuzy: 'Syracuse',
  katania: 'Catania',
  // Wielka Brytania i Irlandia
  londyn: 'London',
  edynburg: 'Edinburgh',
  oksford: 'Oxford',
  // Francja i Beneluks
  paryz: 'Paris',
  marsylia: 'Marseille',
  nicea: 'Nice',
  tuluza: 'Toulouse',
  strasburg: 'Strasbourg',
  bruksela: 'Brussels',
  antwerpia: 'Antwerp',
  brugia: 'Bruges',
  gandawa: 'Ghent',
  haga: 'The Hague',
  luksemburg: 'Luxembourg',
  // Niemcy, Austria, Szwajcaria
  wieden: 'Vienna',
  monachium: 'Munich',
  kolonia: 'Cologne',
  drezno: 'Dresden',
  lipsk: 'Leipzig',
  norymberga: 'Nuremberg',
  moguncja: 'Mainz',
  akwizgran: 'Aachen',
  ratyzbona: 'Regensburg',
  trewir: 'Trier',
  brema: 'Bremen',
  hanower: 'Hanover',
  brunszwik: 'Braunschweig',
  kilonia: 'Kiel',
  lubeka: 'Lubeck',
  frankfurt: 'Frankfurt am Main',
  'frankfurt nad menem': 'Frankfurt am Main',
  zurych: 'Zurich',
  genewa: 'Geneva',
  bazylea: 'Basel',
  berno: 'Bern',
  lozanna: 'Lausanne',
  lucerna: 'Lucerne',
  // Hiszpania i Portugalia
  madryt: 'Madrid',
  sewilla: 'Seville',
  walencja: 'Valencia',
  kordoba: 'Cordoba',
  saragossa: 'Zaragoza',
  lizbona: 'Lisbon',
  // Europa Środkowa, Południowa i Wschodnia
  praga: 'Prague',
  ostrawa: 'Ostrava',
  bratyslawa: 'Bratislava',
  koszyce: 'Kosice',
  budapeszt: 'Budapest',
  bukareszt: 'Bucharest',
  'kluz-napoka': 'Cluj-Napoca',
  ateny: 'Athens',
  saloniki: 'Thessaloniki',
  belgrad: 'Belgrade',
  zagrzeb: 'Zagreb',
  lublana: 'Ljubljana',
  sarajewo: 'Sarajevo',
  kiszyniow: 'Chisinau',
  kijow: 'Kyiv',
  lwow: 'Lviv',
  odessa: 'Odesa',
  charkow: 'Kharkiv',
  dniepr: 'Dnipro',
  wilno: 'Vilnius',
  kowno: 'Kaunas',
  klajpeda: 'Klaipeda',
  ryga: 'Riga',
  tallin: 'Tallinn',
  minsk: 'Minsk',
  brzesc: 'Brest',
  moskwa: 'Moscow',
  petersburg: 'Saint Petersburg',
  'sankt petersburg': 'Saint Petersburg',
  // Skandynawia
  kopenhaga: 'Copenhagen',
  sztokholm: 'Stockholm',
  rejkiawik: 'Reykjavik',
  // Świat
  stambul: 'Istanbul',
  jerozolima: 'Jerusalem',
  'tel awiw': 'Tel Aviv',
  dubaj: 'Dubai',
  kair: 'Cairo',
  aleksandria: 'Alexandria',
  marakesz: 'Marrakesh',
  algier: 'Algiers',
  tokio: 'Tokyo',
  kioto: 'Kyoto',
  pekin: 'Beijing',
  szanghaj: 'Shanghai',
  seul: 'Seoul',
  singapur: 'Singapore',
  dzakarta: 'Jakarta',
  mumbaj: 'Mumbai',
  'nowe delhi': 'New Delhi',
  'nowy jork': 'New York',
  waszyngton: 'Washington',
  filadelfia: 'Philadelphia',
  meksyk: 'Mexico City',
  hawana: 'Havana',
};

const POLISH_COUNTRY_EXONYMS: Record<string, string> = {
  polska: 'Poland',
  wlochy: 'Italy',
  niemcy: 'Germany',
  francja: 'France',
  hiszpania: 'Spain',
  portugalia: 'Portugal',
  'wielka brytania': 'United Kingdom',
  anglia: 'United Kingdom',
  szkocja: 'United Kingdom',
  irlandia: 'Ireland',
  austria: 'Austria',
  szwajcaria: 'Switzerland',
  czechy: 'Czech Republic',
  slowacja: 'Slovakia',
  wegry: 'Hungary',
  grecja: 'Greece',
  holandia: 'Netherlands',
  niderlandy: 'Netherlands',
  belgia: 'Belgium',
  dania: 'Denmark',
  szwecja: 'Sweden',
  norwegia: 'Norway',
  finlandia: 'Finland',
  ukraina: 'Ukraine',
  litwa: 'Lithuania',
  lotwa: 'Latvia',
  estonia: 'Estonia',
  rumunia: 'Romania',
  bulgaria: 'Bulgaria',
  chorwacja: 'Croatia',
  serbia: 'Serbia',
  slowenia: 'Slovenia',
  turcja: 'Turkey',
  japonia: 'Japan',
  chiny: 'China',
  'stany zjednoczone': 'USA',
  usa: 'USA',
  kanada: 'Canada',
  egipt: 'Egypt',
  maroko: 'Morocco',
};

function toTitleCasePolish(text: string): string {
  return text
    .trim()
    .split(/\s+/)
    .map((word) => (word ? word.charAt(0).toUpperCase() + word.slice(1) : ''))
    .join(' ');
}

export function isLatLonQuery(query: string): boolean {
  return /^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(query.trim());
}

/**
 * Normalizes a user-entered city query (e.g. "Jasło", "Mediolan", "Mediolan, Włochy")
 * into international/ASCII forms suitable for WeatherAPI fallback.
 */
export function buildWeatherApiFallbackQueries(rawQuery: string): string[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];

  const parts = trimmed
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  const cityPart = parts[0] || trimmed;
  const countryPart = parts.slice(1).join(', ');

  const cityKey = normalizeLookupKey(cityPart);
  const exonymCity = POLISH_CITY_EXONYMS[cityKey];
  const asciiCity = stripPolishAndAccents(cityPart);

  const countryKey = normalizeLookupKey(countryPart);
  const mappedCountry = countryPart ? POLISH_COUNTRY_EXONYMS[countryKey] || stripPolishAndAccents(countryPart) : '';

  const candidates: string[] = [];
  const pushUnique = (q: string) => {
    const clean = q.trim();
    if (clean && !candidates.includes(clean)) candidates.push(clean);
  };

  if (exonymCity) {
    pushUnique(mappedCountry ? `${exonymCity}, ${mappedCountry}` : exonymCity);
  }
  pushUnique(mappedCountry ? `${asciiCity}, ${mappedCountry}` : asciiCity);
  pushUnique(trimmed);

  return candidates;
}

interface OpenMeteoGeoResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  country_code?: string;
  admin1?: string;
  population?: number;
}

interface WeatherApiSearchItem {
  id?: number;
  name: string;
  region?: string;
  country?: string;
  lat: number;
  lon: number;
}

async function queryOpenMeteoGeo(name: string, signal?: AbortSignal): Promise<CitySuggestion[]> {
  const clean = name.trim();
  if (clean.length < 2) return [];
  try {
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(clean)}&count=7&language=pl&format=json`,
      { signal }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: OpenMeteoGeoResult[] };
    if (!Array.isArray(data?.results)) return [];
    return data.results.map((item) => ({
      id: `om_${item.id}`,
      name: item.name,
      admin1: item.admin1,
      country: item.country,
      lat: item.latitude,
      lon: item.longitude,
      population: item.population,
    }));
  } catch {
    return [];
  }
}

async function queryWeatherApiSearch(query: string, signal?: AbortSignal): Promise<CitySuggestion[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  try {
    const res = await fetch(`${WEATHER_PROXY_BASE}/search?q=${encodeURIComponent(clean)}`, {
      signal,
    });
    if (!res.ok) return [];
    const list = (await res.json()) as WeatherApiSearchItem[];
    if (!Array.isArray(list)) return [];
    return list.map((item, idx) => ({
      id: `wa_${item.id ?? idx}_${item.lat}_${item.lon}`,
      name: item.name,
      admin1: item.region,
      country: item.country,
      lat: item.lat,
      lon: item.lon,
    }));
  } catch {
    return [];
  }
}

function deduplicateSuggestions(items: CitySuggestion[], countryHintNorm: string, cityQueryNorm: string): CitySuggestion[] {
  const unique: CitySuggestion[] = [];
  for (const item of items) {
    const duplicate = unique.some(
      (existing) =>
        Math.abs(existing.lat - item.lat) < 0.08 && Math.abs(existing.lon - item.lon) < 0.08
    );
    if (!duplicate) unique.push(item);
  }

  return unique.sort((a, b) => {
    const score = (s: CitySuggestion) => {
      let pts = 0;
      const sNameNorm = normalizeLookupKey(s.name);
      const sCountryNorm = normalizeLookupKey(s.country || '');
      if (sNameNorm === cityQueryNorm) pts += 500;
      else if (sNameNorm.startsWith(cityQueryNorm)) pts += 200;

      if (countryHintNorm && sCountryNorm.includes(countryHintNorm)) pts += 400;
      if (!countryHintNorm && (sCountryNorm === 'polska' || sCountryNorm === 'poland')) pts += 60;
      if (s.population) pts += Math.min(250, Math.log10(Math.max(10, s.population)) * 35);
      return pts;
    };
    return score(b) - score(a);
  });
}

/**
 * Searches cities supporting Polish diacritics (e.g. "Jasło") and Polish exonyms (e.g. "Mediolan").
 */
export async function searchCitySuggestions(rawQuery: string, signal?: AbortSignal): Promise<CitySuggestion[]> {
  const trimmed = rawQuery.trim();
  if (trimmed.length < 2 || isLatLonQuery(trimmed) || trimmed === 'auto:ip') return [];

  const parts = trimmed
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const cityPart = parts[0] || trimmed;
  const countryPart = parts.slice(1).join(', ');
  const cityNorm = normalizeLookupKey(cityPart);
  const countryHintNorm = countryPart
    ? normalizeLookupKey(POLISH_COUNTRY_EXONYMS[normalizeLookupKey(countryPart)] || countryPart)
    : '';

  const exonym = POLISH_CITY_EXONYMS[cityNorm];
  const asciiCity = stripPolishAndAccents(cityPart);

  // 1. Primary: Open-Meteo Geocoding with language=pl handles "Jasło" and "Mediolan" directly
  let results = await queryOpenMeteoGeo(cityPart, signal);

  // 2. If user typed partial/full exonym or Open-Meteo missed it, try exonym / ASCII
  if (results.length === 0 && exonym && exonym.toLowerCase() !== cityPart.toLowerCase()) {
    results = await queryOpenMeteoGeo(exonym, signal);
    // Keep Polish exonym as display label when matched
    if (results.length > 0) {
      results = results.map((r, i) => (i === 0 ? { ...r, name: toTitleCasePolish(cityPart) } : r));
    }
  }

  if (results.length === 0 && asciiCity !== cityPart) {
    results = await queryOpenMeteoGeo(asciiCity, signal);
  }

  // 3. Fallback to WeatherAPI search.json using exonym/ASCII query
  if (results.length === 0) {
    const waQuery = exonym || asciiCity;
    const waResults = await queryWeatherApiSearch(waQuery, signal);
    results = waResults.map((r) => {
      if (normalizeLookupKey(r.name) === cityNorm || (exonym && normalizeLookupKey(r.name) === normalizeLookupKey(exonym))) {
        return { ...r, name: toTitleCasePolish(cityPart) };
      }
      return r;
    });
  }

  return deduplicateSuggestions(results, countryHintNorm, cityNorm).slice(0, 6);
}

function mapWmoToWeatherApiCode(wmo: number): number {
  if (wmo === 0) return 1000;
  if (wmo === 1 || wmo === 2) return 1003;
  if (wmo === 3) return 1006;
  if (wmo === 45) return 1135;
  if (wmo === 48) return 1147;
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

async function extendForecastToTenUpcomingDays(data: WeatherApiResponse): Promise<WeatherApiResponse> {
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
        `&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,precipitation_sum,precipitation_probability_max` +
        `&forecast_days=12&timezone=auto`,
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
          condition: {
            code: waCode,
            text: textPl,
            icon: `//cdn.weatherapi.com/weather/64x64/day/${iconPng}`,
          },
        },
        astro: fallbackAstro,
        hour: [],
      });
    }

    if (extras.length === 0) return data;
    return {
      ...data,
      forecast: {
        ...data.forecast,
        forecastday: [...existingDays, ...extras],
      },
    };
  } catch {
    return data;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchWeatherApiForecastDirect(query: string): Promise<WeatherApiResponse> {
  const res = await fetch(`${WEATHER_PROXY_BASE}/forecast?q=${encodeURIComponent(query)}`);
  const data = (await res.json()) as WeatherApiResponse & { error?: { message?: string } };
  if (!res.ok || !data || data.error) {
    const rawMsg = data?.error?.message || '';
    if (/no matching location/i.test(rawMsg)) {
      throw new Error('Nie znaleziono takiego miasta. Sprawdź pisownię lub wybierz podpowiedź z listy.');
    }
    throw new Error(rawMsg || 'Nie udało się pobrać prognozy');
  }
  return extendForecastToTenUpcomingDays(data);
}

/**
 * Resolves Polish city names (diacritics + exonyms) and coordinates, then fetches WeatherAPI forecast.
 */
export async function fetchForecastSmart(
  rawQuery: string,
  options?: { preferredDisplayName?: string }
): Promise<WeatherApiResponse> {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    throw new Error('Wpisz nazwę miasta.');
  }

  // Fast-path: GPS coordinates or auto:ip
  if (trimmed === 'auto:ip' || isLatLonQuery(trimmed)) {
    const data = await fetchWeatherApiForecastDirect(trimmed);
    if (options?.preferredDisplayName) {
      return {
        ...data,
        location: {
          ...data.location,
          name: options.preferredDisplayName,
        },
      };
    }
    return data;
  }

  // Try resolving coordinates via Open-Meteo (with short timeout so it stays responsive)
  let topMatch: CitySuggestion | null = null;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const suggestions = await searchCitySuggestions(trimmed, controller.signal);
      if (suggestions.length > 0) {
        topMatch = suggestions[0];
      }
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    topMatch = null;
  }

  if (topMatch) {
    const data = await fetchWeatherApiForecastDirect(`${topMatch.lat},${topMatch.lon}`);
    const displayName = options?.preferredDisplayName || topMatch.name;
    return {
      ...data,
      location: {
        ...data.location,
        name: displayName || data.location.name,
      },
    };
  }

  // Fallback: try exonym & ASCII-stripped queries directly on WeatherAPI
  const fallbacks = buildWeatherApiFallbackQueries(trimmed);
  let lastError: Error | null = null;
  const cityOnly = trimmed.split(',')[0].trim();

  for (const candidate of fallbacks) {
    try {
      const data = await fetchWeatherApiForecastDirect(candidate);
      const userCityNorm = normalizeLookupKey(cityOnly);
      const exonym = POLISH_CITY_EXONYMS[userCityNorm];
      const keepPolishLabel =
        options?.preferredDisplayName ||
        (exonym || stripPolishAndAccents(cityOnly) !== cityOnly ? toTitleCasePolish(cityOnly) : undefined);

      return {
        ...data,
        location: {
          ...data.location,
          name: keepPolishLabel || data.location.name,
        },
      };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Nie udało się znaleźć miasta');
    }
  }

  throw lastError || new Error(`Nie znaleziono lokalizacji „${trimmed}”.`);
}
