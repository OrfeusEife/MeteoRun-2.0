import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Download,
  Edit2,
  FileUp,
  LayoutGrid,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ICON_SET_OPTIONS,
  LAYOUT_OPTIONS,
  MOBILE_VIEW_OPTIONS,
  START_SECTION_OPTIONS,
  SURFACE_STYLE_OPTIONS,
  TEXT_SCALE_OPTIONS,
  THEMES,
} from '../constants/weather';
import type {
  BackupPayload,
  CustomHrZone,
  IconSetMode,
  LayoutMode,
  MobileViewMode,
  RunnerProfile,
  RunnerRecords,
  RunnerRun,
  RunnerShoe,
  StartSectionId,
  SurfaceStyle,
  TextScaleId,
  ThemeId,
} from '../types/meteo';
import { calculateDefaultHrZones } from '../utils/runnerMath';
import { PROVIDER_OPTIONS, WEATHER_API_SIGNUP_URL, type WeatherProviderId } from '../utils/weatherProviders';
import { WeatherIcon } from './WeatherIcon';

export type SettingsTab = 'profile' | 'records' | 'gear' | 'appearance' | 'pogoda' | 'data';

interface SettingsDrawerProps {
  open: boolean;
  activeTab: SettingsTab;
  onChangeTab: (tab: SettingsTab) => void;
  onClose: () => void;
  profile: RunnerProfile;
  records: RunnerRecords;
  shoes: RunnerShoe[];
  runs: RunnerRun[];
  theme: ThemeId;
  iconMode: IconSetMode;
  layoutMode: LayoutMode;
  surfaceStyle: SurfaceStyle;
  mobileViewMode: MobileViewMode;
  startSection: StartSectionId;
  textScale: TextScaleId;
  bgAnim: boolean;
  weatherProvider: WeatherProviderId;
  weatherApiKey: string;
  onSaveProfile: (p: RunnerProfile) => void;
  onSaveRecords: (r: RunnerRecords) => void;
  onOpenAddShoe: () => void;
  onOpenEditShoe: (shoe: RunnerShoe) => void;
  onToggleShoeRetire: (id: string) => void;
  onRequestDeleteShoe: (id: string) => void;
  onChangeTheme: (t: ThemeId) => void;
  onChangeIconMode: (mode: IconSetMode) => void;
  onChangeLayoutMode: (layout: LayoutMode) => void;
  onChangeSurfaceStyle: (style: SurfaceStyle) => void;
  onChangeMobileViewMode: (mode: MobileViewMode) => void;
  onChangeStartSection: (section: StartSectionId) => void;
  onChangeTextScale: (scale: TextScaleId) => void;
  onToggleBgAnim: () => void;
  onChangeWeatherProvider: (id: WeatherProviderId) => void;
  onChangeWeatherApiKey: (key: string) => void;
  onExportData: () => void;
  onRequestImportData: (payload: BackupPayload) => void;
  onOpenImportActivities: () => void;
  onRequestResetData: () => void;
  storagePersisted?: boolean | null;
  storageEstimate?: { usageMb: number; quotaMb: number } | null;
  onRequestStoragePersist?: () => void;
  onOpenEditLayout?: () => void;
  onResetOrder?: () => void;
  onOpenOnboarding?: () => void;
  onNotify: (msg: string) => void;
}

const inputCls =
  'w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none';
const labelCls = 'mb-1 block text-xs font-semibold text-[var(--text-secondary)]';

export function SettingsDrawer({
  open,
  activeTab,
  onChangeTab,
  onClose,
  profile,
  records,
  shoes,
  runs,
  theme,
  iconMode,
  layoutMode,
  surfaceStyle,
  mobileViewMode,
  startSection,
  textScale,
  bgAnim,
  weatherProvider,
  weatherApiKey,
  onSaveProfile,
  onSaveRecords,
  onOpenAddShoe,
  onOpenEditShoe,
  onToggleShoeRetire,
  onRequestDeleteShoe,
  onChangeTheme,
  onChangeIconMode,
  onChangeLayoutMode,
  onChangeSurfaceStyle,
  onChangeMobileViewMode,
  onChangeStartSection,
  onChangeTextScale,
  onToggleBgAnim,
  onChangeWeatherProvider,
  onChangeWeatherApiKey,
  onExportData,
  onRequestImportData,
  onOpenImportActivities,
  onRequestResetData,
  storagePersisted,
  storageEstimate,
  onRequestStoragePersist,
  onOpenEditLayout,
  onResetOrder,
  onOpenOnboarding,
  onNotify,
}: SettingsDrawerProps) {
  const [formProfile, setFormProfile] = useState<RunnerProfile>(profile);
  const [weightStr, setWeightStr] = useState(String(profile.weight ?? 75));
  const [heightStr, setHeightStr] = useState(String(profile.height ?? 180));
  const [hrRestStr, setHrRestStr] = useState(String(profile.hrRest ?? 55));
  const [hrMaxStr, setHrMaxStr] = useState(String(profile.hrMax ?? 185));
  const [customZoneStrs, setCustomZoneStrs] = useState<{ id: CustomHrZone['id']; hrMin: string; hrMax: string }[] | null>(
    () =>
      profile.customHrZones?.length === 5
        ? profile.customHrZones.map((z) => ({ id: z.id, hrMin: String(z.hrMin), hrMax: String(z.hrMax) }))
        : null
  );
  const [formRecords, setFormRecords] = useState<RunnerRecords>(records);
  const [savedFlag, setSavedFlag] = useState<'profile' | 'records' | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFormProfile(profile);
    setWeightStr(String(profile.weight ?? 75));
    setHeightStr(String(profile.height ?? 180));
    setHrRestStr(String(profile.hrRest ?? 55));
    setHrMaxStr(String(profile.hrMax ?? 185));
    setCustomZoneStrs(
      profile.customHrZones?.length === 5
        ? profile.customHrZones.map((z) => ({ id: z.id, hrMin: String(z.hrMin), hrMax: String(z.hrMax) }))
        : null
    );
  }, [profile]);

  useEffect(() => {
    setFormRecords(records);
  }, [records]);

  const [weatherApiKeyStr, setWeatherApiKeyStr] = useState(weatherApiKey);
  useEffect(() => {
    setWeatherApiKeyStr(weatherApiKey);
  }, [weatherApiKey]);

  if (!open) return null;

  const getShoeMileage = (s: RunnerShoe) =>
    (Number(s.initialKm) || 0) +
    runs.filter((r) => r.shoeId === s.id).reduce((acc, r) => acc + (Number(r.km) || 0), 0);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      if (!parsed || parsed.app !== 'MeteoRun' || !parsed.data) {
        onNotify('To nie jest prawidłowy plik kopii zapasowej MeteoRun.');
        return;
      }
      onRequestImportData(parsed);
    } catch {
      onNotify('Wybrany plik nie jest prawidłowym formatem JSON.');
    } finally {
      e.target.value = '';
    }
  };

  const tabs: { id: SettingsTab; label: string }[] = [
    { id: 'profile', label: 'Profil' },
    { id: 'records', label: 'PB' },
    { id: 'gear', label: 'Sprzęt' },
    { id: 'appearance', label: 'Wygląd' },
    { id: 'pogoda', label: 'Pogoda' },
    { id: 'data', label: 'Dane' },
  ];

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/45 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Ustawienia"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-primary)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <h2 className="text-lg font-bold text-[var(--text-primary)]">Ustawienia</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij ustawienia"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-6 gap-1 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] p-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTab(t.id)}
              className={`rounded-lg py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === t.id
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="thin-scroll flex-1 overflow-y-auto p-5">
          {activeTab === 'profile' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsedWeight = parseFloat(weightStr.replace(',', '.'));
                const parsedHeight = parseFloat(heightStr.replace(',', '.'));
                const parsedHrRest = parseInt(hrRestStr, 10);
                const parsedHrMax = parseInt(hrMaxStr, 10);
                const safeWeight = Number.isFinite(parsedWeight) ? Math.max(35, Math.min(200, parsedWeight)) : 75;
                const safeHeight = Number.isFinite(parsedHeight) ? Math.max(120, Math.min(230, parsedHeight)) : 180;
                const safeHrRest = Number.isFinite(parsedHrRest) ? Math.max(30, Math.min(110, parsedHrRest)) : 55;
                const safeHrMax = Number.isFinite(parsedHrMax) ? Math.max(120, Math.min(230, parsedHrMax)) : 185;
                const defaultZones = calculateDefaultHrZones(safeHrRest, safeHrMax);
                const safeZones = customZoneStrs
                  ? customZoneStrs.map((z, idx) => {
                      const fallback = defaultZones[idx];
                      const minNum = parseInt(z.hrMin, 10);
                      const maxNum = parseInt(z.hrMax, 10);
                      return {
                        id: z.id,
                        hrMin: Number.isFinite(minNum) ? Math.max(40, Math.min(230, minNum)) : fallback.hrMin,
                        hrMax: Number.isFinite(maxNum) ? Math.max(40, Math.min(235, maxNum)) : fallback.hrMax,
                      };
                    })
                  : undefined;

                setWeightStr(String(safeWeight));
                setHeightStr(String(safeHeight));
                setHrRestStr(String(safeHrRest));
                setHrMaxStr(String(safeHrMax));
                if (safeZones) {
                  setCustomZoneStrs(safeZones.map((z) => ({ id: z.id, hrMin: String(z.hrMin), hrMax: String(z.hrMax) })));
                }

                onSaveProfile({
                  ...formProfile,
                  weight: safeWeight,
                  height: safeHeight,
                  hrRest: safeHrRest,
                  hrMax: safeHrMax,
                  easyPace: formProfile.easyPace.trim() || '05:30',
                  customHrZones: safeZones,
                });
                setSavedFlag('profile');
                setTimeout(() => setSavedFlag(null), 1400);
              }}
              className="flex flex-col gap-3"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Imię</label>
                  <input
                    type="text"
                    value={formProfile.name}
                    onChange={(e) => setFormProfile({ ...formProfile, name: e.target.value })}
                    placeholder="Np. Tomek"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Płeć</label>
                  <select
                    value={formProfile.gender}
                    onChange={(e) => setFormProfile({ ...formProfile, gender: e.target.value as 'M' | 'K' })}
                    className={inputCls}
                  >
                    <option value="M">Mężczyzna</option>
                    <option value="K">Kobieta</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Waga (kg)</label>
                  <input
                    type="number"
                    min={35}
                    max={200}
                    step="0.5"
                    placeholder="75"
                    value={weightStr}
                    onChange={(e) => setWeightStr(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Wzrost (cm)</label>
                  <input
                    type="number"
                    min={120}
                    max={230}
                    placeholder="180"
                    value={heightStr}
                    onChange={(e) => setHeightStr(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Tętno spoczynkowe</label>
                  <input
                    type="number"
                    min={30}
                    max={110}
                    placeholder="55"
                    value={hrRestStr}
                    onChange={(e) => setHrRestStr(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Tętno maksymalne</label>
                  <input
                    type="number"
                    min={120}
                    max={230}
                    placeholder="185"
                    value={hrMaxStr}
                    onChange={(e) => setHrMaxStr(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Twoje tempo EASY (min/km)</label>
                <input
                  type="text"
                  maxLength={5}
                  value={formProfile.easyPace}
                  onChange={(e) => setFormProfile({ ...formProfile, easyPace: e.target.value })}
                  placeholder="05:30"
                  className={inputCls}
                />
              </div>

              {/* Manual HR Zones Z1-Z5 */}
              <div className="mt-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">Strefy tętna Z1–Z5 (bpm)</div>
                    <div className="text-xs text-[var(--text-muted)]">
                      {customZoneStrs?.length === 5
                        ? 'Tryb ręczny (własne progi)'
                        : 'Automatycznie wg wzoru Karvonena'}
                    </div>
                  </div>
                  {customZoneStrs?.length === 5 ? (
                    <button
                      type="button"
                      onClick={() => setCustomZoneStrs(null)}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2 py-1 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] whitespace-nowrap"
                    >
                      Przywróć Karvonen
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const r = parseInt(hrRestStr, 10) || formProfile.hrRest;
                        const m = parseInt(hrMaxStr, 10) || formProfile.hrMax;
                        const defs = calculateDefaultHrZones(r, m);
                        setCustomZoneStrs(defs.map((z) => ({ id: z.id, hrMin: String(z.hrMin), hrMax: String(z.hrMax) })));
                      }}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2 py-1 text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)] whitespace-nowrap"
                    >
                      Edytuj ręcznie
                    </button>
                  )}
                </div>

                {(() => {
                  const r = parseInt(hrRestStr, 10) || formProfile.hrRest;
                  const m = parseInt(hrMaxStr, 10) || formProfile.hrMax;
                  const isManual = customZoneStrs?.length === 5;
                  const zonesToShow = isManual
                    ? customZoneStrs
                    : calculateDefaultHrZones(r, m).map((z) => ({
                        id: z.id,
                        hrMin: String(z.hrMin),
                        hrMax: String(z.hrMax),
                      }));
                  const zoneNames = ['Regeneracja', 'Baza (Easy)', 'Tempo / II zak.', 'Próg (LT)', 'VO2max'];

                  return (
                    <div className="flex flex-col gap-1.5">
                      {zonesToShow.map((z, idx) => (
                        <div key={z.id} className="grid grid-cols-[34px_1fr_72px_14px_72px] items-center gap-1.5 text-xs">
                          <span className="font-mono-num font-bold text-[var(--accent)]">{z.id}</span>
                          <span className="truncate text-xs text-[var(--text-secondary)]">{zoneNames[idx]}</span>
                          <input
                            type="number"
                            min={40}
                            max={230}
                            value={z.hrMin}
                            disabled={!isManual}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setCustomZoneStrs((prev) =>
                                prev ? prev.map((item, i) => (i === idx ? { ...item, hrMin: nextVal } : item)) : prev
                              );
                            }}
                            aria-label={`${z.id} minimum bpm`}
                            className="font-mono-num rounded-md border border-[var(--border-strong)] bg-[var(--surface-solid)] px-2 py-1 text-center text-xs text-[var(--text-primary)] disabled:opacity-65"
                          />
                          <span className="text-center text-[var(--text-muted)]">–</span>
                          <input
                            type="number"
                            min={40}
                            max={235}
                            value={z.hrMax}
                            disabled={!isManual}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setCustomZoneStrs((prev) =>
                                prev ? prev.map((item, i) => (i === idx ? { ...item, hrMax: nextVal } : item)) : prev
                              );
                            }}
                            aria-label={`${z.id} maksimum bpm`}
                            className="font-mono-num rounded-md border border-[var(--border-strong)] bg-[var(--surface-solid)] px-2 py-1 text-center text-xs text-[var(--text-primary)] disabled:opacity-65"
                          />
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>

              <button
                type="submit"
                className="mt-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
              >
                {savedFlag === 'profile' ? 'Zapisano!' : 'Zapisz profil'}
              </button>

              {onOpenOnboarding && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenOnboarding();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Uruchom kreator startowy
                </button>
              )}
            </form>
          )}

          {activeTab === 'records' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSaveRecords(formRecords);
                setSavedFlag('records');
                setTimeout(() => setSavedFlag(null), 1400);
              }}
              className="flex flex-col gap-3"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>1 km (mm:ss)</label>
                  <input
                    type="text"
                    value={formRecords.d1k}
                    onChange={(e) => setFormRecords({ ...formRecords, d1k: e.target.value })}
                    placeholder="03:30"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>3 km (mm:ss)</label>
                  <input
                    type="text"
                    value={formRecords.d3k}
                    onChange={(e) => setFormRecords({ ...formRecords, d3k: e.target.value })}
                    placeholder="12:30"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>5 km (mm:ss)</label>
                  <input
                    type="text"
                    value={formRecords.d5k}
                    onChange={(e) => setFormRecords({ ...formRecords, d5k: e.target.value })}
                    placeholder="21:30"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>10 km (mm:ss)</label>
                  <input
                    type="text"
                    value={formRecords.d10k}
                    onChange={(e) => setFormRecords({ ...formRecords, d10k: e.target.value })}
                    placeholder="45:00"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Półmaraton (g:mm:ss)</label>
                  <input
                    type="text"
                    value={formRecords.d21k}
                    onChange={(e) => setFormRecords({ ...formRecords, d21k: e.target.value })}
                    placeholder="01:42:00"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Maraton (g:mm:ss)</label>
                  <input
                    type="text"
                    value={formRecords.d42k}
                    onChange={(e) => setFormRecords({ ...formRecords, d42k: e.target.value })}
                    placeholder="03:35:00"
                    className={inputCls}
                  />
                </div>
              </div>

              <button
                type="submit"
                className="mt-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
              >
                {savedFlag === 'records' ? 'Zapisano!' : 'Zapisz rekordy'}
              </button>
            </form>
          )}

          {activeTab === 'gear' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[var(--text-primary)]">Twoje buty biegowe</span>
                <button
                  type="button"
                  onClick={onOpenAddShoe}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Dodaj parę
                </button>
              </div>

              {shoes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-6 text-center text-xs text-[var(--text-muted)]">
                  Brak dodanych butów.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {shoes.map((s) => {
                    const km = getShoeMileage(s);
                    return (
                      <div
                        key={s.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2.5 text-xs ${
                          s.retired ? 'border-dashed opacity-75' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-[var(--text-primary)]">
                            {s.name} {s.retired && <span className="text-[var(--text-muted)]">(Wycofane)</span>}
                          </div>
                          <div className="font-mono-num mt-0.5 text-[var(--text-muted)]">
                            {s.surface} · <strong className="text-[var(--text-primary)]">{km.toFixed(1)}</strong> /{' '}
                            {s.maxKm} km
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenEditShoe(s)}
                            aria-label="Edytuj buty"
                            className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-solid)] hover:text-[var(--text-primary)]"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleShoeRetire(s.id)}
                            aria-label={s.retired ? 'Przywróć buty' : 'Wycofaj buty'}
                            className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-solid)] hover:text-[var(--text-primary)]"
                          >
                            {s.retired ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDeleteShoe(s.id)}
                            aria-label="Usuń buty"
                            className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="flex flex-col gap-5">
              {/* Text Size */}
              <div>
                <div className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">Rozmiar tekstu</div>
                <div className="grid grid-cols-3 gap-2">
                  {TEXT_SCALE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeTextScale(opt.value)}
                      className={`flex flex-col rounded-xl border p-2.5 text-left transition-colors ${
                        textScale === opt.value
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span className="text-xs font-bold">{opt.label}</span>
                      <span className="mt-0.5 text-xs text-[var(--text-muted)]">{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Surface Style */}
              <div>
                <div className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">Styl interfejsu</div>
                <div className="grid grid-cols-2 gap-2">
                  {SURFACE_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeSurfaceStyle(opt.value)}
                      className={`flex flex-col rounded-xl border p-3 text-left transition-colors ${
                        surfaceStyle === opt.value
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{opt.label}</span>
                        {opt.swatch && (
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-5 shrink-0 rounded-xs border border-black/10 dark:border-white/15"
                            style={{ backgroundColor: opt.swatch }}
                          />
                        )}
                      </span>
                      <span className="mt-1 text-xs leading-snug text-[var(--text-muted)]">{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Mobile App View Mode */}
              <div>
                <div className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                  Styl i układ mobilny
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {MOBILE_VIEW_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeMobileViewMode(opt.value)}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                        mobileViewMode === opt.value
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold">{opt.label}</div>
                        <div className="mt-0.5 text-xs text-[var(--text-muted)]">{opt.desc}</div>
                      </div>
                      {mobileViewMode === opt.value && <span className="shrink-0 text-xs font-semibold">Aktywny</span>}
                    </button>
                  ))}
                </div>
              </div>

              {/* Start Section */}
              <div>
                <div className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                  Sekcja startowa po uruchomieniu
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {START_SECTION_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeStartSection(opt.value)}
                      className={`flex flex-col rounded-xl border p-3 text-left transition-colors ${
                        startSection === opt.value
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span className="text-xs font-bold">{opt.label}</span>
                      <span className="mt-0.5 text-xs leading-snug text-[var(--text-muted)]">{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Dashboard Layout */}
              <div>
                <div className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">Układ panelu strony</div>
                <div className="grid grid-cols-1 gap-1.5">
                  {LAYOUT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeLayoutMode(opt.value)}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                        layoutMode === opt.value
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold">{opt.label}</div>
                        <div className="mt-0.5 text-xs text-[var(--text-muted)]">{opt.desc}</div>
                      </div>
                      {layoutMode === opt.value && <span className="shrink-0 text-xs font-semibold">Aktywny</span>}
                    </button>
                  ))}
                </div>

                {(onOpenEditLayout || onResetOrder) && (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {onOpenEditLayout && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenEditLayout();
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)] whitespace-nowrap"
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                        Przestawiaj sekcje i widgety
                      </button>
                    )}
                    {onResetOrder && (
                      <button
                        type="button"
                        onClick={onResetOrder}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Domyślna kolejność
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Weather Icon Packs */}
              <div>
                <div className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                  Zestaw ikon pogody (GitHub i lokalne)
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {ICON_SET_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeIconMode(opt.value)}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                        iconMode === opt.value
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <WeatherIcon
                          code={1003}
                          isDay={true}
                          cdnUrl="https://cdn.weatherapi.com/weather/64x64/day/116.png"
                          text={opt.label}
                          mode={opt.value}
                          size={32}
                          className="shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold">{opt.label}</div>
                          <div className="truncate text-xs text-[var(--text-muted)]">{opt.desc}</div>
                        </div>
                      </div>
                      {iconMode === opt.value && <span className="shrink-0 text-xs font-semibold">Aktywny</span>}
                    </button>
                  ))}
                </div>
              </div>

              {/* Background Animations */}
              <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2.5">
                <span className="text-xs font-semibold text-[var(--text-primary)]">Animacje atmosfery w tle</span>
                <button
                  type="button"
                  onClick={onToggleBgAnim}
                  className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-3 py-1 text-xs font-semibold text-[var(--accent)]"
                >
                  {bgAnim ? 'Włączone' : 'Wyłączone'}
                </button>
              </div>

              {/* Themes */}
              <div>
                <div className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">Wybierz motyw</div>
                <div className="grid grid-cols-1 gap-1.5">
                  {THEMES.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => onChangeTheme(t.value)}
                      className={`flex items-center justify-between rounded-xl border px-3.5 py-2 text-left text-sm transition-colors ${
                        theme === t.value
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span aria-hidden="true">{t.emoji}</span>
                        <span>{t.name}</span>
                      </span>
                      {theme === t.value && <span className="text-xs">Aktywny</span>}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'pogoda' && (
            <div className="flex flex-col gap-5">
              {/* Weather Provider */}
              <div>
                <div className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">Dostawca prognozy</div>
                <div className="grid grid-cols-1 gap-1.5">
                  {PROVIDER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeWeatherProvider(opt.id)}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                        weatherProvider === opt.id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold">{opt.label}</div>
                        <div className="mt-0.5 text-xs leading-snug text-[var(--text-muted)]">{opt.desc}</div>
                      </div>
                      {weatherProvider === opt.id && (
                        <span className="shrink-0 text-xs font-semibold">Aktywny</span>
                      )}
                    </button>
                  ))}
                </div>
                {weatherProvider === 'weatherapi' && !weatherApiKey.trim() && (
                  <p className="mt-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
                    Wybrano WeatherAPI, ale klucz nie jest zapisany — dopóki go nie dodasz poniżej, prognoza pobierze się
                    z zapasowych dostawców.
                  </p>
                )}
              </div>

              {/* WeatherAPI key */}
              <div>
                <div className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                  Klucz WeatherAPI (opcjonalny)
                </div>
                <p className="mb-2 text-xs leading-snug text-[var(--text-muted)]">
                  Darmowy klucz zbierzesz na{' '}
                  <a
                    href={WEATHER_API_SIGNUP_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-[var(--accent)] underline"
                  >
                    weatherapi.com
                  </a>
                  . Aplikacja nie ma już własnego klucza — Twój zapisujemy tylko w tej przeglądarce (localStorage) i
                  wysyłamy wyłącznie do api.weatherapi.com.
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={weatherApiKeyStr}
                    onChange={(e) => setWeatherApiKeyStr(e.target.value)}
                    placeholder="Wklej swój klucz API…"
                    className={`${inputCls} flex-1`}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    onClick={() => onChangeWeatherApiKey(weatherApiKeyStr.trim())}
                    className="shrink-0 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90"
                  >
                    Zapisz
                  </button>
                </div>
                {weatherApiKey && (
                  <button
                    type="button"
                    onClick={() => {
                      setWeatherApiKeyStr('');
                      onChangeWeatherApiKey('');
                    }}
                    className="mt-2 self-start text-xs font-semibold text-[var(--text-muted)] underline transition-colors hover:text-[var(--text-primary)]"
                  >
                    Usuń zapisany klucz
                  </button>
                )}
              </div>

              {/* Info */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 text-xs leading-snug text-[var(--text-muted)]">
                Open-Meteo, yr.no, wttr.in i Bright Sky działają bez klucza — przeglądarka pobiera je wprost z ich API.
                7Timer! oraz ostrzeżenia RSO/IMGW przechodzą przez Workera MeteoRun; po zmianach w jego kodie wdróż go
                ponownie (<code>cd worker && npx wrangler deploy</code>). Tryb Auto próbuje dostawców po kolei i zostaje
                przy pierwszym, który odpowie.
              </div>
            </div>
          )}

          {activeTab === 'data' && (
            <div className="flex flex-col gap-5">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                    <ShieldCheck
                      className={`h-4 w-4 ${
                        storagePersisted ? 'text-emerald-500' : 'text-[var(--accent)]'
                      }`}
                    />
                    Ochrona pamięci przeglądarki
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                      storagePersisted === true
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : storagePersisted === false
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'bg-[var(--surface-solid)] text-[var(--text-muted)]'
                    }`}
                  >
                    {storagePersisted === true
                      ? 'Aktywna (persist)'
                      : storagePersisted === false
                      ? 'Standardowa'
                      : 'Brak API'}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {storagePersisted === true
                    ? 'Przeglądarka oznaczyła pamięć aplikacji jako trwałą — chroni to dziennik i plany treningowe przed automatycznym czyszczeniem przy braku miejsca na dysku. Ręczne wyczyszczenie danych witryny nadal usuwa localStorage, dlatego warto okresowo eksportować kopię.'
                    : 'Mechanizm storage.persist() ogranicza ryzyko automatycznego usunięcia danych przez przeglądarkę. Ręczne wyczyszczenie danych witryny nadal kasuje dane lokalne, dlatego rób okresowo kopię zapasową JSON.'}
                </p>
                {storageEstimate && (
                  <div className="font-mono-num mt-2 text-xs text-[var(--text-muted)]">
                    Zajęte: {storageEstimate.usageMb} MB · Przydział: {storageEstimate.quotaMb} MB
                  </div>
                )}
                {storagePersisted === false && onRequestStoragePersist && (
                  <button
                    type="button"
                    onClick={onRequestStoragePersist}
                    className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                  >
                    <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
                    Włącz ochronę pamięci (storage.persist)
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
                <div className="text-sm font-bold text-[var(--text-primary)]">Eksportuj dane</div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Zapisz wszystkie dane (profil, biegi, plany treningowe, buty, zawody, rekordy, notatkę, ustawienia) do
                  pliku JSON, aby przenieść je na inne urządzenie lub zabezpieczyć przed wyczyszczeniem przeglądarki.
                </p>
                <button
                  type="button"
                  onClick={onExportData}
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
                >
                  <Download className="h-4 w-4" />
                  Eksportuj do pliku (.json)
                </button>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
                <div className="text-sm font-bold text-[var(--text-primary)]">Importuj treningi z plików</div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Wgraj pliki <strong>.gpx, .tcx, .fit</strong> lub <strong>.csv</strong> z zegarków Garmin, Suunto
                  albo eksportu Strava. Dodaje nowe biegi bez nadpisywania historii.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenImportActivities();
                  }}
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  <FileUp className="h-4 w-4 text-[var(--accent)]" />
                  Importuj GPX / TCX / FIT / CSV
                </button>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
                <div className="text-sm font-bold text-[var(--text-primary)]">Importuj dane</div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Wgraj plik z kopią zapasową. <strong className="text-red-600 dark:text-red-400">Import zastąpi obecne dane.</strong>
                </p>
                <label className="relative mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]">
                  <Upload className="h-4 w-4" />
                  <span>Wybierz plik do importu</span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="rounded-xl border border-red-500/30 bg-red-500/8 p-4">
                <div className="text-sm font-bold text-red-600 dark:text-red-400">Strefa niebezpieczna</div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Usuwa wszystkie dane z tej przeglądarki (profil, biegi, plany treningowe, buty, zawody, rekordy,
                  notatkę, cache tłumaczeń). Operacja jest nieodwracalna.
                </p>
                <button
                  type="button"
                  onClick={onRequestResetData}
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
                >
                  <Trash2 className="h-4 w-4" />
                  Resetuj wszystkie dane
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
