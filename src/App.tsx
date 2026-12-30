import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, CloudSun, LayoutGrid, Loader2, MapPin, RotateCcw, Search, Settings, X } from 'lucide-react';
import { ActivityImportModal, type ActivityTelemetryUpdate } from './components/ActivityImportModal';
import { BaseKmModal, ConfirmModal, HistoryModal, RaceModal, RunModal, ShoeModal } from './components/Modals';
import { MobileBottomNav } from './components/MobileBottomNav';
import { NotificationCenter } from './components/NotificationCenter';
import { OnboardingWizard } from './components/OnboardingWizard';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { RunnerHub } from './components/RunnerHub';
import { RunnerIcon } from './components/RunnerIcon';
import { SettingsDrawer, type SettingsTab } from './components/SettingsDrawer';
import { WarningsSection } from './components/WarningsSection';
import { WeatherBackground } from './components/WeatherBackground';
import { WeatherSection } from './components/WeatherSection';
import { TEXT_SCALE_OPTIONS, THEMES } from './constants/weather';
import { resolveMobileUiActive, useIsNarrowViewport } from './hooks/useMobileView';
import { fetchForecastSmart, searchCitySuggestions, type CitySuggestion } from './utils/citySearch';
import {
  getActiveProviderLabel,
  getWeatherApiKey,
  getWeatherProviderId,
  setWeatherApiKey,
  setWeatherProviderId,
  type WeatherProviderId,
} from './utils/weatherProviders';
import type {
  AppNotification,
  BackupPayload,
  BaseYearlyKm,
  DashboardOrderConfig,
  IconSetMode,
  LayoutMode,
  LocalTrainingPlan,
  MobileTabId,
  MobileViewMode,
  PolishAdminArea,
  RegionalWarningsState,
  RunnerProfile,
  RunnerRace,
  RunnerRecords,
  RunnerRun,
  RunnerShoe,
  StartSectionId,
  StickyColor,
  SurfaceStyle,
  TextScaleId,
  ThemeId,
  WarningScopeLevel,
  WeatherApiResponse,
} from './types/meteo';
import {
  DEFAULT_ORDER_CONFIG,
  normalizeOrderConfig,
} from './utils/layoutOrder';
import {
  fetchRegionalWarnings,
  filterAlertsByScope,
  isAlertOngoing,
  resolveLocationVoivodeship,
  resolvePolishAdminArea,
  resolveRegionalAlerts,
  SEVERITY_RANK,
} from './utils/rsoService';
import { alertMatchesLocation, parseSunTime } from './utils/runnerMath';
import {
  clearAllTelemetry,
  deleteTelemetry,
  extractTelemetryFromRun,
  migrateAndHydrateRuns,
  saveTelemetryBatch,
  stripTelemetryFromRuns,
} from './utils/telemetryDb';
import {
  isNotificationSoundEnabled,
  playNotificationChime,
  primeNotificationAudio,
  setNotificationSoundEnabled,
} from './utils/notificationSound';
import { moveWorkoutInPlan, shiftPlanStartDate } from './utils/planGenerator';
import { fetchConvectiveStormTelemetry, type ConvectiveStormTelemetry } from './utils/stormService';

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function normalizeThemeId(raw: string | null | undefined): ThemeId {
  if (raw === 'auto' || raw === 'light' || raw === 'dark' || raw === 'amoled') return raw;
  if (raw && ['matrix', 'neon', 'space', 'galaxy'].includes(raw)) return 'dark';
  return 'auto';
}

function normalizeSurfaceStyle(raw: string | null | undefined): SurfaceStyle {
  if (raw === 'modern' || raw === 'aero' || raw === 'bento' || raw === 'hud' || raw === 'segment' || raw === 'minimal') {
    return raw;
  }
  return 'bento';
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

const DEFAULT_SHOES: RunnerShoe[] = [];

const DEFAULT_RACES: RunnerRace[] = [];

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
  const [shoes, setShoes] = useState<RunnerShoe[]>(() => {
    const parsed = readJsonStorage<RunnerShoe[]>('meteoShoes', DEFAULT_SHOES);
    return Array.isArray(parsed) ? parsed.map((s) => ({ ...s, retired: !!s.retired })) : [];
  });
  const [races, setRaces] = useState<RunnerRace[]>(() => {
    const parsed = readJsonStorage<RunnerRace[]>('meteoRaces', DEFAULT_RACES);
    return Array.isArray(parsed) ? parsed : [];
  });
  const [runs, setRuns] = useState<RunnerRun[]>(() => {
    const parsed = readJsonStorage<RunnerRun[]>('meteoRuns', []);
    return Array.isArray(parsed) ? parsed : [];
  });
  const [trainingPlans, setTrainingPlans] = useState<LocalTrainingPlan[]>(() => {
    const parsed = readJsonStorage<LocalTrainingPlan[]>('meteoTrainingPlans', []);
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
  const [theme, setTheme] = useState<ThemeId>(() => normalizeThemeId(localStorage.getItem('meteoTheme')));
  const [iconMode, setIconMode] = useState<IconSetMode>(() => {
    const raw = localStorage.getItem('meteoIconSet');
    if (raw === 'visualcrossing') return 'tomorrow';
    return (raw as IconSetMode) || 'tomorrow';
  });
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(
    () => (localStorage.getItem('meteoLayout') as LayoutMode) || 'sidebar-left'
  );
  const [surfaceStyle, setSurfaceStyle] = useState<SurfaceStyle>(
    () => normalizeSurfaceStyle(localStorage.getItem('meteoSurfaceStyle'))
  );
  const [mobileViewMode, setMobileViewMode] = useState<MobileViewMode>(() => {
    const raw = localStorage.getItem('meteoMobileView');
    return raw === 'always' || raw === 'off' ? raw : 'auto';
  });
  const [startSection, setStartSection] = useState<StartSectionId>(() => {
    const raw = localStorage.getItem('meteoStartSection');
    return raw === 'sport' ? 'sport' : 'weather';
  });
  const [textScale, setTextScale] = useState<TextScaleId>(() => {
    const raw = localStorage.getItem('meteoTextScale');
    return raw === 'large' || raw === 'xlarge' ? raw : 'standard';
  });
  const isNarrowViewport = useIsNarrowViewport();
  const isMobileUi = resolveMobileUiActive(mobileViewMode, isNarrowViewport);
  const [mobileTab, setMobileTab] = useState<MobileTabId>(() => {
    const raw = localStorage.getItem('meteoStartSection');
    return raw === 'sport' ? 'sport' : 'weather';
  });
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [bgAnim, setBgAnim] = useState<boolean>(() => {
    const raw = localStorage.getItem('meteoBgAnim');
    if (raw !== null) return raw === '1';
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return !window.matchMedia('(max-width: 1023px)').matches;
    }
    return true;
  });
  const [orderConfig, setOrderConfig] = useState<DashboardOrderConfig>(() =>
    normalizeOrderConfig(readJsonStorage<Partial<DashboardOrderConfig> | null>('meteoOrderConfig', null))
  );
  const [editLayoutMode, setEditLayoutMode] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => {
    const done = localStorage.getItem('meteoOnboardingDone') === '1';
    const hasProfile = !!localStorage.getItem('meteoProfile');
    const savedRuns = readJsonStorage<RunnerRun[]>('meteoRuns', []);
    return !done && !hasProfile && (!Array.isArray(savedRuns) || savedRuns.length === 0);
  });

  // Weather & search
  const [cityQuery, setCityQuery] = useState('');
  const [citySuggestions, setCitySuggestions] = useState<CitySuggestion[]>([]);
  const [showCitySuggestions, setShowCitySuggestions] = useState(false);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);
  const citySearchBoxRef = useRef<HTMLDivElement | null>(null);
  const [weather, setWeather] = useState<WeatherApiResponse | null>(null);
  const [loadingWeather, setLoadingWeather] = useState(false);
  const [locating, setLocating] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [weatherProvider, setWeatherProviderState] = useState<WeatherProviderId>(() => getWeatherProviderId());
  const [weatherApiKey, setWeatherApiKeyState] = useState<string>(() => getWeatherApiKey());

  // RSO & IMGW regional alerts
  const [rsoState, setRsoState] = useState<RegionalWarningsState>({
    alerts: [],
    notices: [],
    loading: true,
    fetchedAt: null,
    rsoLoaded: false,
    imgwLoaded: false,
    error: null,
  });
  const [warningScope, setWarningScope] = useState<WarningScopeLevel>(() => {
    const raw = localStorage.getItem('meteoWarningScope');
    return raw === 'powiat' || raw === 'voivodeship' ? raw : 'gmina';
  });
  const handleChangeWarningScope = useCallback((next: WarningScopeLevel) => {
    setWarningScope(next);
    try {
      localStorage.setItem('meteoWarningScope', next);
    } catch {
      // ignore quota errors
    }
  }, []);
  const [adminArea, setAdminArea] = useState<PolishAdminArea | null>(null);
  const [adminAreaResolvedKey, setAdminAreaResolvedKey] = useState<string | null>(null);

  // UI overlays
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('appearance');
  const [runModalOpen, setRunModalOpen] = useState(false);
  const [editingRun, setEditingRun] = useState<RunnerRun | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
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
  const [notifications, setNotifications] = useState<AppNotification[]>(() => {
    const raw = readJsonStorage<AppNotification[]>('meteoNotifications', []);
    return Array.isArray(raw) ? raw.slice(0, 40) : [];
  });
  const notificationsRef = useRef<AppNotification[]>(notifications);
  notificationsRef.current = notifications;

  const [notifySoundEnabled, setNotifySoundEnabled] = useState<boolean>(() => isNotificationSoundEnabled());
  const notifySoundRef = useRef<boolean>(notifySoundEnabled);
  notifySoundRef.current = notifySoundEnabled;

  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);
  const [storageEstimate, setStorageEstimate] = useState<{ usageMb: number; quotaMb: number } | null>(null);

  const refreshStorageStatus = useCallback(async (requestPersist = false) => {
    if (typeof navigator === 'undefined' || !navigator.storage) {
      setStoragePersisted(null);
      return false;
    }
    try {
      let persisted = typeof navigator.storage.persisted === 'function' ? await navigator.storage.persisted() : false;
      if (!persisted && requestPersist && typeof navigator.storage.persist === 'function') {
        persisted = await navigator.storage.persist();
      }
      setStoragePersisted(persisted);

      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        const usageMb = Math.round(((est.usage || 0) / (1024 * 1024)) * 100) / 100;
        const quotaMb = Math.round((est.quota || 0) / (1024 * 1024));
        setStorageEstimate({ usageMb, quotaMb });
      }
      return persisted;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    void refreshStorageStatus(true);
  }, [refreshStorageStatus]);

  const sessionAlertKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const unlock = () => primeNotificationAudio();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const persistNotifications = (next: AppNotification[]) => {
    try {
      localStorage.setItem('meteoNotifications', JSON.stringify(next.slice(0, 40)));
    } catch {
      // ignore quota errors
    }
  };

  const pushNotification = useCallback(
    (
      entry: Omit<AppNotification, 'id' | 'createdAt' | 'read'>,
      options?: { replaceDuplicate?: boolean }
    ) => {
      const nowIso = new Date().toISOString();
      if (!options?.replaceDuplicate) {
        const recentDup = notificationsRef.current.find(
          (item) =>
            item.title === entry.title &&
            item.message === entry.message &&
            Date.now() - new Date(item.createdAt).getTime() < 60000
        );
        if (recentDup) return;
      }

      const created: AppNotification = {
        id: `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        createdAt: nowIso,
        read: false,
        ...entry,
      };
      const baseList = options?.replaceDuplicate
        ? notificationsRef.current.filter(
            (item) => !(item.title === entry.title && item.message === entry.message)
          )
        : notificationsRef.current;
      const next = [created, ...baseList].slice(0, 40);
      notificationsRef.current = next;
      setNotifications(next);
      persistNotifications(next);

      if (notifySoundRef.current) {
        primeNotificationAudio();
        playNotificationChime(entry.severity, { force: true });
      }
    },
    []
  );

  const handleToggleNotifySound = useCallback(() => {
    setNotifySoundEnabled((prev) => {
      const next = !prev;
      setNotificationSoundEnabled(next);
      if (next) {
        primeNotificationAudio();
        playNotificationChime('info', { force: true });
      }
      return next;
    });
  }, []);

  const handleMarkNotificationRead = useCallback((id: string) => {
    setNotifications((prev) => {
      const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
      persistNotifications(next);
      return next;
    });
  }, []);

  const handleMarkAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((n) => (n.read ? n : { ...n, read: true }));
      persistNotifications(next);
      return next;
    });
  }, []);

  const handleClearNotifications = useCallback(() => {
    setNotifications([]);
    persistNotifications([]);
  }, []);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  // Weather fetching
  const fetchWeather = useCallback(
    async (query: string, preferredDisplayName?: string) => {
      try {
        setLoadingWeather(true);
        setWeatherError(null);
        const data = await fetchForecastSmart(query, { preferredDisplayName });
        try {
          localStorage.setItem('meteoLastCity', data.location.name);
        } catch {
          // ignore
        }
        setWeather(data);
        setMobileSearchOpen(false);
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

  // Zmiana dostawcy prognozy od razu przeładowuje pogodę dla bieżącej lokalizacji.
  const handleChangeWeatherProvider = useCallback(
    (id: WeatherProviderId) => {
      setWeatherProviderState(id);
      setWeatherProviderId(id);
      const q = weather?.location?.name || localStorage.getItem('meteoLastCity') || 'Warszawa';
      void fetchWeather(q);
      notify(`Dostawca prognozy: ${getActiveProviderLabel(id)}`);
    },
    [fetchWeather, notify, weather?.location?.name]
  );

  const handleChangeWeatherApiKey = useCallback(
    (key: string) => {
      setWeatherApiKeyState(key);
      setWeatherApiKey(key);
      notify(key ? 'Zapisano klucz WeatherAPI.' : 'Usunięto klucz WeatherAPI.');
      if (key && getWeatherProviderId() === 'weatherapi') {
        const q = weather?.location?.name || localStorage.getItem('meteoLastCity') || 'Warszawa';
        void fetchWeather(q);
      }
    },
    [fetchWeather, notify, weather?.location?.name]
  );

  // Debounced city autocomplete suggestions (supports Polish diacritics & exonyms)
  useEffect(() => {
    const trimmed = cityQuery.trim();
    if (!showCitySuggestions || trimmed.length < 2) {
      setCitySuggestions([]);
      setLoadingSuggestions(false);
      setActiveSuggestionIdx(-1);
      return;
    }

    const controller = new AbortController();
    setLoadingSuggestions(true);
    const timer = window.setTimeout(async () => {
      try {
        const list = await searchCitySuggestions(trimmed, controller.signal);
        if (!controller.signal.aborted) {
          setCitySuggestions(list);
          setActiveSuggestionIdx(-1);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingSuggestions(false);
        }
      }
    }, 240);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [cityQuery, showCitySuggestions]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (citySearchBoxRef.current && !citySearchBoxRef.current.contains(event.target as Node)) {
        setShowCitySuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleGetLocation = useCallback(
    (interactive = false) => {
      if (locating) return;
      setLocating(true);
      let settled = false;

      const finishFallback = async (reason?: string) => {
        if (settled) return;
        settled = true;
        try {
          const res = await fetch('https://ipapi.co/json/', { signal: AbortSignal.timeout(4000) });
          if (res.ok) {
            const data = (await res.json()) as { city?: string; country_name?: string };
            if (data && data.city) {
              await fetchWeather(data.city);
              setCityQuery('');
              if (interactive) {
                notify(reason ? `${reason} (Miasto: ${data.city})` : `Wykryto lokalizację z IP: ${data.city}.`);
              }
              return;
            }
          }
        } catch {
          // ignore ipapi error
        }

        try {
          const fallbackCity = localStorage.getItem('meteoLastCity') || 'Warszawa';
          await fetchWeather(fallbackCity);
          setCityQuery('');
          if (interactive) {
            notify(reason ? `${reason} (Użyto: ${fallbackCity})` : `Użyto domyślnej lokalizacji: ${fallbackCity}.`);
          }
        } catch {
          await fetchWeather('Warszawa');
        } finally {
          setLocating(false);
        }
      };

      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        const guardTimer = window.setTimeout(() => {
          void finishFallback('Przekroczono czas GPS — użyto lokalizacji z sieci.');
        }, 7500);

        try {
          navigator.geolocation.getCurrentPosition(
            async (pos) => {
              if (settled) return;
              settled = true;
              window.clearTimeout(guardTimer);
              try {
                await fetchWeather(`${pos.coords.latitude},${pos.coords.longitude}`);
                setCityQuery('');
                if (interactive) {
                  notify('Pobrano prognozę dla Twojej lokalizacji GPS.');
                }
              } finally {
                setLocating(false);
              }
            },
            (err) => {
              window.clearTimeout(guardTimer);
              const msg =
                err.code === 1
                  ? 'Brak zgody na GPS — wykryto przybliżoną lokalizację z sieci.'
                  : 'GPS niedostępny — wykryto przybliżoną lokalizację z sieci.';
              void finishFallback(msg);
            },
            {
              enableHighAccuracy: false,
              timeout: 7000,
              maximumAge: 300000,
            }
          );
        } catch {
          window.clearTimeout(guardTimer);
          void finishFallback();
        }
      } else {
        void finishFallback('Przeglądarka nie obsługuje GPS — użyto lokalizacji z sieci.');
      }
    },
    [fetchWeather, locating, notify]
  );

  const refreshRsoWarnings = useCallback(async () => {
    setRsoState((prev) => ({ ...prev, loading: true, error: null }));
    const next = await fetchRegionalWarnings();
    setRsoState(next);
  }, []);

  useEffect(() => {
    const lastCity = localStorage.getItem('meteoLastCity');
    if (lastCity) fetchWeather(lastCity);
    else handleGetLocation(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hydrate heavy run telemetry (splits, HR samples, GPS tracks) from IndexedDB and migrate legacy localStorage data
  useEffect(() => {
    let cancelled = false;
    const localRuns = readJsonStorage<RunnerRun[]>('meteoRuns', []);
    if (!Array.isArray(localRuns) || localRuns.length === 0) return;

    void migrateAndHydrateRuns(localRuns).then((hydrated) => {
      if (!cancelled) setRuns(hydrated);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);

  const resolvedRsoState = useMemo(
    () => ({
      ...rsoState,
      alerts: resolveRegionalAlerts(rsoState.alerts, nowTick),
    }),
    [rsoState, nowTick]
  );

  const [stormTelemetry, setStormTelemetry] = useState<ConvectiveStormTelemetry | null>(null);
  const weatherLat = weather?.location?.lat;
  const weatherLon = weather?.location?.lon;

  useEffect(() => {
    if (typeof weatherLat !== 'number' || typeof weatherLon !== 'number') {
      setStormTelemetry(null);
      return;
    }
    const controller = new AbortController();
    void fetchConvectiveStormTelemetry(weatherLat, weatherLon, controller.signal).then((res) => {
      if (!controller.signal.aborted) {
        setStormTelemetry(res);
      }
    });
    return () => controller.abort();
  }, [weatherLat, weatherLon]);

  const weatherLocName = weather?.location?.name || '';
  const weatherLocRegion = weather?.location?.region || '';
  const weatherLocCountry = weather?.location?.country || '';
  const weatherLocLat = weather?.location?.lat;
  const weatherLocLon = weather?.location?.lon;
  const currentLocKey = weather?.location
    ? `${weatherLocLat ?? ''},${weatherLocLon ?? ''},${weatherLocName}`
    : null;

  useEffect(() => {
    if (!currentLocKey) {
      setAdminArea(null);
      setAdminAreaResolvedKey(null);
      return;
    }
    const countryNorm = weatherLocCountry.toLowerCase().trim();
    const isPl = !countryNorm || countryNorm.includes('poland') || countryNorm.includes('polska');
    if (!isPl) {
      setAdminArea(null);
      setAdminAreaResolvedKey(currentLocKey);
      return;
    }

    let cancelled = false;
    setAdminArea(null);
    void resolvePolishAdminArea({
      name: weatherLocName,
      region: weatherLocRegion,
      country: weatherLocCountry,
      lat: weatherLocLat,
      lon: weatherLocLon,
    }).then((area) => {
      if (!cancelled) {
        setAdminArea(area);
        setAdminAreaResolvedKey(currentLocKey);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentLocKey, weatherLocName, weatherLocRegion, weatherLocCountry, weatherLocLat, weatherLocLon]);

  const mobileAlertBadge = useMemo(() => {
    const loc = weather?.location;
    const countryNorm = String(loc?.country || '').toLowerCase().trim();
    const isPoland = !countryNorm || countryNorm.includes('poland') || countryNorm.includes('polska');
    const isAdminReady = !isPoland || (currentLocKey !== null && adminAreaResolvedKey === currentLocKey);

    const province = isPoland && loc ? resolveLocationVoivodeship(loc) : null;
    const provinceAlerts =
      province && isAdminReady
        ? filterAlertsByScope(resolvedRsoState.alerts, {
            provinceId: province,
            adminArea,
            scope: warningScope,
            userCoords: loc ? { lat: loc.lat, lon: loc.lon } : undefined,
            userCityName: loc?.name,
            dedupeByPhenomenon: true,
          })
        : [];
    const weatherAlerts = !isPoland && loc
      ? (weather?.alerts?.alert || []).filter((a) => {
          const m = alertMatchesLocation(a, loc);
          return m === true || m === null;
        })
      : [];

    const ongoingProvinceAlerts = provinceAlerts.filter((a) => isAlertOngoing(a, nowTick));
    const upcomingCount = isPoland ? provinceAlerts.length - ongoingProvinceAlerts.length : 0;

    // Count strictly official warnings (RSO/IMGW in Poland, WeatherAPI abroad), never model smog
    const count = isPoland ? provinceAlerts.length : weatherAlerts.length;

    const severe = isPoland
      ? provinceAlerts.some((a) => a.severity === 'high' || a.severity === 'medium')
      : weatherAlerts.some((a) => /severe|extreme/i.test(a.severity || ''));

    return {
      count,
      ongoingCount: ongoingProvinceAlerts.length,
      upcomingCount,
      severe,
    };
  }, [weather, resolvedRsoState.alerts, nowTick, currentLocKey, adminAreaResolvedKey, adminArea, warningScope]);

  // Automatically surface active regional, weather, and smog warnings on every app launch & location change
  useEffect(() => {
    if (!weather) return;
    const seenSet = sessionAlertKeysRef.current;

    const loc = weather.location;
    const countryNorm = String(loc?.country || '').toLowerCase().trim();
    const isPoland = !countryNorm || countryNorm.includes('poland') || countryNorm.includes('polska');
    if (isPoland && (!currentLocKey || adminAreaResolvedKey !== currentLocKey)) {
      return;
    }
    const province = isPoland && loc ? resolveLocationVoivodeship(loc) : null;
    const regional = province
      ? filterAlertsByScope(resolvedRsoState.alerts, {
          provinceId: province,
          adminArea,
          scope: warningScope,
          userCoords: loc ? { lat: loc.lat, lon: loc.lon } : undefined,
          userCityName: loc?.name,
          dedupeByPhenomenon: true,
        })
      : [];

    for (const a of regional) {
      const areaKey = adminArea?.teryt6 || adminArea?.teryt4 || province || 'all';
      const key = `rso:${a.id}:${warningScope}:${areaKey}`;
      if (!seenSet.has(key)) {
        seenSet.add(key);
        const ongoing = isAlertOngoing(a, nowTick);
        const titleStatus = ongoing ? 'Aktywne ostrzeżenie' : 'Nadchodzące ostrzeżenie (wkrótce)';
        pushNotification(
          {
            category: 'alert',
            title: `${titleStatus} · ${a.source}`,
            message: a.title,
            severity: a.severity === 'high' ? 'danger' : a.severity === 'medium' ? 'warn' : 'info',
            targetTab: 'warnings',
          },
          { replaceDuplicate: true }
        );
        notify(`${titleStatus}: ${a.title}`);
      }
    }

    const weatherAlerts = !isPoland
      ? (weather.alerts?.alert || []).filter((a) => {
          const m = alertMatchesLocation(a, loc);
          return m === true || m === null;
        })
      : [];
    for (const a of weatherAlerts) {
      const label = (a.event || a.headline || 'Ostrzeżenie meteo').trim();
      const key = `wa:${loc.name}:${label}:${a.effective || ''}`;
      if (!seenSet.has(key)) {
        seenSet.add(key);
        const sev = (a.severity || '').toLowerCase();
        pushNotification(
          {
            category: 'alert',
            title: `Alert pogodowy · ${loc.name}`,
            message: label,
            severity: sev === 'severe' || sev === 'extreme' ? 'danger' : 'warn',
            targetTab: 'warnings',
          },
          { replaceDuplicate: true }
        );
        notify(`Alert pogodowy: ${label}`);
      }
    }
  }, [
    weather,
    resolvedRsoState.alerts,
    nowTick,
    pushNotification,
    notify,
    currentLocKey,
    adminAreaResolvedKey,
    adminArea,
    warningScope,
  ]);

  useEffect(() => {
    refreshRsoWarnings();
  }, [refreshRsoWarnings]);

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

  // Apply theme + surface style + dark class + theme-color meta to document
  useEffect(() => {
    const themeMeta = THEMES.find((t) => t.value === theme);
    const shouldBeDark = theme === 'auto' ? isNightByAstro : !!themeMeta?.isDark;

    document.documentElement.classList.toggle('dark', shouldBeDark);
    document.body.className = `theme-${theme} weather-${weatherKind}${isNightByAstro ? ' is-night' : ''} surface-${surfaceStyle}${isMobileUi ? ' mobile-app-mode' : ''}`;

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'amoled' ? '#000000' : shouldBeDark ? '#0b1120' : '#f8fafc');
    }
  }, [theme, weatherKind, isNightByAstro, surfaceStyle, isMobileUi]);

  // Apply user-selected root text scale (rem-based scaling across the whole app)
  useEffect(() => {
    const opt = TEXT_SCALE_OPTIONS.find((o) => o.value === textScale) || TEXT_SCALE_OPTIONS[0];
    document.documentElement.style.fontSize = opt.rootFontSize;
  }, [textScale]);

  // Persistence handlers
  const handleSaveProfile = (p: RunnerProfile) => {
    setProfile(p);
    localStorage.setItem('meteoProfile', JSON.stringify(p));
    notify('Profil biegacza zapisany.');
    pushNotification({
      category: 'system',
      title: 'Profil biegacza zapisany',
      message: `${p.name ? `${p.name} · ` : ''}Tempo Easy ${p.easyPace}/km, HRmax ${p.hrMax} bpm.`,
      severity: 'info',
      targetTab: 'sport',
    });
  };

  const handleSaveRecords = (r: RunnerRecords) => {
    setRecords(r);
    localStorage.setItem('meteoRecords', JSON.stringify(r));
    notify('Rekordy życiowe zapisane.');
    pushNotification({
      category: 'workout',
      title: 'Zaktualizowano rekordy życiowe (PB)',
      message: 'Nowe czasy życiowe zostały zapisane i uwzględnione w prognozie wyników.',
      severity: 'success',
      targetTab: 'sport',
    });
  };

  const handleSaveRun = (data: Omit<RunnerRun, 'id'>, editId?: string) => {
    setRuns((prev) => {
      const next = editId
        ? prev.map((r) => (r.id === editId ? { ...r, ...data } : r))
        : [{ id: String(Date.now()), ...data }, ...prev];
      try {
        localStorage.setItem('meteoRuns', JSON.stringify(stripTelemetryFromRuns(next)));
      } catch {
        // ignore quota errors on lightweight metadata
      }
      return next;
    });
    const runSummary = `${Number(data.km).toFixed(1)} km (${data.timeStr})`;
    notify(editId ? 'Zaktualizowano bieg.' : 'Dodano bieg do dziennika.');
    pushNotification({
      category: 'workout',
      title: editId ? 'Zaktualizowano trening' : 'Dodano nowy bieg',
      message: `${data.title ? `${data.title} · ` : ''}${runSummary} · ${data.date}`,
      severity: 'success',
      targetTab: 'sport',
    });
  };

  const handleImportActivities = (
    importedRuns: Omit<RunnerRun, 'id'>[],
    updates: ActivityTelemetryUpdate[] = []
  ) => {
    if (importedRuns.length === 0 && updates.length === 0) return;
    const baseTs = Date.now();
    const updateMap = new Map(updates.map((u) => [u.existingRunId, u.data]));
    let storageFailed = false;
    const telemetryToSave: NonNullable<ReturnType<typeof extractTelemetryFromRun>>[] = [];

    setRuns((prev) => {
      const updatedPrev = prev.map((r) => {
        const patch = updateMap.get(r.id);
        if (!patch) return r;
        const merged = { ...r, ...patch };
        const rec = extractTelemetryFromRun(merged);
        if (rec) telemetryToSave.push(rec);
        return merged;
      });
      const created: RunnerRun[] = importedRuns.map((r, idx) => {
        const item: RunnerRun = {
          id: `imp_${baseTs}_${idx}`,
          ...r,
        };
        const rec = extractTelemetryFromRun(item);
        if (rec) telemetryToSave.push(rec);
        return item;
      });
      const next = [...created, ...updatedPrev].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      try {
        localStorage.setItem('meteoRuns', JSON.stringify(stripTelemetryFromRuns(next)));
      } catch {
        storageFailed = true;
      }
      return next;
    });

    if (telemetryToSave.length > 0) {
      void saveTelemetryBatch(telemetryToSave);
    }

    if (storageFailed) {
      notify('Zaimportowano biegi, ale pamięć podręczna listy jest pełna — zrób kopię zapasową.');
      return;
    }

    const n = importedRuns.length;
    const u = updates.length;
    const importMsg =
      n > 0 && u > 0
        ? `Zaimportowano ${n} i uzupełniono dane ${u} biegów.`
        : u > 0
        ? u === 1
          ? 'Uzupełniono międzyczasy, HR i mapę istniejącego biegu.'
          : `Uzupełniono dane ${u} biegów.`
        : n === 1
        ? 'Zaimportowano 1 aktywność do dziennika.'
        : `Zaimportowano ${n} aktywności do dziennika.`;
    notify(importMsg);
    pushNotification({
      category: 'workout',
      title: 'Import treningów zakończony',
      message: importMsg,
      severity: 'success',
      targetTab: 'sport',
    });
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
          try {
            localStorage.setItem('meteoRuns', JSON.stringify(stripTelemetryFromRuns(next)));
          } catch {
            // ignore
          }
          return next;
        });
        void deleteTelemetry(id);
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
    if (!editId) {
      pushNotification({
        category: 'gear',
        title: 'Dodano nową parę butów',
        message: `${data.name} (${data.surface}, limit ${data.maxKm} km).`,
        severity: 'info',
        targetTab: 'sport',
      });
    }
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

  const handleChangeTheme = (t: ThemeId | string) => {
    const normalized = normalizeThemeId(t);
    setTheme(normalized);
    localStorage.setItem('meteoTheme', normalized);
  };

  const handleCompleteOnboarding = (payload: {
    profile: RunnerProfile;
    city?: string;
    theme: ThemeId;
    newShoe?: Omit<RunnerShoe, 'id'> | null;
  }) => {
    setProfile(payload.profile);
    localStorage.setItem('meteoProfile', JSON.stringify(payload.profile));
    handleChangeTheme(payload.theme);
    if (payload.newShoe) {
      setShoes((prev) => {
        const next = [{ id: `shoe_${Date.now()}`, ...payload.newShoe! }, ...prev];
        localStorage.setItem('meteoShoes', JSON.stringify(next));
        return next;
      });
    }
    if (payload.city) {
      setCityQuery(payload.city);
      void fetchWeather(payload.city);
    }
    localStorage.setItem('meteoOnboardingDone', '1');
    setOnboardingOpen(false);
    notify('Konfiguracja zapisana! Powodzenia na trasie.');
  };

  const handleSkipOnboarding = () => {
    localStorage.setItem('meteoOnboardingDone', '1');
    setOnboardingOpen(false);
  };

  const handleChangeIconMode = (next: IconSetMode) => {
    setIconMode(next);
    localStorage.setItem('meteoIconSet', next);
  };

  const handleChangeLayoutMode = (next: LayoutMode) => {
    setLayoutMode(next);
    localStorage.setItem('meteoLayout', next);
  };

  const handleChangeSurfaceStyle = (next: SurfaceStyle) => {
    setSurfaceStyle(next);
    localStorage.setItem('meteoSurfaceStyle', next);
  };

  const handleChangeMobileViewMode = (next: MobileViewMode) => {
    setMobileViewMode(next);
    localStorage.setItem('meteoMobileView', next);
  };

  const handleChangeStartSection = (next: StartSectionId) => {
    setStartSection(next);
    localStorage.setItem('meteoStartSection', next);
    notify(`Sekcja startowa ustawiona na: ${next === 'sport' ? 'Biegacz' : 'Pogoda'}.`);
  };

  const handleChangeTextScale = (next: TextScaleId) => {
    setTextScale(next);
    localStorage.setItem('meteoTextScale', next);
  };

  const handleSelectMobileTab = (tab: MobileTabId) => {
    setMobileTab(tab);
    try {
      localStorage.setItem('meteoMobileTab', tab);
    } catch {
      // ignore
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  };

  const handleToggleBgAnim = () => {
    const next = !bgAnim;
    setBgAnim(next);
    localStorage.setItem('meteoBgAnim', next ? '1' : '0');
  };

  const updateOrderConfig = useCallback((updater: (prev: DashboardOrderConfig) => DashboardOrderConfig) => {
    setOrderConfig((prev) => {
      const next = normalizeOrderConfig(updater(prev));
      try {
        localStorage.setItem('meteoOrderConfig', JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, []);

  const handleResetOrderConfig = useCallback(() => {
    setOrderConfig(DEFAULT_ORDER_CONFIG);
    try {
      localStorage.removeItem('meteoOrderConfig');
    } catch {
      // ignore
    }
    notify('Przywrócono domyślną kolejność sekcji i widgetów.');
  }, [notify]);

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
        trainingPlans,
        baseKm: baseYearlyKm,
        sticky: { text: stickyText, color: stickyColor },
        preferences: {
          theme,
          iconSet: iconMode,
          layout: layoutMode,
          surfaceStyle,
          mobileView: mobileViewMode,
          startSection,
          textScale,
          bgAnim: bgAnim ? '1' : '0',
          lastCity: localStorage.getItem('meteoLastCity') || '',
          orderConfig,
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
      `Plany treningowe: ${(d.trainingPlans || []).length}`,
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
            ...(r.title ? { title: String(r.title) } : {}),
            ...(r.rpe ? { rpe: Number(r.rpe) } : {}),
            ...(r.notes ? { notes: String(r.notes) } : {}),
            ...(r.avgHr ? { avgHr: Number(r.avgHr) } : {}),
            ...(r.maxHr ? { maxHr: Number(r.maxHr) } : {}),
            ...(r.elevGainM !== undefined ? { elevGainM: Number(r.elevGainM) } : {}),
            ...(r.avgCadence ? { avgCadence: Number(r.avgCadence) } : {}),
            ...(r.calories ? { calories: Number(r.calories) } : {}),
            ...(r.source ? { source: r.source } : {}),
            ...(r.importHash ? { importHash: String(r.importHash) } : {}),
            ...(r.splits ? { splits: r.splits } : {}),
            ...(r.trackPoints ? { trackPoints: r.trackPoints } : {}),
            ...(r.hrSamples ? { hrSamples: r.hrSamples } : {}),
          }));
          setRuns(normalizedRuns);
          try {
            localStorage.setItem('meteoRuns', JSON.stringify(stripTelemetryFromRuns(normalizedRuns)));
          } catch {
            // ignore
          }
          const recordsToSave = normalizedRuns
            .map(extractTelemetryFromRun)
            .filter((rec): rec is NonNullable<typeof rec> => rec !== null);
          void clearAllTelemetry().then(() => saveTelemetryBatch(recordsToSave));
        }
        if (Array.isArray(d.trainingPlans)) {
          setTrainingPlans(d.trainingPlans);
          try {
            localStorage.setItem('meteoTrainingPlans', JSON.stringify(d.trainingPlans));
          } catch {
            // ignore
          }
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
            const rawIcon = d.preferences.iconSet as string;
            const normalizedIcon: IconSetMode =
              rawIcon === 'visualcrossing' ? 'tomorrow' : (rawIcon as IconSetMode);
            setIconMode(normalizedIcon);
            localStorage.setItem('meteoIconSet', normalizedIcon);
          }
          if (d.preferences.layout) {
            setLayoutMode(d.preferences.layout);
            localStorage.setItem('meteoLayout', d.preferences.layout);
          }
          if (d.preferences.surfaceStyle) {
            const normalizedSurface = normalizeSurfaceStyle(d.preferences.surfaceStyle);
            setSurfaceStyle(normalizedSurface);
            localStorage.setItem('meteoSurfaceStyle', normalizedSurface);
          }
          if (d.preferences.mobileView) {
            const mv = d.preferences.mobileView;
            if (mv === 'auto' || mv === 'always' || mv === 'off') {
              setMobileViewMode(mv);
              localStorage.setItem('meteoMobileView', mv);
            }
          }
          if (d.preferences.startSection === 'weather' || d.preferences.startSection === 'sport') {
            setStartSection(d.preferences.startSection);
            localStorage.setItem('meteoStartSection', d.preferences.startSection);
          }
          if (
            d.preferences.textScale === 'standard' ||
            d.preferences.textScale === 'large' ||
            d.preferences.textScale === 'xlarge'
          ) {
            setTextScale(d.preferences.textScale);
            localStorage.setItem('meteoTextScale', d.preferences.textScale);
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
          if (d.preferences.orderConfig) {
            const restored = normalizeOrderConfig(d.preferences.orderConfig);
            setOrderConfig(restored);
            localStorage.setItem('meteoOrderConfig', JSON.stringify(restored));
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
        'Usunie to trwale: profil, biegi, buty, zawody, rekordy PB, notatkę oraz ustawienia motywu. Czy kontynuować?',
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
              'meteoLayout',
              'meteoSurfaceStyle',
              'meteoMobileView',
              'meteoMobileTab',
              'meteoStartSection',
              'meteoTextScale',
              'meteoNotifications',
              'meteoNotifySound',
              'meteoNotifySoundPreset',
              'meteoNotifyCustomAudio',
              'meteoTrainingPlans',
              'meteoSeenAlerts',
              'meteoBgAnim',
              'meteoOrderConfig',
              'meteoOnboardingDone',
              'meteoLastCity',
              'meteoRsoCache_v1',
              'meteoRsoCache_v2',
            ];
            Object.keys(localStorage).forEach((k) => {
              if (
                keys.includes(k) ||
                k.startsWith('tr_pl_') ||
                k.startsWith('tr_en_') ||
                k.startsWith('tr_v2_')
              ) {
                localStorage.removeItem(k);
              }
            });
            setProfile(DEFAULT_PROFILE);
            setRecords(DEFAULT_RECORDS);
            setShoes(DEFAULT_SHOES);
            setRaces(DEFAULT_RACES);
            setRuns([]);
            setTrainingPlans([]);
            void clearAllTelemetry();
            setBaseYearlyKm({});
            setStickyText('');
            setStickyColor('yellow');
            setTheme('auto');
            setIconMode('tomorrow');
            setLayoutMode('sidebar-left');
            setSurfaceStyle('bento');
            setMobileViewMode('auto');
            setStartSection('weather');
            setTextScale('standard');
            setMobileTab('weather');
            setNotifications([]);
            setBgAnim(true);
            setOrderConfig(DEFAULT_ORDER_CONFIG);
            setEditLayoutMode(false);
            setConfirmState((s) => ({ ...s, open: false }));
            notify('Wszystkie dane zostały zresetowane.');
          },
        });
      },
    });
  };

  const handleCreateTrainingPlan = useCallback(
    (plan: Omit<LocalTrainingPlan, 'id' | 'createdAt'>): string => {
      const id = `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const created: LocalTrainingPlan = {
        id,
        createdAt: new Date().toISOString(),
        ...plan,
      };
      setTrainingPlans((prev) => {
        const next = [created, ...prev].slice(0, 12);
        try {
          localStorage.setItem('meteoTrainingPlans', JSON.stringify(next));
        } catch {
          // ignore quota errors
        }
        return next;
      });
      if (storagePersisted === false) {
        void refreshStorageStatus(true);
      }
      notify('Utworzono nowy plan treningowy.');
      pushNotification({
        category: 'workout',
        title: `Plan treningowy (${
          plan.surface === 'trail' ? 'Trail' : plan.surface === 'mixed' ? 'Teren mieszany' : 'Asfalt'
        })`,
        message: `${plan.distanceLabel} · ${plan.weeksCount} tyg. · Cel: ${plan.targetTimeStr}`,
        severity: 'success',
        targetTab: 'sport',
      });
      return id;
    },
    [notify, pushNotification, refreshStorageStatus, storagePersisted]
  );

  const handleRequestStoragePersist = useCallback(async () => {
    const granted = await refreshStorageStatus(true);
    if (granted) {
      notify('Ochrona pamięci przeglądarki (storage.persist) jest aktywna.');
    } else {
      notify('Przeglądarka nie przyznała jeszcze trwałego zapisu — rób okresowe kopie .json.');
    }
  }, [notify, refreshStorageStatus]);

  const handleTogglePlanWorkout = useCallback((planId: string, weekNumber: number, workoutId: string) => {
    setTrainingPlans((prev) => {
      const next = prev.map((plan) => {
        if (plan.id !== planId) return plan;
        return {
          ...plan,
          weeks: plan.weeks.map((week) => {
            if (week.weekNumber !== weekNumber) return week;
            return {
              ...week,
              workouts: week.workouts.map((wo) =>
                wo.id === workoutId ? { ...wo, completed: !wo.completed } : wo
              ),
            };
          }),
        };
      });
      try {
        localStorage.setItem('meteoTrainingPlans', JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, []);

  const handleMovePlanWorkout = useCallback(
    (planId: string, sourceWeekNumber: number, workoutId: string, targetDate: string) => {
      setTrainingPlans((prev) => {
        const next = prev.map((plan) =>
          plan.id === planId ? moveWorkoutInPlan(plan, sourceWeekNumber, workoutId, targetDate) : plan
        );
        try {
          localStorage.setItem('meteoTrainingPlans', JSON.stringify(next));
        } catch {
          // ignore quota errors
        }
        return next;
      });
      notify('Przeniesiono trening na nowy dzień.');
    },
    [notify]
  );

  const handleShiftPlanStartDate = useCallback(
    (planId: string, newStartDate: string) => {
      setTrainingPlans((prev) => {
        const next = prev.map((plan) => (plan.id === planId ? shiftPlanStartDate(plan, newStartDate) : plan));
        try {
          localStorage.setItem('meteoTrainingPlans', JSON.stringify(next));
        } catch {
          // ignore quota errors
        }
        return next;
      });
      notify('Zmieniono datę rozpoczęcia planu.');
    },
    [notify]
  );

  const handleDeleteTrainingPlan = useCallback(
    (id: string) => {
      const target = trainingPlans.find((p) => p.id === id);
      setConfirmState({
        open: true,
        title: 'Usuń plan treningowy',
        message: target
          ? `Czy usunąć plan „${target.distanceLabel} · ${target.weeksCount} tyg.”?`
          : 'Czy usunąć ten plan treningowy?',
        confirmLabel: 'Usuń',
        destructive: true,
        onConfirm: () => {
          setTrainingPlans((prev) => {
            const next = prev.filter((p) => p.id !== id);
            try {
              localStorage.setItem('meteoTrainingPlans', JSON.stringify(next));
            } catch {
              // ignore
            }
            return next;
          });
          setConfirmState((s) => ({ ...s, open: false }));
          notify('Usunięto plan treningowy.');
        },
      });
    },
    [trainingPlans, notify]
  );

  return (
    <div className="relative min-h-screen">
      <WeatherBackground
        weatherKind={weatherKind}
        particlePreset={particlePreset}
        windAngleOffset={windAngleOffset}
        enabled={bgAnim}
      />

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] backdrop-blur-md">
        <div
          className={`mx-auto flex items-center justify-between ${
            isMobileUi ? 'max-w-3xl gap-2 px-3.5 py-2.5 sm:px-5' : 'max-w-[1440px] gap-6 px-4 py-3 sm:px-6'
          }`}
        >
          <a
            href={startSection === 'sport' ? '#centrum-biegacza' : '#pogoda'}
            onClick={(e) => {
              e.preventDefault();
              handleSelectMobileTab(startSection);
            }}
            className="font-display text-lg font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            MeteoRun
          </a>

          {!isMobileUi && (
            <nav aria-label="Główne sekcje" className="flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-1">
              {(
                [
                  { id: 'weather', label: 'Pogoda', icon: <CloudSun className="h-4 w-4" /> },
                  { id: 'sport', label: 'Biegacz', icon: <RunnerIcon className="h-4 w-4" /> },
                  { id: 'warnings', label: 'Ostrzeżenia', icon: <AlertTriangle className="h-4 w-4" />, badge: mobileAlertBadge.count },
                ] as const
              ).map((tab) => {
                const isActive = mobileTab === tab.id;
                const badgeCount = 'badge' in tab && tab.badge !== undefined ? tab.badge : 0;
                const hasBadge = badgeCount > 0;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectMobileTab(tab.id)}
                    aria-current={isActive ? 'page' : undefined}
                    aria-label={
                      tab.id === 'warnings'
                        ? `Ostrzeżenia${hasBadge ? ` (${badgeCount} aktywne teraz)` : ''}`
                        : tab.label
                    }
                    title={
                      tab.id === 'warnings'
                        ? hasBadge
                          ? `Aktywne ostrzeżenia teraz: ${badgeCount}`
                          : 'Brak aktywnych ostrzeżeń'
                        : undefined
                    }
                    className={`relative inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-xs'
                        : hasBadge
                        ? mobileAlertBadge.severe
                          ? 'bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/15'
                          : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-solid)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                    {hasBadge && (
                      <span className="relative inline-flex items-center justify-center">
                        <span
                          className={`absolute inset-0 rounded-full animate-ping opacity-70 ${
                            mobileAlertBadge.severe ? 'bg-red-500' : 'bg-amber-500'
                          }`}
                        />
                        <span
                          className={`font-mono-num relative inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1 text-xs leading-none font-bold text-white shadow-xs ${
                            mobileAlertBadge.severe ? 'bg-red-500' : 'bg-amber-500'
                          }`}
                        >
                          {badgeCount > 9 ? '9+' : badgeCount}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isMobileUi && (
              <button
                type="button"
                onClick={() => setMobileSearchOpen((v) => !v)}
                aria-label={mobileSearchOpen ? 'Zwiń wyszukiwanie' : 'Szukaj miasta'}
                className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                  mobileSearchOpen
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-primary)]'
                }`}
              >
                {mobileSearchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4 text-[var(--accent)]" />}
              </button>
            )}
            <PWAInstallButton />
            {isMobileUi && (
              <button
                type="button"
                onClick={() => handleSelectMobileTab('warnings')}
                aria-label={`Ostrzeżenia${mobileAlertBadge.count > 0 ? ` (${mobileAlertBadge.count} aktywne)` : ''}`}
                title={
                  mobileAlertBadge.count > 0
                    ? `Aktywne ostrzeżenia teraz: ${mobileAlertBadge.count}`
                    : 'Ostrzeżenia (brak aktywnych)'
                }
                className={`relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                  mobileTab === 'warnings'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : mobileAlertBadge.count > 0
                    ? mobileAlertBadge.severe
                      ? 'border-red-500/60 bg-red-500/10 text-red-600 dark:text-red-400 hover:border-red-500'
                      : 'border-amber-500/60 bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:border-amber-500'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                }`}
              >
                <AlertTriangle className="h-4 w-4" />
                {mobileAlertBadge.count > 0 && (
                  <>
                    <span
                      className={`absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full animate-ping opacity-75 ${
                        mobileAlertBadge.severe ? 'bg-red-500' : 'bg-amber-500'
                      }`}
                    />
                    <span
                      className={`font-mono-num absolute -top-1.5 -right-1.5 inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1 text-xs leading-none font-bold text-white shadow-xs ${
                        mobileAlertBadge.severe ? 'bg-red-500' : 'bg-amber-500'
                      }`}
                    >
                      {mobileAlertBadge.count > 9 ? '9+' : mobileAlertBadge.count}
                    </span>
                  </>
                )}
              </button>
            )}
            <NotificationCenter
              notifications={notifications}
              isMobileUi={isMobileUi}
              soundEnabled={notifySoundEnabled}
              onToggleSound={handleToggleNotifySound}
              onMarkAllRead={handleMarkAllNotificationsRead}
              onMarkRead={handleMarkNotificationRead}
              onClearAll={handleClearNotifications}
              onNavigateTab={handleSelectMobileTab}
            />
            <button
              type="button"
              onClick={() => setEditLayoutMode((v) => !v)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                editLayoutMode
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-primary)] hover:border-[var(--accent)]'
              }`}
              title="Przesuwaj i porządkuj sekcje oraz widgety"
            >
              {editLayoutMode ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Gotowe</span>
                </>
              ) : (
                <>
                  <LayoutGrid className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {isMobileUi ? (
                    <span>Układ</span>
                  ) : (
                    <>
                      <span className="hidden sm:inline">Dostosuj układ</span>
                      <span className="sm:hidden">Układ</span>
                    </>
                  )}
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Ustawienia"
              className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[var(--accent)] text-xs font-semibold text-[var(--accent-contrast)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0 ${
                isMobileUi ? 'h-9 w-9 p-0' : 'px-4 py-2'
              }`}
            >
              <Settings className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              {!isMobileUi && <span>Ustawienia</span>}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div
        className={
          isMobileUi
            ? 'relative z-10 mx-auto max-w-3xl px-3.5 pt-3.5 pb-24 sm:px-5'
            : 'relative z-10 mx-auto max-w-[1440px] px-4 py-6 sm:px-6'
        }
      >
        {/* Location Search Toolbar (Collapsible pill on Mobile App Mode) */}
        {isMobileUi && !mobileSearchOpen ? (
          <div className="meteo-card mb-4 flex items-center justify-between gap-2 px-3 py-2">
            <button
              type="button"
              onClick={() => setMobileSearchOpen(true)}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-1 py-1 text-left transition-colors hover:bg-[var(--surface-muted)]"
            >
              <MapPin className="h-4 w-4 shrink-0 text-[var(--accent)]" />
              <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                {weather?.location?.name || (loadingWeather ? 'Ładowanie...' : 'Wybierz miasto')}
              </span>
              {weather && (
                <span className="font-mono-num shrink-0 rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-xs font-bold text-[var(--accent)]">
                  {weather.current.temp_c.toFixed(0)}°C
                </span>
              )}
              <span className="ml-auto shrink-0 text-xs font-medium text-[var(--text-muted)]">Zmień</span>
            </button>
            <button
              type="button"
              onClick={() => handleGetLocation(true)}
              disabled={locating}
              aria-label="Użyj mojej lokalizacji GPS"
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-60 touch-manipulation"
            >
              {locating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
              ) : (
                <MapPin className="h-3.5 w-3.5 text-[var(--accent)]" />
              )}
              <span>GPS</span>
            </button>
          </div>
        ) : (
          <div className="meteo-card mb-5 flex flex-col gap-3 p-4 sm:mb-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
                  Inteligentna prognoza dla biegaczy
                </h1>
                <p className="text-xs text-[var(--text-muted)]">
                  MeteoRun by OrFeUsEiFe · Analiza warunków, tempa Easy, kilometrażu i obuwia
                </p>
              </div>
              {isMobileUi && (
                <button
                  type="button"
                  onClick={() => setMobileSearchOpen(false)}
                  aria-label="Zwiń wyszukiwarkę"
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <form
            onSubmit={(e) => {
              e.preventDefault();
              if (showCitySuggestions && activeSuggestionIdx >= 0 && citySuggestions[activeSuggestionIdx]) {
                const chosen = citySuggestions[activeSuggestionIdx];
                setCityQuery(chosen.name);
                setShowCitySuggestions(false);
                void fetchWeather(`${chosen.lat},${chosen.lon}`, chosen.name);
                return;
              }
              if (cityQuery.trim()) {
                setShowCitySuggestions(false);
                void fetchWeather(cityQuery.trim());
              }
            }}
            className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:max-w-lg"
          >
            <div ref={citySearchBoxRef} className="relative w-full min-w-[180px] sm:w-auto sm:flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={cityQuery}
                onFocus={() => {
                  if (cityQuery.trim().length >= 2) setShowCitySuggestions(true);
                }}
                onChange={(e) => {
                  setCityQuery(e.target.value);
                  setShowCitySuggestions(true);
                }}
                onKeyDown={(e) => {
                  if (!showCitySuggestions || citySuggestions.length === 0) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveSuggestionIdx((prev) => (prev + 1) % citySuggestions.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveSuggestionIdx((prev) => (prev <= 0 ? citySuggestions.length - 1 : prev - 1));
                  } else if (e.key === 'Escape') {
                    setShowCitySuggestions(false);
                  }
                }}
                placeholder="Wpisz miasto (np. Jasło, Mediolan, Warszawa)..."
                aria-label="Wpisz miasto"
                aria-autocomplete="list"
                aria-expanded={showCitySuggestions && (citySuggestions.length > 0 || loadingSuggestions)}
                className="min-h-[42px] w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] py-2 pr-3 pl-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:min-h-0"
              />

              {showCitySuggestions && cityQuery.trim().length >= 2 && (loadingSuggestions || citySuggestions.length > 0) && (
                <div
                  role="listbox"
                  aria-label="Podpowiedzi miast"
                  className="absolute right-0 left-0 top-full z-40 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] shadow-xl"
                >
                  {loadingSuggestions && citySuggestions.length === 0 ? (
                    <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-[var(--text-muted)]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                      Szukam lokalizacji...
                    </div>
                  ) : (
                    citySuggestions.map((item, idx) => {
                      const active = idx === activeSuggestionIdx;
                      const subtitle = [item.admin1, item.country].filter(Boolean).join(' · ');
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setCityQuery(item.name);
                            setShowCitySuggestions(false);
                            void fetchWeather(`${item.lat},${item.lon}`, item.name);
                          }}
                          className={`flex w-full cursor-pointer items-center justify-between gap-2 border-b border-[var(--border-subtle)]/50 px-3 py-2 text-left text-xs transition-colors last:border-b-0 ${
                            active
                              ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                              : 'hover:bg-[var(--surface-muted)] text-[var(--text-primary)]'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                            <span className="truncate font-semibold">{item.name}</span>
                          </span>
                          {subtitle && (
                            <span className="truncate text-xs text-[var(--text-muted)]">{subtitle}</span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loadingWeather}
              className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-60 touch-manipulation whitespace-nowrap sm:min-h-0 sm:flex-none sm:shrink-0"
            >
              {loadingWeather && !locating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
              Szukaj
            </button>

            <button
              type="button"
              onClick={() => handleGetLocation(true)}
              disabled={locating}
              className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-60 touch-manipulation whitespace-nowrap sm:min-h-0 sm:flex-none sm:shrink-0"
            >
              {locating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
              ) : (
                <MapPin className="h-3.5 w-3.5 text-[var(--accent)]" />
              )}
              {locating ? 'Lokalizuję...' : 'Moja lokalizacja'}
            </button>
          </form>
        </div>
        )}

        {editLayoutMode && (
          <div className="meteo-card mb-6 flex flex-wrap items-center justify-between gap-3 border-[var(--accent)]/50 bg-[var(--accent-soft)] px-4 py-3 text-xs">
            <div className="flex flex-col gap-0.5">
              <span className="font-bold text-[var(--text-primary)]">
                Tryb porządkowania sekcji i widgetów
              </span>
              <span className="text-[var(--text-secondary)]">
                Przeciągnij dowolną sekcję lub widget za uchwyt (⋮⋮) albo użyj przycisków ↑ / ↓. Zmiany zapisują się automatycznie.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetOrderConfig}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-3 py-1.5 font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Przywróć domyślne
              </button>
              <button
                type="button"
                onClick={() => setEditLayoutMode(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5" />
                Zakończ
              </button>
            </div>
          </div>
        )}

        {/* Thematic Sections Workspace (5 preset layouts + custom drag/arrow order) */}
        {(() => {
          const runnerHubSection = (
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
              onOpenImportActivities={() => setImportModalOpen(true)}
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
              onSaveProfile={handleSaveProfile}
              mobileMode={isMobileUi}
              widgetOrder={orderConfig.sportWidgets}
              editLayoutMode={editLayoutMode}
              onChangeWidgetOrder={(next) => updateOrderConfig((prev) => ({ ...prev, sportWidgets: next }))}
              trainingPlans={trainingPlans}
              onCreateTrainingPlan={handleCreateTrainingPlan}
              onTogglePlanWorkout={handleTogglePlanWorkout}
              onMovePlanWorkout={handleMovePlanWorkout}
              onShiftPlanStartDate={handleShiftPlanStartDate}
              onDeleteTrainingPlan={handleDeleteTrainingPlan}
            />
          );

          const weatherSection = weather ? (
            <WeatherSection
              weather={weather}
              iconMode={iconMode}
              splitTopMode={layoutMode === 'compact'}
              mobileMode={isMobileUi}
              mainOrder={orderConfig.weatherMainWidgets}
              telemetryOrder={orderConfig.weatherTelemetryWidgets}
              editLayoutMode={editLayoutMode}
              onChangeMainOrder={(next) => updateOrderConfig((prev) => ({ ...prev, weatherMainWidgets: next }))}
              onChangeTelemetryOrder={(next) =>
                updateOrderConfig((prev) => ({ ...prev, weatherTelemetryWidgets: next }))
              }
            />
          ) : (
            <section
              id="pogoda"
              className="meteo-card p-8 text-center text-sm text-[var(--text-secondary)]"
            >
              {loadingWeather
                ? 'Pobieranie aktualnej prognozy pogody...'
                : weatherError
                ? `Nie udało się pobrać pogody (${weatherError}). Spróbuj wyszukać miasto powyżej.`
                : 'Wpisz miasto lub użyj lokalizacji, aby załadować prognozę.'}
            </section>
          );

          const warningsSection = (
            <WarningsSection
              weather={weather}
              rsoState={resolvedRsoState}
              onRefreshRso={refreshRsoWarnings}
              stormTelemetry={stormTelemetry}
              activeWarningsCount={mobileAlertBadge.count}
              upcomingWarningsCount={mobileAlertBadge.upcomingCount}
              hasSevereWarning={mobileAlertBadge.severe}
              adminArea={adminArea}
              warningScope={warningScope}
              onChangeWarningScope={handleChangeWarningScope}
              verticalSidebar={false}
              mobileMode={isMobileUi}
              widgetOrder={orderConfig.warningsWidgets}
              editLayoutMode={editLayoutMode}
              onChangeWidgetOrder={(next) => updateOrderConfig((prev) => ({ ...prev, warningsWidgets: next }))}
            />
          );

          return (
            <div>
              {mobileTab === 'weather' && weatherSection}
              {mobileTab === 'sport' && runnerHubSection}
              {mobileTab === 'warnings' && warningsSection}
            </div>
          );
        })()}

        <footer className="mt-10 border-t border-[var(--border-subtle)] pt-5 text-center text-xs text-[var(--text-muted)]">
          MeteoRun · Dane pogodowe: {weather?.provider ? getActiveProviderLabel(weather.provider) : getActiveProviderLabel(weatherProvider)} ·
          Ostrzeżenia: RSO i IMGW-PIB · Wszystkie dane treningowe zapisywane są lokalnie w Twojej przeglądarce.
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

      <ActivityImportModal
        open={importModalOpen}
        runs={runs}
        shoes={shoes}
        onClose={() => setImportModalOpen(false)}
        onImport={handleImportActivities}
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
        layoutMode={layoutMode}
        surfaceStyle={surfaceStyle}
        mobileViewMode={mobileViewMode}
        startSection={startSection}
        textScale={textScale}
        bgAnim={bgAnim}
        weatherProvider={weatherProvider}
        weatherApiKey={weatherApiKey}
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
        onChangeIconMode={handleChangeIconMode}
        onChangeLayoutMode={handleChangeLayoutMode}
        onChangeSurfaceStyle={handleChangeSurfaceStyle}
        onChangeMobileViewMode={handleChangeMobileViewMode}
        onChangeStartSection={handleChangeStartSection}
        onChangeTextScale={handleChangeTextScale}
        onToggleBgAnim={handleToggleBgAnim}
        onChangeWeatherProvider={handleChangeWeatherProvider}
        onChangeWeatherApiKey={handleChangeWeatherApiKey}
        onExportData={handleExportData}
        onRequestImportData={handleRequestImportData}
        onOpenImportActivities={() => setImportModalOpen(true)}
        onRequestResetData={handleRequestResetData}
        storagePersisted={storagePersisted}
        storageEstimate={storageEstimate}
        onRequestStoragePersist={handleRequestStoragePersist}
        onOpenEditLayout={() => setEditLayoutMode(true)}
        onResetOrder={handleResetOrderConfig}
        onOpenOnboarding={() => setOnboardingOpen(true)}
        onNotify={notify}
      />

      <OnboardingWizard
        open={onboardingOpen}
        initialProfile={profile}
        initialTheme={theme}
        initialCity={localStorage.getItem('meteoLastCity') || weather?.location?.name || ''}
        locating={locating}
        onChangeTheme={handleChangeTheme}
        onUseGps={() => handleGetLocation(true)}
        onComplete={handleCompleteOnboarding}
        onSkipForLater={handleSkipOnboarding}
      />

      <OfflineIndicator mobileBottomOffset={isMobileUi} />

      {isMobileUi && (
        <MobileBottomNav
          activeTab={mobileTab}
          onSelectTab={handleSelectMobileTab}
          alertCount={mobileAlertBadge.count}
          hasSevereAlert={mobileAlertBadge.severe}
        />
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          className={`fixed left-1/2 z-50 -translate-x-1/2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-solid)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] shadow-lg ${
            isMobileUi ? 'bottom-20' : 'bottom-5'
          }`}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
