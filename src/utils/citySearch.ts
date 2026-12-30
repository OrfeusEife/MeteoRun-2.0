import type { WeatherApiResponse } from '../types/meteo';
import { fetchForecastViaProviders, getWeatherApiKey, searchWeatherApi } from './weatherProviders';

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
  // WeatherAPI search.json wywoływane wprost z przeglądarki kluczem użytkownika.
  // Bez klucza ten fallback po prostu odpada (geokodowanie Open-Meteo zostaje źródłem głównym).
  const key = getWeatherApiKey();
  if (!key) return [];
  const clean = query.trim();
  if (clean.length < 2) return [];
  try {
    const list = await searchWeatherApi(key, clean, signal);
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

/**
 * Resolves Polish city names (diacritics + exonyms) and coordinates, then fetches
 * the forecast through the user's provider chain (see weatherProviders.ts).
 * WeatherAPI is used only with the visitor's own key; the proxy no longer holds one.
 */
export async function fetchForecastSmart(
  rawQuery: string,
  options?: { preferredDisplayName?: string }
): Promise<WeatherApiResponse> {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    throw new Error('Wpisz nazwę miasta.');
  }

  // Fast-path: GPS coordinates or auto:ip (fetchForecastViaProviders resolves auto:ip
  // via the visitor's own IP when no WeatherAPI key is set).
  if (trimmed === 'auto:ip' || isLatLonQuery(trimmed)) {
    let lat: number | undefined;
    let lon: number | undefined;
    if (isLatLonQuery(trimmed)) {
      const [a, b] = trimmed.split(',');
      const parsedA = Number.parseFloat(a);
      const parsedB = Number.parseFloat(b);
      if (Number.isFinite(parsedA) && Number.isFinite(parsedB)) {
        lat = parsedA;
        lon = parsedB;
      }
    }
    return fetchForecastViaProviders({
      lat,
      lon,
      query: trimmed,
      displayName: options?.preferredDisplayName,
    });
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
    return fetchForecastViaProviders({
      lat: topMatch.lat,
      lon: topMatch.lon,
      displayName: options?.preferredDisplayName || topMatch.name,
      region: topMatch.admin1,
      country: topMatch.country,
    });
  }

  // Fallback: try exonym & ASCII-stripped queries directly on WeatherAPI —
  // only possible with the visitor's own key (the proxy no longer holds one).
  if (getWeatherApiKey()) {
    const fallbacks = buildWeatherApiFallbackQueries(trimmed);
    let lastError: Error | null = null;
    const cityOnly = trimmed.split(',')[0].trim();

    for (const candidate of fallbacks) {
      try {
        const data = await fetchForecastViaProviders({ query: candidate });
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

  throw new Error(
    `Nie znaleziono lokalizacji „${trimmed}”. Wpisz klucz WeatherAPI w Ustawienia → Pogoda, aby odblokować wyszukiwanie po nazwie.`
  );
}
