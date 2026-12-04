import { useEffect, useRef, useState } from 'react';
import { Archive, Download, Edit2, Plus, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { THEMES } from '../constants/weather';
import type {
  BackupPayload,
  IconSetMode,
  RunnerProfile,
  RunnerRecords,
  RunnerRun,
  RunnerShoe,
  ThemeId,
} from '../types/meteo';

export type SettingsTab = 'profile' | 'records' | 'gear' | 'appearance' | 'data';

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
  bgAnim: boolean;
  onSaveProfile: (p: RunnerProfile) => void;
  onSaveRecords: (r: RunnerRecords) => void;
  onOpenAddShoe: () => void;
  onOpenEditShoe: (shoe: RunnerShoe) => void;
  onToggleShoeRetire: (id: string) => void;
  onRequestDeleteShoe: (id: string) => void;
  onChangeTheme: (t: ThemeId) => void;
  onToggleIconMode: () => void;
  onToggleBgAnim: () => void;
  onExportData: () => void;
  onRequestImportData: (payload: BackupPayload) => void;
  onRequestResetData: () => void;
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
  bgAnim,
  onSaveProfile,
  onSaveRecords,
  onOpenAddShoe,
  onOpenEditShoe,
  onToggleShoeRetire,
  onRequestDeleteShoe,
  onChangeTheme,
  onToggleIconMode,
  onToggleBgAnim,
  onExportData,
  onRequestImportData,
  onRequestResetData,
  onNotify,
}: SettingsDrawerProps) {
  const [formProfile, setFormProfile] = useState<RunnerProfile>(profile);
  const [formRecords, setFormRecords] = useState<RunnerRecords>(records);
  const [savedFlag, setSavedFlag] = useState<'profile' | 'records' | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFormProfile(profile);
  }, [profile]);

  useEffect(() => {
    setFormRecords(records);
  }, [records]);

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
        <div className="grid grid-cols-5 gap-1 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] p-2">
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
                onSaveProfile(formProfile);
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
                    value={formProfile.weight}
                    onChange={(e) => setFormProfile({ ...formProfile, weight: parseFloat(e.target.value) || 75 })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Wzrost (cm)</label>
                  <input
                    type="number"
                    value={formProfile.height}
                    onChange={(e) => setFormProfile({ ...formProfile, height: parseFloat(e.target.value) || 180 })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Tętno spoczynkowe</label>
                  <input
                    type="number"
                    value={formProfile.hrRest}
                    onChange={(e) => setFormProfile({ ...formProfile, hrRest: parseInt(e.target.value, 10) || 55 })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Tętno maksymalne</label>
                  <input
                    type="number"
                    value={formProfile.hrMax}
                    onChange={(e) => setFormProfile({ ...formProfile, hrMax: parseInt(e.target.value, 10) || 185 })}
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

              <button
                type="submit"
                className="mt-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
              >
                {savedFlag === 'profile' ? 'Zapisano!' : 'Zapisz profil'}
              </button>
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
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2.5">
                <span className="text-sm font-medium text-[var(--text-primary)]">Zestaw ikon pogody</span>
                <button
                  type="button"
                  onClick={onToggleIconMode}
                  className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-3 py-1 text-xs font-semibold text-[var(--accent)]"
                >
                  {iconMode === 'local' ? 'Animowane (SVG)' : 'Statyczne (API)'}
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2.5">
                <span className="text-sm font-medium text-[var(--text-primary)]">Animacje atmosfery w tle</span>
                <button
                  type="button"
                  onClick={onToggleBgAnim}
                  className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-3 py-1 text-xs font-semibold text-[var(--accent)]"
                >
                  {bgAnim ? 'Włączone' : 'Wyłączone'}
                </button>
              </div>

              <div>
                <div className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">Wybierz motyw (25)</div>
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

          {activeTab === 'data' && (
            <div className="flex flex-col gap-5">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
                <div className="text-sm font-bold text-[var(--text-primary)]">Eksportuj dane</div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Zapisz wszystkie dane (profil, biegi, buty, zawody, rekordy, notatkę, ustawienia) do pliku JSON, aby
                  przenieść je na inne urządzenie.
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
                <div className="text-sm font-bold text-[var(--text-primary)]">Importuj dane</div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Wgraj plik z kopią zapasową. <strong className="text-red-600 dark:text-red-400">Import zastąpi obecne dane.</strong>
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  <Upload className="h-4 w-4" />
                  Wybierz plik do importu
                </button>
              </div>

              <div className="rounded-xl border border-red-500/30 bg-red-500/8 p-4">
                <div className="text-sm font-bold text-red-600 dark:text-red-400">Strefa niebezpieczna</div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Usuwa wszystkie dane z tej przeglądarki (profil, biegi, buty, zawody, rekordy, notatkę, cache
                  tłumaczeń). Operacja jest nieodwracalna.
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
