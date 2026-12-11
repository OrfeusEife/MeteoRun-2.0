import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Footprints,
  HeartPulse,
  Loader2,
  MapPin,
  Palette,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { THEMES } from '../constants/weather';
import type { RunnerProfile, RunnerShoe, ThemeId } from '../types/meteo';

interface OnboardingWizardProps {
  open: boolean;
  initialProfile: RunnerProfile;
  initialTheme: ThemeId;
  initialCity: string;
  locating: boolean;
  onChangeTheme: (theme: ThemeId) => void;
  onUseGps: () => void;
  onComplete: (payload: {
    profile: RunnerProfile;
    city?: string;
    theme: ThemeId;
    newShoe?: Omit<RunnerShoe, 'id'> | null;
  }) => void;
  onSkipForLater: () => void;
}

const TOTAL_STEPS = 4;

const inputCls =
  'w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none';
const labelCls = 'mb-1 block text-xs font-semibold text-[var(--text-secondary)]';

export function OnboardingWizard({
  open,
  initialProfile,
  initialTheme,
  initialCity,
  locating,
  onChangeTheme,
  onUseGps,
  onComplete,
  onSkipForLater,
}: OnboardingWizardProps) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState(initialProfile.name);
  const [gender, setGender] = useState<'M' | 'K'>(initialProfile.gender);
  const [weightStr, setWeightStr] = useState(String(initialProfile.weight ?? ''));
  const [heightStr, setHeightStr] = useState(String(initialProfile.height ?? ''));
  const [hrRestStr, setHrRestStr] = useState(String(initialProfile.hrRest ?? ''));
  const [hrMaxStr, setHrMaxStr] = useState(String(initialProfile.hrMax ?? ''));
  const [easyPace, setEasyPace] = useState(initialProfile.easyPace || '05:30');
  const [city, setCity] = useState(initialCity);
  const [selectedTheme, setSelectedTheme] = useState<ThemeId>(initialTheme);
  const [ageInput, setAgeInput] = useState('');
  const [addShoe, setAddShoe] = useState(false);
  const [shoeName, setShoeName] = useState('');
  const [shoeSurface, setShoeSurface] = useState<RunnerShoe['surface']>('Asfalt');
  const [shoeMaxKmStr, setShoeMaxKmStr] = useState('800');
  const [shoeInitialKmStr, setShoeInitialKmStr] = useState('0');

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setName(initialProfile.name || '');
    setGender(initialProfile.gender || 'M');
    setWeightStr(String(initialProfile.weight ?? 75));
    setHeightStr(String(initialProfile.height ?? 180));
    setHrRestStr(String(initialProfile.hrRest ?? 55));
    setHrMaxStr(String(initialProfile.hrMax ?? 185));
    setEasyPace(initialProfile.easyPace || '05:30');
    setCity(initialCity);
    setSelectedTheme(initialTheme);
    setAgeInput('');
    setAddShoe(false);
    setShoeName('');
    setShoeSurface('Asfalt');
    setShoeMaxKmStr('800');
    setShoeInitialKmStr('0');
  }, [open, initialProfile, initialCity, initialTheme]);

  if (!open) return null;

  const handleApplyAgeHrMax = () => {
    const age = parseInt(ageInput, 10);
    if (!Number.isFinite(age) || age < 12 || age > 95) return;
    const estHrMax = Math.round(208 - 0.7 * age);
    setHrMaxStr(String(estHrMax));
  };

  const handleFinish = () => {
    const trimmedShoe = shoeName.trim();
    const parsedInitialKm = parseFloat(shoeInitialKmStr.replace(',', '.'));
    const parsedMaxKm = parseFloat(shoeMaxKmStr.replace(',', '.'));
    const newShoe: Omit<RunnerShoe, 'id'> | null =
      addShoe && trimmedShoe
        ? {
            name: trimmedShoe,
            surface: shoeSurface,
            initialKm: Number.isFinite(parsedInitialKm) && parsedInitialKm >= 0 ? parsedInitialKm : 0,
            maxKm: Number.isFinite(parsedMaxKm) && parsedMaxKm >= 100 ? Math.round(parsedMaxKm) : 800,
            retired: false,
          }
        : null;

    const parsedWeight = parseFloat(weightStr.replace(',', '.'));
    const parsedHeight = parseFloat(heightStr.replace(',', '.'));
    const parsedHrRest = parseInt(hrRestStr, 10);
    const parsedHrMax = parseInt(hrMaxStr, 10);

    onComplete({
      profile: {
        ...initialProfile,
        name: name.trim(),
        gender,
        weight: Number.isFinite(parsedWeight) ? Math.max(35, Math.min(200, parsedWeight)) : 75,
        height: Number.isFinite(parsedHeight) ? Math.max(120, Math.min(230, parsedHeight)) : 180,
        hrRest: Number.isFinite(parsedHrRest) ? Math.max(30, Math.min(110, parsedHrRest)) : 55,
        hrMax: Number.isFinite(parsedHrMax) ? Math.max(120, Math.min(230, parsedHrMax)) : 185,
        easyPace: easyPace.trim() || '05:30',
      },
      city: city.trim() || undefined,
      theme: selectedTheme,
      newShoe,
    });
  };

  const stepTitles = [
    'Witaj w MeteoRun',
    'Twoje parametry',
    'Tętno i tempo Easy',
    'Motyw i obuwie',
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Kreator powitalny MeteoRun"
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-primary)] shadow-2xl">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
                Krok {step + 1} z {TOTAL_STEPS}
              </div>
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                {stepTitles[step]}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSkipForLater}
              className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-solid)] hover:text-[var(--text-primary)] whitespace-nowrap"
            >
              Pomiń na później
            </button>
            <button
              type="button"
              onClick={onSkipForLater}
              aria-label="Zamknij kreator"
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-solid)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Step progress bar */}
        <div className="grid grid-cols-4 gap-1 bg-[var(--surface-muted)] px-5 pb-3">
          {Array.from({ length: TOTAL_STEPS }).map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setStep(idx)}
              aria-label={`Przejdź do kroku ${idx + 1}`}
              className={`h-1.5 rounded-full transition-colors ${
                idx <= step ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]/60'
              }`}
            />
          ))}
        </div>

        {/* Body */}
        <div className="thin-scroll flex-1 overflow-y-auto px-5 py-5">
          {step === 0 && (
            <div className="flex flex-col gap-4">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--accent-soft)] p-4">
                <div className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Twój osobisty asystent pogody i treningu biegowego
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  MeteoRun dopasuje tempo Easy do temperatury, wiatru i punktu rosy, podpowie strój oraz
                  nawodnienie i policzy obciążenie treningowe (VO2max, ATL, CTL, TSB). Wszystkie pola możesz
                  uzupełnić teraz albo ustawić później w Ustawieniach.
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-2 text-xs">
                    <div className="font-bold text-[var(--text-primary)]">Pogoda pod bieg</div>
                    <div className="text-[var(--text-muted)]">Nawodnienie, strój, ostrzeżenia</div>
                  </div>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-2 text-xs">
                    <div className="font-bold text-[var(--text-primary)]">Analiza GPX/FIT</div>
                    <div className="text-[var(--text-muted)]">Międzyczasy, wykres HR, mapa</div>
                  </div>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-2 text-xs">
                    <div className="font-bold text-[var(--text-primary)]">Dane lokalne</div>
                    <div className="text-[var(--text-muted)]">Przechowywane w przeglądarce</div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Jak masz na imię? (opcjonalnie)</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Np. Tomek"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Domyślne miasto dla pogody</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Np. Warszawa"
                      className={inputCls}
                    />
                    <button
                      type="button"
                      onClick={onUseGps}
                      disabled={locating}
                      title="Wykryj lokalizację przez GPS"
                      className="inline-flex shrink-0 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)] px-3 text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)] disabled:opacity-60"
                    >
                      {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="flex flex-col gap-4">
              <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5 text-xs text-[var(--text-secondary)]">
                <User className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                <div>
                  <span className="font-semibold text-[var(--text-primary)]">Parametry ciała (opcjonalnie):</span>{' '}
                  waga i płeć pomagają dokładniej wyliczyć zapotrzebowanie na płyny (ml/h), spalane kalorie i
                  obciążenie TRIMP.
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className={labelCls}>Płeć</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as 'M' | 'K')}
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
                    className={`${inputCls} font-mono-num`}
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
                    className={`${inputCls} font-mono-num`}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-4">
              <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5 text-xs text-[var(--text-secondary)]">
                <HeartPulse className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                <div>
                  <span className="font-semibold text-[var(--text-primary)]">Strefy tętna i tempo Easy:</span> na
                  ich podstawie korygujemy tempo w upał/mróz oraz wyznaczamy strefy Z1–Z5 na wykresach treningów.
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className={labelCls}>Tempo Easy (min/km)</label>
                  <input
                    type="text"
                    maxLength={5}
                    value={easyPace}
                    onChange={(e) => setEasyPace(e.target.value)}
                    placeholder="05:30"
                    className={`${inputCls} font-mono-num`}
                  />
                </div>
                <div>
                  <label className={labelCls}>HR spoczynkowe (bpm)</label>
                  <input
                    type="number"
                    min={30}
                    max={110}
                    placeholder="55"
                    value={hrRestStr}
                    onChange={(e) => setHrRestStr(e.target.value)}
                    className={`${inputCls} font-mono-num`}
                  />
                </div>
                <div>
                  <label className={labelCls}>HR maksymalne (bpm)</label>
                  <input
                    type="number"
                    min={120}
                    max={230}
                    placeholder="185"
                    value={hrMaxStr}
                    onChange={(e) => setHrMaxStr(e.target.value)}
                    className={`${inputCls} font-mono-num`}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs">
                <span className="text-[var(--text-secondary)]">Nie znasz HRmax? Oszacuj z wieku:</span>
                <input
                  type="number"
                  min={12}
                  max={95}
                  value={ageInput}
                  onChange={(e) => setAgeInput(e.target.value)}
                  placeholder="Wiek"
                  className="font-mono-num w-20 rounded-md border border-[var(--border-strong)] bg-[var(--surface-solid)] px-2 py-1 text-xs text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={handleApplyAgeHrMax}
                  disabled={!ageInput}
                  className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-solid)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)] disabled:opacity-50"
                >
                  Wylicz (208 − 0.7 × wiek)
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-4">
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                  <Palette className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Wybierz motyw wyglądu
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {THEMES.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => {
                        setSelectedTheme(t.value);
                        onChangeTheme(t.value);
                      }}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                        selectedTheme === t.value
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span className="text-base" aria-hidden="true">
                        {t.emoji}
                      </span>
                      <span>{t.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                    <Footprints className="h-4 w-4 text-[var(--accent)]" />
                    Dodaj swoją główną parę butów (opcjonalnie)
                  </span>
                  <input
                    type="checkbox"
                    checked={addShoe}
                    onChange={(e) => setAddShoe(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                </label>

                {addShoe && (
                  <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className={labelCls}>Nazwa / Model</label>
                      <input
                        type="text"
                        value={shoeName}
                        onChange={(e) => setShoeName(e.target.value)}
                        placeholder="Np. Asics Novablast 4"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Nawierzchnia</label>
                      <select
                        value={shoeSurface}
                        onChange={(e) => setShoeSurface(e.target.value as RunnerShoe['surface'])}
                        className={inputCls}
                      >
                        <option value="Asfalt">Asfalt</option>
                        <option value="Trail">Trail</option>
                        <option value="Mieszane">Mieszane</option>
                        <option value="Bieżnia">Bieżnia</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={labelCls}>Przebieg (km)</label>
                        <input
                          type="number"
                          min={0}
                          placeholder="0"
                          value={shoeInitialKmStr}
                          onChange={(e) => setShoeInitialKmStr(e.target.value)}
                          className={`${inputCls} font-mono-num`}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Limit (km)</label>
                        <input
                          type="number"
                          min={100}
                          step={50}
                          placeholder="800"
                          value={shoeMaxKmStr}
                          onChange={(e) => setShoeMaxKmStr(e.target.value)}
                          className={`${inputCls} font-mono-num`}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer navigation */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)] px-5 py-3.5">
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:pointer-events-none disabled:opacity-40"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Wstecz
          </button>

          <div className="flex items-center gap-2">
            {step < TOTAL_STEPS - 1 ? (
              <>
                {step > 0 && (
                  <button
                    type="button"
                    onClick={() => setStep((s) => s + 1)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  >
                    Pomiń ten krok
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setStep((s) => s + 1)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
                >
                  Dalej
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
              >
                <Check className="h-3.5 w-3.5" />
                Zapisz i rozpocznij
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
