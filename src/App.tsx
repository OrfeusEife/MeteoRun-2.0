import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Search, Settings } from 'lucide-react';
import { BaseKmModal, ConfirmModal, HistoryModal, RaceModal, RunModal, ShoeModal } from './components/Modals';
import { RunnerHub } from './components/RunnerHub';
import { SettingsDrawer, type SettingsTab } from './components/SettingsDrawer';
import { SidebarWidgets } from './components/SidebarWidgets';
import { WeatherBackground } from './components/WeatherBackground';
import { WeatherMain } from './components/WeatherMain';
import { THEMES, WEATHER_API_KEY } from './constants/weather';
import type {
  BackupPayload,
  BaseYearlyKm,
  IconSetMode,
  RunnerProfile,
  RunnerRace,
  RunnerRecords,
  RunnerRun,
  RunnerShoe,
  StickyColor,
  ThemeId,
  WeatherApiResponse,
} from './types/meteo';
import { parseSunTime } from './utils/runnerMath';

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const DEFAULT_PROFILE: RunnerProfile = {
  name: '',
  gender: 'M',
  weight: 75,
  height: 180,
  hrRest: 55,
  hrMax: 185,
  easyPace: '05:30',
};

const DEFAULT_RECORDS: RunnerRecords = {
  d1k: '',
  d3k: '',
  d5k: '',
  d10k: '',
  d21k: '',
  d42k: '',
};

const DEFAULT_SHOES: RunnerShoe[] = [
  { id: 'shoe_1', name: 'Nike Pegasus 40', surface: 'Asfalt', initialKm: 120, maxKm: 800, retired: false },
  { id: 'shoe_2', name: 'Hoka Speedgoat 5', surface: 'Trail', initialKm: 45, maxKm: 700, retired: false },
];

const DEFAULT_RACES: RunnerRace[] = [
  {
    id: 'race_1',
    name: 'Półmaraton Warszawski',
    date: '2026-11-22',
    distKm: 21.1,
    type: 'asfalt',
    paid: true,
    target: '1:45:00',
  },
];

export default function App() {
  // Persisted runner state
  const [profile, setProfile] = useState<RunnerProfile>(() => ({
    ...DEFAULT_PROFILE,
    ...readJsonStorage<Partial<RunnerProfile>>('meteoProfile', {}),
  }));
  const [records, setRecords] = useState<RunnerRecords>(() => ({
    ...DEFAULT_RECORDS,
    ...readJsonStorage<Partial<RunnerRecords>>('meteoRecords', {}),
  }));
  const [shoes, setShoes] = useState<RunnerShoe[]>(() =>
    readJsonStorage<RunnerShoe[]>('meteoShoes', DEFAULT_SHOES).map((s) => ({ ...s, retired: !!s.retired }))
  );
  const [races, setRaces] = useState<RunnerRace[]>(() =>
    readJsonStorage<RunnerRace[]>('meteoRaces', DEFAULT_RACES)
  );
  const [runs, setRuns] = useState<RunnerRun[]>(() => {
    const parsed = readJsonStorage<RunnerRun[]>('meteoRuns', []);
    return Array.isArray(parsed) ? parsed : [];
  });
  const [baseYearlyKm, setBaseYearlyKm] = useState<BaseYearlyKm>(() =>
    readJsonStorage<BaseYearlyKm>('meteoBaseKm', {})
  );

  // Sticky note
  const [stickyText, setStickyText] = useState<string>(() => localStorage.getItem('meteoStickyNote') || '');
  const [stickyColor, setStickyColor] = useState<StickyColor>(
    () => (localStorage.getItem('meteoStickyColor') as StickyColor) || 'yellow'
  );
  const [stickyStatus, setStickyStatus] = useState<'saved' | 'saving'>('saved');
  const stickyTimerRef = useRef<number | null>(null);

  // Appearance
  const [theme, setTheme] = useState<ThemeId>(() => (localStorage.getItem('meteoTheme') as ThemeId) || 'auto');
  const [iconMode, setIconMode] = useState<IconSetMode>(
    () => (localStorage.getItem('meteoIconSet') as IconSetMode) || 'local'
  );
  const [bgAnim, setBgAnim] = useState<boolean>(() => localStorage.getItem('meteoBgAnim') !== '0');

  // Weather & search
  const [cityQuery, setCityQuery] = useState('');
  const [weather, setWeather] = useState<WeatherApiResponse | null>(null);
  const [loadingWeather, setLoadingWeather] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  // UI overlays
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('appearance');
  const [runModalOpen, setRunModalOpen] = useState(false);
  const [editingRun, setEditingRun] = useState<RunnerRun | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [baseKmOpen, setBaseKmOpen] = useState(false);
  const [shoeModalOpen, setShoeModalOpen] = useState(false);
  const [editingShoe, setEditingShoe] = useState<RunnerShoe | null>(null);
  const [raceModalOpen, setRaceModalOpen] = useState(false);
  const [editingRace, setEditingRace] = useState<RunnerRace | null>(null);

  // Confirm & Toast
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    destructive?: boolean;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  // Weather fetching
  const fetchWeather = useCallback(
    async (query: string) => {
      try {
        setLoadingWeather(true);
        setWeatherError(null);
        const res = await fetch(
          `https://api.weatherapi.com/v1/forecast.json?key=${WEATHER_API_KEY}&q=${encodeURIComponent(
            query
          )}&days=4&aqi=yes&alerts=yes&lang=pl`
        );
        const data = (await res.json()) as WeatherApiResponse & { error?: { message?: string } };
        if (!res.ok || !data || data.error) {
          throw new Error(data?.error?.message || 'Nie udało się pobrać prognozy');
        }
        try {
          localStorage.setItem('meteoLastCity', data.location.name);
        } catch {
          // ignore
        }
        setWeather(data);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Nieznany błąd API';
        setWeatherError(message);
        notify(`Błąd pobierania pogody: ${message}`);
      } finally {
        setLoadingWeather(false);
      }
    },
    [notify]
  );

  const handleGetLocation = useCallback(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => fetchWeather(`${pos.coords.latitude},${pos.coords.longitude}`),
        () => fetchWeather(localStorage.getItem('meteoLastCity') || 'Warszawa')
      );
    } else {
      fetchWeather(localStorage.getItem('meteoLastCity') || 'Warszawa');
    }
  }, [fetchWeather]);

  useEffect(() => {
    const lastCity = localStorage.getItem('meteoLastCity');
    if (lastCity) fetchWeather(lastCity);
    else handleGetLocation();
  }, [fetchWeather, handleGetLocation]);

  // Compute weather sky state + background particle preset
  const code = weather?.current?.condition?.code ?? 1000;
  const condLower = (weather?.current?.condition?.text || '').toLowerCase();
  const isDayApi = weather ? weather.current.is_day !== 0 : true;

  const isNightByAstro = (() => {
    const astro = weather?.forecast?.forecastday?.[0]?.astro;
    if (!astro) return !isDayApi;
    const sr = parseSunTime(astro.sunrise);
    const ss = parseSunTime(astro.sunset);
    if (!sr.includes(':') || !ss.includes(':')) return !isDayApi;
    const [sH, sM] = sr.split(':').map(Number);
    const [eH, eM] = ss.split(':').map(Number);
    const n = new Date();
    const nm = n.getHours() * 60 + n.getMinutes();
    return nm < sH * 60 + sM || nm >= eH * 60 + eM;
  })();

  const rainCodes = [1063, 1072, 1150, 1153, 1168, 1171, 1180, 1183, 1186, 1189, 1192, 1195, 1240, 1243, 1246, 1273, 1276];
  const snowCodes = [1066, 1069, 1114, 1117, 1204, 1210, 1213, 1216, 1219, 1222, 1225, 1237, 1255, 1258, 1279, 1282];

  let weatherKind: 'clear' | 'clear-night' | 'partly' | 'cloudy' | 'overcast' | 'rain' | 'snow' | 'fog' = isDayApi
    ? 'clear'
    : 'clear-night';
  let particlePreset: 'none' | 'drizzle' | 'rain-light' | 'rain-mod' | 'rain-heavy' | 'snow-light' | 'snow-heavy' =
    'none';

  if (rainCodes.includes(code) || condLower.includes('deszcz') || condLower.includes('rain') || condLower.includes('mżawk')) {
    weatherKind = 'rain';
    particlePreset = (weather?.current?.precip_mm || 0) >= 2.5 ? 'rain-heavy' : 'rain-light';
  } else if (snowCodes.includes(code) || condLower.includes('śnieg') || condLower.includes('snow')) {
    weatherKind = 'snow';
    particlePreset = 'snow-light';
  } else if ([1030, 1135, 1147].includes(code) || condLower.includes('mgł')) {
    weatherKind = 'fog';
  } else if (code === 1009 || condLower.includes('całkowite')) {
    weatherKind = 'overcast';
  } else if (code === 1006 || condLower.includes('pochmurno')) {
    weatherKind = 'cloudy';
  } else if (code === 1003) {
    weatherKind = 'partly';
  }

  const windAngleOffset = weather
    ? Math.sin(((weather.current.wind_degree || 0) * Math.PI) / 180) * (weather.current.wind_kph / 25)
    : 0;

  // Apply theme + dark class to document
  useEffect(() => {
    const themeMeta = THEMES.find((t) => t.value === theme);
    const shouldBeDark = theme === 'auto' ? isNightByAstro : !!themeMeta?.isDark;

    document.documentElement.classList.toggle('dark', shouldBeDark);
    document.body.className = `theme-${theme} weather-${weatherKind}${isNightByAstro ? ' is-night' : ''}`;
  }, [theme, weatherKind, isNightByAstro]);

  // Persistence handlers
  const handleSaveProfile = (p: RunnerProfile) => {
    setProfile(p);
    localStorage.setItem('meteoProfile', JSON.stringify(p));
    notify('Profil biegacza zapisany.');
  };

  const handleSaveRecords = (r: RunnerRecords) => {
    setRecords(r);
    localStorage.setItem('meteoRecords', JSON.stringify(r));
    notify('Rekordy życiowe zapisane.');
  };

  const handleSaveRun = (data: Omit<RunnerRun, 'id'>, editId?: string) => {
    setRuns((prev) => {
      const next = editId
        ? prev.map((r) => (r.id === editId ? { ...r, ...data } : r))
        : [{ id: String(Date.now()), ...data }, ...prev];
      localStorage.setItem('meteoRuns', JSON.stringify(next));
      return next;
    });
    notify(editId ? 'Zaktualizowano bieg.' : 'Dodano bieg do dziennika.');
  };

  const handleDeleteRun = (id: string) => {
    setConfirmState({
      open: true,
      title: 'Usuń trening',
      message: 'Czy na pewno chcesz usunąć ten trening z dziennika?',
      confirmLabel: 'Usuń',
      destructive: true,
      onConfirm: () => {
        setRuns((prev) => {
          const next = prev.filter((r) => r.id !== id);
          localStorage.setItem('meteoRuns', JSON.stringify(next));
          return next;
        });
        setConfirmState((s) => ({ ...s, open: false }));
        notify('Trening usunięty.');
      },
    });
  };

  const handleSaveShoe = (data: Omit<RunnerShoe, 'id'>, editId?: string) => {
    setShoes((prev) => {
      const next = editId
        ? prev.map((s) => (s.id === editId ? { ...s, ...data } : s))
        : [...prev, { id: `shoe_${Date.now()}`, ...data }];
      localStorage.setItem('meteoShoes', JSON.stringify(next));
      return next;
    });
    notify(editId ? 'Zaktualizowano obuwie.' : 'Dodano nową parę butów.');
  };

  const handleToggleShoeRetire = (id: string) => {
    setShoes((prev) => {
      const next = prev.map((s) => (s.id === id ? { ...s, retired: !s.retired } : s));
      localStorage.setItem('meteoShoes', JSON.stringify(next));
      return next;
    });
  };

  const handleDeleteShoe = (id: string) => {
    setConfirmState({
      open: true,
      title: 'Usuń parę butów',
      message: 'Czy na pewno chcesz bezpowrotnie usunąć te buty z bazy?',
      confirmLabel: 'Usuń',
      destructive: true,
      onConfirm: () => {
        setShoes((prev) => {
          const next = prev.filter((s) => s.id !== id);
          localStorage.setItem('meteoShoes', JSON.stringify(next));
          return next;
        });
        setConfirmState((s) => ({ ...s, open: false }));
        notify('Buty usunięte.');
      },
    });
  };

  const handleSaveRace = (data: Omit<RunnerRace, 'id'>, editId?: string) => {
    setRaces((prev) => {
      const next = editId
        ? prev.map((r) => (r.id === editId ? { id: editId, ...data } : r))
        : [...prev, { id: `race_${Date.now()}`, ...data }];
      next.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      localStorage.setItem('meteoRaces', JSON.stringify(next));
      return next;
    });
    notify(editId ? 'Zaktualizowano start.' : 'Dodano zawody do kalendarza.');
  };

  const handleToggleRacePaid = (id: string) => {
    setRaces((prev) => {
      const next = prev.map((r) => (r.id === id ? { ...r, paid: !r.paid } : r));
      localStorage.setItem('meteoRaces', JSON.stringify(next));
      return next;
    });
  };

  const handleDeleteRace = (id: string) => {
    setConfirmState({
      open: true,
      title: 'Usuń start',
      message: 'Czy na pewno chcesz usunąć ten start z kalendarza?',
      confirmLabel: 'Usuń',
      destructive: true,
      onConfirm: () => {
        setRaces((prev) => {
          const next = prev.filter((r) => r.id !== id);
          localStorage.setItem('meteoRaces', JSON.stringify(next));
          return next;
        });
        setConfirmState((s) => ({ ...s, open: false }));
        notify('Start usunięty.');
      },
    });
  };

  const handleSaveBaseKm = (year: number, value: number) => {
    setBaseYearlyKm((prev) => {
      const next = { ...prev };
      if (value === 0) delete next[year];
      else next[year] = Math.round(value * 10) / 10;
      localStorage.setItem('meteoBaseKm', JSON.stringify(next));
      return next;
    });
    notify(`Zapisano bazowy kilometraż dla roku ${year}.`);
  };

  const handleStickyTextChange = (text: string) => {
    setStickyText(text);
    setStickyStatus('saving');
    if (stickyTimerRef.current) window.clearTimeout(stickyTimerRef.current);
    stickyTimerRef.current = window.setTimeout(() => {
      localStorage.setItem('meteoStickyNote', text);
      setStickyStatus('saved');
    }, 450);
  };

  const handleStickyColorChange = (c: StickyColor) => {
    setStickyColor(c);
    localStorage.setItem('meteoStickyColor', c);
  };

  const handleAppendStickyTag = (tag: string) => {
    const cur = stickyText.trim();
    const next = cur ? `${cur}\n• ${tag}` : `• ${tag}`;
    handleStickyTextChange(next);
  };

  const handleClearSticky = () => {
    setConfirmState({
      open: true,
      title: 'Wyczyść notatkę',
      message: 'Czy na pewno chcesz wyczyścić treść notatnika biegacza?',
      confirmLabel: 'Wyczyść',
      destructive: true,
      onConfirm: () => {
        handleStickyTextChange('');
        setConfirmState((s) => ({ ...s, open: false }));
      },
    });
  };

  const handleChangeTheme = (t: ThemeId) => {
    setTheme(t);
    localStorage.setItem('meteoTheme', t);
  };

  const handleToggleIconMode = () => {
    const next: IconSetMode = iconMode === 'local' ? 'api' : 'local';
    setIconMode(next);
    localStorage.setItem('meteoIconSet', next);
  };

  const handleToggleBgAnim = () => {
    const next = !bgAnim;
    setBgAnim(next);
    localStorage.setItem('meteoBgAnim', next ? '1' : '0');
  };

  const handleExportData = () => {
    const payload: BackupPayload = {
      app: 'MeteoRun',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {
        profile,
        records,
        shoes,
        races,
        runs,
        baseKm: baseYearlyKm,
        sticky: { text: stickyText, color: stickyColor },
        preferences: {
          theme,
          iconSet: iconMode,
          bgAnim: bgAnim ? '1' : '0',
          lastCity: localStorage.getItem('meteoLastCity') || '',
        },
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meteorun-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Kopia zapasowa wyeksportowana.');
  };

  const handleRequestImportData = (parsed: BackupPayload) => {
    const d = parsed.data;
    const pbCount = (['d1k', 'd3k', 'd5k', 'd10k', 'd21k', 'd42k'] as const).filter(
      (k) => d.records?.[k]?.trim()
    ).length;

    const summary = [
      `Data eksportu: ${parsed.exportedAt ? new Date(parsed.exportedAt).toLocaleString('pl-PL') : 'brak'}`,
      `Profil: ${d.profile?.name || 'brak imienia'}`,
      `Rekordy PB: ${pbCount} / 6`,
      `Buty: ${(d.shoes || []).length}`,
      `Zawody: ${(d.races || []).length}`,
      `Biegi: ${(d.runs || []).length}`,
      `Bazowe km: ${Object.keys(d.baseKm || {}).length} rok/lata`,
      `Motyw: ${d.preferences?.theme || 'auto'}`,
    ].join('\n');

    setConfirmState({
      open: true,
      title: 'Importuj kopię zapasową',
      message: `Import zastąpi wszystkie obecne dane!\n\nZawartość pliku:\n${summary}\n\nKontynuować?`,
      confirmLabel: 'Importuj dane',
      onConfirm: () => {
        if (d.profile) {
          const merged = { ...DEFAULT_PROFILE, ...d.profile };
          setProfile(merged);
          localStorage.setItem('meteoProfile', JSON.stringify(merged));
        }
        if (d.records) {
          const mergedRec = { ...DEFAULT_RECORDS, ...d.records };
          setRecords(mergedRec);
          localStorage.setItem('meteoRecords', JSON.stringify(mergedRec));
        }
        if (Array.isArray(d.shoes)) {
          const normalizedShoes: RunnerShoe[] = d.shoes.map((s, idx) => ({
            id: String(s.id || `shoe_${Date.now()}_${idx}`),
            name: String(s.name || 'Buty'),
            surface: s.surface || 'Asfalt',
            initialKm: Number(s.initialKm) || 0,
            maxKm: Number(s.maxKm) || 800,
            retired: !!s.retired,
          }));
          setShoes(normalizedShoes);
          localStorage.setItem('meteoShoes', JSON.stringify(normalizedShoes));
        }
        if (Array.isArray(d.races)) {
          const normalizedRaces: RunnerRace[] = d.races
            .map((r, idx) => ({
              id: String(r.id || `race_${Date.now()}_${idx}`),
              name: String(r.name || 'Zawody'),
              date: String(r.date || ''),
              distKm: Number(r.distKm) || 5,
              type: r.type || 'asfalt',
              paid: !!r.paid,
              target: String(r.target || ''),
            }))
            .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
          setRaces(normalizedRaces);
          localStorage.setItem('meteoRaces', JSON.stringify(normalizedRaces));
        }
        if (Array.isArray(d.runs)) {
          const normalizedRuns: RunnerRun[] = d.runs.map((r, idx) => ({
            id: String(r.id || `${Date.now()}_${idx}`),
            km: Number(r.km) || 0,
            timeStr: String(r.timeStr || '--:--'),
            sec: Number(r.sec) || 0,
            paceSec: Number(r.paceSec) || 0,
            date: String(r.date || ''),
            type: r.type === 'tempo' || r.type === 'race' ? r.type : 'easy',
            shoeId: r.shoeId ? String(r.shoeId) : '',
          }));
          setRuns(normalizedRuns);
          localStorage.setItem('meteoRuns', JSON.stringify(normalizedRuns));
        }
        if (d.baseKm && typeof d.baseKm === 'object') {
          setBaseYearlyKm(d.baseKm);
          localStorage.setItem('meteoBaseKm', JSON.stringify(d.baseKm));
        }
        if (d.sticky) {
          setStickyText(d.sticky.text || '');
          setStickyColor((d.sticky.color as StickyColor) || 'yellow');
          localStorage.setItem('meteoStickyNote', d.sticky.text || '');
          localStorage.setItem('meteoStickyColor', d.sticky.color || 'yellow');
        }
        if (d.preferences) {
          if (d.preferences.theme) handleChangeTheme(d.preferences.theme);
          if (d.preferences.iconSet) {
            setIconMode(d.preferences.iconSet);
            localStorage.setItem('meteoIconSet', d.preferences.iconSet);
          }
          if (d.preferences.bgAnim !== undefined) {
            const rawAnim = d.preferences.bgAnim as unknown;
            const enabled = rawAnim !== '0' && rawAnim !== 0 && rawAnim !== false;
            setBgAnim(enabled);
            localStorage.setItem('meteoBgAnim', enabled ? '1' : '0');
          }
          if (d.preferences.lastCity) {
            localStorage.setItem('meteoLastCity', d.preferences.lastCity);
            fetchWeather(d.preferences.lastCity);
          }
        }
        setConfirmState((s) => ({ ...s, open: false }));
        notify('Import zakończony pomyślnie!');
      },
    });
  };

  const handleRequestResetData = () => {
    setConfirmState({
      open: true,
      title: 'Resetuj wszystkie dane',
      message:
        'Usunie to trwale: profil, biegi, buty, zawody, rekordy PB, notatkę, ustawienia motywu oraz cache tłumaczeń. Czy kontynuować?',
      confirmLabel: 'Dalej',
      destructive: true,
      onConfirm: () => {
        setConfirmState({
          open: true,
          title: 'Potwierdź ostatecznie',
          message: 'Tej operacji nie można cofnąć. Czy na pewno wyczyścić całą bazę w tej przeglądarce?',
          confirmLabel: 'Usuń wszystko',
          destructive: true,
          onConfirm: () => {
            const keys = [
              'meteoProfile',
              'meteoRecords',
              'meteoShoes',
              'meteoRaces',
              'meteoRuns',
              'meteoBaseKm',
              'meteoStickyNote',
              'meteoStickyColor',
              'meteoTheme',
              'meteoIconSet',
              'meteoBgAnim',
              'meteoLastCity',
            ];
            Object.keys(localStorage).forEach((k) => {
              if (keys.includes(k) || k.startsWith('tr_pl_') || k.startsWith('tr_en_')) {
                localStorage.removeItem(k);
              }
            });
            setProfile(DEFAULT_PROFILE);
            setRecords(DEFAULT_RECORDS);
            setShoes(DEFAULT_SHOES);
            setRaces(DEFAULT_RACES);
            setRuns([]);
            setBaseYearlyKm({});
            setStickyText('');
            setStickyColor('yellow');
            setTheme('auto');
            setIconMode('local');
            setBgAnim(true);
            setConfirmState((s) => ({ ...s, open: false }));
            notify('Wszystkie dane zostały zresetowane.');
          },
        });
      },
    });
  };

  return (
    <div className="relative min-h-screen">
      <WeatherBackground
        weatherKind={weatherKind}
        particlePreset={particlePreset}
        windAngleOffset={windAngleOffset}
        enabled={bgAnim}
      />

      {/* Top Navigation Bar (Strict 3-zone contract) */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-4 py-3 sm:px-6">
          <a
            href="#centrum"
            className="font-display text-lg font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            MeteoRun
          </a>

          <nav className="hidden items-center gap-6 text-sm font-medium text-[var(--text-secondary)] md:flex">
            <a href="#centrum" className="transition-colors hover:text-[var(--text-primary)] whitespace-nowrap shrink-0">
              Centrum
            </a>
            <a href="#pogoda" className="transition-colors hover:text-[var(--text-primary)] whitespace-nowrap shrink-0">
              Pogoda
            </a>
            <a
              href="#prognoza"
              className="transition-colors hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              Prognoza
            </a>
            <a
              href="#ostrzezenia"
              className="transition-colors hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              Ostrzeżenia
            </a>
          </nav>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
          >
            <Settings className="h-3.5 w-3.5" />
            Ustawienia
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="relative z-10 mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
        {/* Location Search Toolbar */}
        <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
              Inteligentna prognoza dla biegaczy
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              MeteoRun by OrFeUsEiFe · Analiza warunków, tempa Easy, kilometrażu i obuwia
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (cityQuery.trim()) fetchWeather(cityQuery.trim());
            }}
            className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:max-w-lg"
          >
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                placeholder="Wpisz miasto (np. Warszawa, Kraków)..."
                aria-label="Wpisz miasto"
                className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] py-2 pr-3 pl-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loadingWeather}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {loadingWeather ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              Szukaj
            </button>

            <button
              type="button"
              onClick={handleGetLocation}
              disabled={loadingWeather}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <MapPin className="h-3.5 w-3.5 text-[var(--accent)]" />
              Moja lokalizacja
            </button>
          </form>
        </div>

        {/* Workspace 2-column grid */}
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <main className="flex min-w-0 flex-col gap-6">
            <RunnerHub
              weather={weather}
              profile={profile}
              records={records}
              runs={runs}
              shoes={shoes}
              races={races}
              baseYearlyKm={baseYearlyKm}
              stickyText={stickyText}
              stickyColor={stickyColor}
              stickyStatus={stickyStatus}
              onStickyTextChange={handleStickyTextChange}
              onStickyColorChange={handleStickyColorChange}
              onAppendStickyTag={handleAppendStickyTag}
              onRequestClearSticky={handleClearSticky}
              onOpenAddRun={() => {
                setEditingRun(null);
                setRunModalOpen(true);
              }}
              onOpenHistory={() => setHistoryOpen(true)}
              onOpenBaseKm={() => setBaseKmOpen(true)}
              onOpenAddRace={() => {
                setEditingRace(null);
                setRaceModalOpen(true);
              }}
              onOpenEditRace={(race) => {
                setEditingRace(race);
                setRaceModalOpen(true);
              }}
              onToggleRacePaid={handleToggleRacePaid}
              onRequestDeleteRace={handleDeleteRace}
              onOpenAddShoe={() => {
                setEditingShoe(null);
                setShoeModalOpen(true);
              }}
              onOpenEditShoe={(shoe) => {
                setEditingShoe(shoe);
                setShoeModalOpen(true);
              }}
              onToggleShoeRetire={handleToggleShoeRetire}
              onOpenSettingsTab={(tab) => {
                setSettingsTab(tab);
                setSettingsOpen(true);
              }}
            />

            {weather ? (
              <WeatherMain weather={weather} profile={profile} iconMode={iconMode} />
            ) : (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--text-secondary)]">
                {loadingWeather
                  ? 'Pobieranie aktualnej prognozy pogody...'
                  : weatherError
                  ? `Nie udało się pobrać pogody (${weatherError}). Spróbuj wyszukać miasto powyżej.`
                  : 'Wpisz miasto lub użyj lokalizacji, aby załadować prognozę.'}
              </div>
            )}
          </main>

          {weather ? (
            <SidebarWidgets weather={weather} iconMode={iconMode} />
          ) : (
            <aside className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 text-center text-xs text-[var(--text-muted)]">
              Panel telemetryczny pojawi się po załadowaniu prognozy.
            </aside>
          )}
        </div>

        <footer className="mt-10 border-t border-[var(--border-subtle)] pt-5 text-center text-xs text-[var(--text-muted)]">
          MeteoRun · Dane pogodowe: WeatherAPI · Wszystkie dane treningowe zapisywane są lokalnie w Twojej
          przeglądarce.
        </footer>
      </div>

      {/* Modals & Drawers */}
      <RunModal
        open={runModalOpen}
        editingRun={editingRun}
        shoes={shoes}
        runs={runs}
        onClose={() => setRunModalOpen(false)}
        onSave={handleSaveRun}
        onNotify={notify}
      />

      <ShoeModal
        open={shoeModalOpen}
        editingShoe={editingShoe}
        onClose={() => setShoeModalOpen(false)}
        onSave={handleSaveShoe}
        onNotify={notify}
      />

      <RaceModal
        open={raceModalOpen}
        editingRace={editingRace}
        onClose={() => setRaceModalOpen(false)}
        onSave={handleSaveRace}
        onNotify={notify}
      />

      <HistoryModal
        open={historyOpen}
        runs={runs}
        shoes={shoes}
        onClose={() => setHistoryOpen(false)}
        onEditRun={(run) => {
          setEditingRun(run);
          setRunModalOpen(true);
        }}
        onRequestDeleteRun={handleDeleteRun}
      />

      <BaseKmModal
        open={baseKmOpen}
        baseYearlyKm={baseYearlyKm}
        runs={runs}
        onClose={() => setBaseKmOpen(false)}
        onSave={handleSaveBaseKm}
        onNotify={notify}
      />

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        destructive={confirmState.destructive}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((s) => ({ ...s, open: false }))}
      />

      <SettingsDrawer
        open={settingsOpen}
        activeTab={settingsTab}
        onChangeTab={setSettingsTab}
        onClose={() => setSettingsOpen(false)}
        profile={profile}
        records={records}
        shoes={shoes}
        runs={runs}
        theme={theme}
        iconMode={iconMode}
        bgAnim={bgAnim}
        onSaveProfile={handleSaveProfile}
        onSaveRecords={handleSaveRecords}
        onOpenAddShoe={() => {
          setEditingShoe(null);
          setShoeModalOpen(true);
        }}
        onOpenEditShoe={(shoe) => {
          setEditingShoe(shoe);
          setShoeModalOpen(true);
        }}
        onToggleShoeRetire={handleToggleShoeRetire}
        onRequestDeleteShoe={handleDeleteShoe}
        onChangeTheme={handleChangeTheme}
        onToggleIconMode={handleToggleIconMode}
        onToggleBgAnim={handleToggleBgAnim}
        onExportData={handleExportData}
        onRequestImportData={handleRequestImportData}
        onRequestResetData={handleRequestResetData}
        onNotify={notify}
      />

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-solid)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] shadow-lg"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
