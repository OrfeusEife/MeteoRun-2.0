const CACHE_PREFIX = 'tr_pl_v2_';

function hashText(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function looksPolishText(text: string): boolean {
  const s = String(text || '').trim();
  if (!s) return true;
  if (/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(s)) return true;
  if (
    /\b(ostrzeżenie|ostrzezenie|stopnia|prawdopodobieństwo|prawdopodobienstwo|wiatr|mróz|mroz|opady|burze|oblodzenie|mgła|mgla|ważne|wazne|przebieg|zjawisko|zaleca się|instytut meteorologii)\b/i.test(
      s
    )
  ) {
    return true;
  }
  return false;
}

const LOCAL_PHRASE_REPLACEMENTS: [RegExp, string][] = [
  [/\bextreme\s+low\s+temperature\s+warning\b/gi, 'Alarm 3° (czerwony): ekstremalnie niska temperatura'],
  [/\borange\s+low\s+temperature\s+warning\b/gi, 'Ostrzeżenie 2° (pomarańczowe): niska temperatura'],
  [/\byellow\s+low\s+temperature\s+warning\b/gi, 'Ostrzeżenie 1° (żółte): niska temperatura'],
  [/\bred\s+low\s+temperature\s+warning\b/gi, 'Alarm 3° (czerwony): niska temperatura'],
  [/\byellow\s+high\s+temperature\s+warning\b/gi, 'Ostrzeżenie 1° (żółte): wysoka temperatura / upał'],
  [/\borange\s+high\s+temperature\s+warning\b/gi, 'Ostrzeżenie 2° (pomarańczowe): silny upał'],
  [/\bred\s+high\s+temperature\s+warning\b/gi, 'Alarm 3° (czerwony): ekstremalny upał'],
  [/\byellow\s+snow\s*\/?\s*ice\s+warning\b/gi, 'Ostrzeżenie 1° (żółte): śnieg i oblodzenie'],
  [/\borange\s+snow\s*\/?\s*ice\s+warning\b/gi, 'Ostrzeżenie 2° (pomarańczowe): śnieg i oblodzenie'],
  [/\bred\s+snow\s*\/?\s*ice\s+warning\b/gi, 'Alarm 3° (czerwony): śnieżyce i oblodzenie'],
  [/\byellow\s+ice\s+warning\b/gi, 'Ostrzeżenie 1° (żółte): oblodzenie / gołoledź'],
  [/\borange\s+ice\s+warning\b/gi, 'Ostrzeżenie 2° (pomarańczowe): silne oblodzenie'],
  [/\bred\s+ice\s+warning\b/gi, 'Alarm 3° (czerwony): niebezpieczne oblodzenie'],
  [/\byellow\s+fog\s+warning\b/gi, 'Ostrzeżenie 1° (żółte): gęsta mgła'],
  [/\borange\s+fog\s+warning\b/gi, 'Ostrzeżenie 2° (pomarańczowe): bardzo gęsta mgła'],
  [/\byellow\s+wind\s+warning\b/gi, 'Ostrzeżenie 1° (żółte): silny wiatr'],
  [/\borange\s+wind\s+warning\b/gi, 'Ostrzeżenie 2° (pomarańczowe): bardzo silny wiatr'],
  [/\bred\s+wind\s+warning\b/gi, 'Alarm 3° (czerwony): huraganowy wiatr'],
  [/\byellow\s+rain\s+warning\b/gi, 'Ostrzeżenie 1° (żółte): intensywne opady deszczu'],
  [/\borange\s+rain\s+warning\b/gi, 'Ostrzeżenie 2° (pomarańczowe): ulewne opady deszczu'],
  [/\bred\s+rain\s+warning\b/gi, 'Alarm 3° (czerwony): nawalne opady deszczu'],
  [/\byellow\s+thunderstorm\s+warning\b/gi, 'Ostrzeżenie 1° (żółte): burze'],
  [/\borange\s+thunderstorm\s+warning\b/gi, 'Ostrzeżenie 2° (pomarańczowe): silne burze'],
  [/\bred\s+thunderstorm\s+warning\b/gi, 'Alarm 3° (czerwony): gwałtowne burze'],
  [/\bsevere\s+thunderstorm\s+warning\b/gi, 'Ostrzeżenie przed silną burzą'],
  [/\bthunderstorm\s+warning\b/gi, 'Ostrzeżenie przed burzą'],
  [/\bthunderstorm\s+watch\b/gi, 'Możliwe burze'],
  [/\bhigh\s+wind\s+warning\b/gi, 'Ostrzeżenie przed silnym wiatrem'],
  [/\bwind\s+advisory\b/gi, 'Ostrzeżenie przed silnym wiatrem'],
  [/\bstrong\s+wind\b/gi, 'Silny wiatr'],
  [/\bwind\s+gusts?\b/gi, 'porywy wiatru'],
  [/\blow\s+temperature\b/gi, 'Niska temperatura'],
  [/\bhigh\s+temperature\b/gi, 'Wysoka temperatura'],
  [/\bblack\s+ice\b/gi, 'gołoledź (czarny lód)'],
  [/\bfreezing\s+rain\b/gi, 'marznący deszcz'],
  [/\bfreezing\s+drizzle\b/gi, 'marznąca mżawka'],
  [/\bglaze\b/gi, 'gołoledź'],
  [/\bicing\b/gi, 'oblodzenie'],
  [/\bslippery\s+roads?\b/gi, 'śliskie drogi i chodniki'],
  [/\bheavy\s+rain\b/gi, 'ulewny deszcz'],
  [/\bheavy\s+snow\b/gi, 'obfite opady śniegu'],
  [/\bsnowfall\b/gi, 'opady śniegu'],
  [/\bblizzard\b/gi, 'zamieć śnieżna'],
  [/\bsleet\b/gi, 'deszcz ze śniegiem'],
  [/\bflood\s+warning\b/gi, 'Ostrzeżenie powodziowe'],
  [/\bflash\s+flood\b/gi, 'gwałtowne podtopienia'],
  [/\bheat\s+advisory\b/gi, 'Upał'],
  [/\bexcessive\s+heat\b/gi, 'Silny upał'],
  [/\bextreme\s+cold\b/gi, 'Silny mróz'],
  [/\bfrost\s+advisory\b/gi, 'Przymrozki'],
  [/\bground\s+frost\b/gi, 'przymrozki przygruntowe'],
  [/\bdense\s+fog\b/gi, 'gęsta mgła'],
  [/\bvisibility\b/gi, 'widoczność'],
  [/\bwinter\s+storm\b/gi, 'Śnieżyca'],
  [/\bsnow\s+warning\b/gi, 'Ostrzeżenie przed śniegiem'],
  [/\byellow\s+warning\b/gi, 'Ostrzeżenie 1° (żółte)'],
  [/\borange\s+warning\b/gi, 'Ostrzeżenie 2° (pomarańczowe)'],
  [/\bred\s+warning\b/gi, 'Alarm 3° (czerwony)'],
  [/\btemperature\s+drops?\s+to\b/gi, 'temperatura spadnie do'],
  [/\bminimum\s+temperature\b/gi, 'temperatura minimalna'],
  [/\bmaximum\s+temperature\b/gi, 'temperatura maksymalna'],
  [/\bvalid\s+from\b/gi, 'Obowiązuje od'],
  [/\bvalid\s+until\b/gi, 'Obowiązuje do'],
  [/\bprobability\b/gi, 'Prawdopodobieństwo'],
  [/\bwarning\b/gi, 'Ostrzeżenie'],
];

export function translateAlertTextLocalPl(text: string): string {
  const raw = String(text || '').trim();
  if (!raw || looksPolishText(raw)) return raw;
  let out = raw;
  for (const [pattern, replacement] of LOCAL_PHRASE_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

const memoryCache = new Map<string, string>();
const pendingRequests = new Map<string, Promise<string>>();

function readCachedTranslation(key: string): string | null {
  const mem = memoryCache.get(key);
  if (mem) return mem;
  try {
    const val = localStorage.getItem(key);
    if (val) {
      memoryCache.set(key, val);
      return val;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedTranslation(key: string, value: string): void {
  memoryCache.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore quota errors
  }
}

async function fetchWithTimeout(url: string, ms = 4500): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function translateViaGoogleGtx(text: string): Promise<string | null> {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=pl&dt=t&q=${encodeURIComponent(
      text
    )}`;
    const res = await fetchWithTimeout(url, 4500);
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
    const translated = (data[0] as unknown[])
      .map((part) => (Array.isArray(part) && typeof part[0] === 'string' ? part[0] : ''))
      .join('')
      .trim();
    return translated || null;
  } catch {
    return null;
  }
}

async function translateViaMyMemory(text: string): Promise<string | null> {
  try {
    const trimmed = text.slice(0, 480);
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=en|pl`;
    const res = await fetchWithTimeout(url, 4500);
    if (!res.ok) return null;
    const data = (await res.json()) as { responseData?: { translatedText?: string } };
    const translated = data?.responseData?.translatedText?.trim();
    if (!translated || translated.toUpperCase().includes('MYMEMORY WARNING')) return null;
    return translated;
  } catch {
    return null;
  }
}

export async function translateAlertToPolish(text: string): Promise<string> {
  const clean = String(text || '').trim();
  if (!clean || looksPolishText(clean)) return clean;

  const cacheKey = `${CACHE_PREFIX}${hashText(clean)}`;
  const cached = readCachedTranslation(cacheKey);
  if (cached) return cached;

  const existing = pendingRequests.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    const gtx = await translateViaGoogleGtx(clean);
    if (gtx && gtx !== clean) {
      writeCachedTranslation(cacheKey, gtx);
      return gtx;
    }

    const mm = await translateViaMyMemory(clean);
    if (mm && mm !== clean) {
      writeCachedTranslation(cacheKey, mm);
      return mm;
    }

    return translateAlertTextLocalPl(clean);
  })().finally(() => {
    pendingRequests.delete(cacheKey);
  });

  pendingRequests.set(cacheKey, task);
  return task;
}

export function getCachedAlertTranslation(text: string): string | null {
  const clean = String(text || '').trim();
  if (!clean || looksPolishText(clean)) return clean;
  const cacheKey = `${CACHE_PREFIX}${hashText(clean)}`;
  return readCachedTranslation(cacheKey);
}
