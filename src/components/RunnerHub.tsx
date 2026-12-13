import { useState } from 'react';
import {
  Activity,
  Archive,
  Calendar,
  Check,
  Droplets,
  Edit2,
  FileUp,
  Footprints,
  GlassWater,
  HeartPulse,
  History,
  Plus,
  RotateCcw,
  Settings,
  Shirt,
  Target,
  Timer,
  Trash2,
  Trophy,
} from 'lucide-react';
import { TrainingAnalysisPanel } from './TrainingAnalysisPanel';
import { TrainingPlansSection } from './TrainingPlansSection';
import { ReorderableBlock } from './ReorderableBlock';
import { RunnerIcon } from './RunnerIcon';
import { RUN_TYPE_META } from '../constants/weather';
import type {
  BaseYearlyKm,
  CustomHrZone,
  LocalTrainingPlan,
  RunnerProfile,
  RunnerRace,
  RunnerRecords,
  RunnerRun,
  RunnerShoe,
  SportWidgetId,
  StickyColor,
  WeatherApiResponse,
} from '../types/meteo';
import { DEFAULT_SPORT_WIDGET_ORDER, moveArrayItem, reorderArrayById } from '../utils/layoutOrder';
import {
  calculateDefaultHrZones,
  calculateHydrationPlan,
  calculatePaceAdjustment,
  calculateRunningScore,
  calculateTrainingZones,
  findBestRunningWindow,
  formatPace,
  generateDetailedRunnerTip,
  getBestEquivalentEffort,
  getDewPointAnalysis,
  getRunningGear,
  parseRunDate,
  riegelK,
  secondsToTimeString,
  timeStringToSeconds,
  translateWeatherCondition,
} from '../utils/runnerMath';
import { calculateRunalyzeAnalysis } from '../utils/trainingLoad';
import { MileageSparklineChart, RunTypeDonutChart } from './Charts';

interface RunnerHubProps {
  weather: WeatherApiResponse | null;
  profile: RunnerProfile;
  records: RunnerRecords;
  runs: RunnerRun[];
  shoes: RunnerShoe[];
  races: RunnerRace[];
  baseYearlyKm: BaseYearlyKm;
  stickyText: string;
  stickyColor: StickyColor;
  stickyStatus: 'saved' | 'saving';
  onStickyTextChange: (text: string) => void;
  onStickyColorChange: (color: StickyColor) => void;
  onAppendStickyTag: (tag: string) => void;
  onRequestClearSticky: () => void;
  onOpenAddRun: () => void;
  onOpenImportActivities: () => void;
  onOpenHistory: () => void;
  onOpenBaseKm: () => void;
  onOpenAddRace: () => void;
  onOpenEditRace: (race: RunnerRace) => void;
  onToggleRacePaid: (id: string) => void;
  onRequestDeleteRace: (id: string) => void;
  onOpenAddShoe: () => void;
  onOpenEditShoe: (shoe: RunnerShoe) => void;
  onToggleShoeRetire: (id: string) => void;
  onOpenSettingsTab: (tab: 'profile' | 'records' | 'gear') => void;
  onSaveProfile: (p: RunnerProfile) => void;
  mobileMode?: boolean;
  widgetOrder?: SportWidgetId[];
  editLayoutMode?: boolean;
  onChangeWidgetOrder?: (next: SportWidgetId[]) => void;
  trainingPlans: LocalTrainingPlan[];
  onCreateTrainingPlan: (plan: Omit<LocalTrainingPlan, 'id' | 'createdAt'>) => string;
  onTogglePlanWorkout: (planId: string, weekNumber: number, workoutId: string) => void;
  onMovePlanWorkout: (planId: string, sourceWeekNumber: number, workoutId: string, targetDate: string) => void;
  onShiftPlanStartDate: (planId: string, newStartDate: string) => void;
  onDeleteTrainingPlan: (id: string) => void;
}

const STICKY_COLOR_STYLES: Record<StickyColor, string> = {
  yellow: 'bg-amber-50/75 dark:bg-amber-950/25 border-amber-300/60 dark:border-amber-500/30',
  mint: 'bg-emerald-50/75 dark:bg-emerald-950/25 border-emerald-300/60 dark:border-emerald-500/30',
  blue: 'bg-sky-50/75 dark:bg-sky-950/25 border-sky-300/60 dark:border-sky-500/30',
  pink: 'bg-rose-50/75 dark:bg-rose-950/25 border-rose-300/60 dark:border-rose-500/30',
};

const HYDRATION_DURATIONS = [30, 45, 60, 90, 120] as const;

export function RunnerHub({
  weather,
  profile,
  records,
  runs,
  shoes,
  races,
  baseYearlyKm,
  stickyText,
  stickyColor,
  stickyStatus,
  onStickyTextChange,
  onStickyColorChange,
  onAppendStickyTag,
  onRequestClearSticky,
  onOpenAddRun,
  onOpenImportActivities,
  onOpenHistory,
  onOpenBaseKm,
  onOpenAddRace,
  onOpenEditRace,
  onToggleRacePaid,
  onRequestDeleteRace,
  onOpenAddShoe,
  onOpenEditShoe,
  onToggleShoeRetire,
  onOpenSettingsTab,
  onSaveProfile,
  mobileMode = false,
  widgetOrder = DEFAULT_SPORT_WIDGET_ORDER,
  editLayoutMode = false,
  onChangeWidgetOrder,
  trainingPlans,
  onCreateTrainingPlan,
  onTogglePlanWorkout,
  onMovePlanWorkout,
  onShiftPlanStartDate,
  onDeleteTrainingPlan,
}: RunnerHubProps) {
  const [shoeTab, setShoeTab] = useState<'active' | 'retired'>('active');
  const [hydrationMin, setHydrationMin] = useState<number>(60);
  const [hydrationIntensity, setHydrationIntensity] = useState<'easy' | 'tempo'>('easy');
  const [editingZones, setEditingZones] = useState(false);
  const [draftZones, setDraftZones] = useState<CustomHrZone[]>(() =>
    profile.customHrZones?.length === 5
      ? profile.customHrZones
      : calculateDefaultHrZones(profile.hrRest, profile.hrMax)
  );

  const now = new Date();
  const cy = now.getFullYear();
  const cm = now.getMonth();
  const dw = now.getDay() === 0 ? 7 : now.getDay();
  const mon = new Date(cy, cm, now.getDate() - dw + 1, 0, 0, 0);
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6, 23, 59, 59);
  const mStart = new Date(cy, cm, 1, 0, 0, 0);
  const mEnd = new Date(cy, cm + 1, 0, 23, 59, 59);
  const yStart = new Date(cy, 0, 1, 0, 0, 0);
  const yEnd = new Date(cy, 11, 31, 23, 59, 59);

  let wKm = 0;
  let mKm = 0;
  let yKm = 0;
  let wSec = 0;
  let wKmPaced = 0;
  let wCnt = 0;
  let mCnt = 0;
  let yCnt = 0;

  let longestYearRun: RunnerRun | null = null;
  let fastestPaceYearRun: (RunnerRun & { effectivePace: number }) | null = null;
  let best5kYearRun: RunnerRun | null = null;
  let best10kYearRun: RunnerRun | null = null;
  let bestHalfYearRun: RunnerRun | null = null;
  let longestTimeYearRun: RunnerRun | null = null;

  for (const r of runs) {
    const k = Number(r.km);
    if (isNaN(k) || k <= 0) continue;
    const rd = parseRunDate(r.date);
    if (!rd) continue;
    const s = Number(r.sec) || 0;
    const effPace = s > 0 ? s / k : Number(r.paceSec) || 0;
    if (rd >= mon && rd <= sun) {
      wKm += k;
      wCnt++;
      if (s > 0) {
        wSec += s;
        wKmPaced += k;
      }
    }
    if (rd >= mStart && rd <= mEnd) {
      mKm += k;
      mCnt++;
    }
    if (rd >= yStart && rd <= yEnd) {
      yKm += k;
      yCnt++;

      if (!longestYearRun || k > Number(longestYearRun.km)) {
        longestYearRun = r;
      }
      if (s > 0 && (!longestTimeYearRun || s > Number(longestTimeYearRun.sec))) {
        longestTimeYearRun = r;
      }
      if (k >= 1 && effPace > 0 && (!fastestPaceYearRun || effPace < fastestPaceYearRun.effectivePace)) {
        fastestPaceYearRun = { ...r, effectivePace: effPace };
      }
      if (k >= 4.7 && k <= 5.5 && s > 0 && (!best5kYearRun || s < Number(best5kYearRun.sec))) {
        best5kYearRun = r;
      }
      if (k >= 9.6 && k <= 10.6 && s > 0 && (!best10kYearRun || s < Number(best10kYearRun.sec))) {
        best10kYearRun = r;
      }
      if (k >= 20.5 && k <= 21.8 && s > 0 && (!bestHalfYearRun || s < Number(bestHalfYearRun.sec))) {
        bestHalfYearRun = r;
      }
    }
  }

  const yearBase = baseYearlyKm[cy] || 0;
  const yearTotal = yKm + yearBase;
  const weeklyPace = wKmPaced > 0 ? `${secondsToTimeString(wSec / wKmPaced)}/km` : '--:--/km';

  const getShoeMileage = (shoeId: string) => {
    const shoe = shoes.find((s) => s.id === shoeId);
    if (!shoe) return 0;
    const rKm = runs.filter((r) => r.shoeId === shoeId).reduce((acc, r) => acc + (Number(r.km) || 0), 0);
    return (Number(shoe.initialKm) || 0) + rKm;
  };

  const current = weather?.current;
  const forecast = weather?.forecast;
  const aqi = current?.air_quality?.['us-epa-index'] || 1;
  const dp = current ? current.dewpoint_c ?? Math.round(current.temp_c - (100 - current.humidity) / 5) : 10;
  const dayContext = {
    chance: forecast?.forecastday?.[0]?.day?.daily_chance_of_rain || 0,
    totalMm: forecast?.forecastday?.[0]?.day?.totalprecip_mm || 0,
  };
  const allHours = [
    ...(forecast?.forecastday?.[0]?.hour || []),
    ...(forecast?.forecastday?.[1]?.hour || []),
  ];

  const runScore = current
    ? calculateRunningScore(
        current.temp_c,
        current.wind_kph,
        current.precip_mm,
        dp,
        aqi,
        current.condition.code,
        current.condition.text,
        dayContext.chance,
        dayContext.totalMm
      )
    : null;

  const scoreTone =
    runScore === null
      ? 'text-[var(--text-muted)] border-[var(--border-subtle)] bg-[var(--surface-muted)]'
      : runScore >= 8
      ? 'text-emerald-700 dark:text-emerald-300 border-emerald-500/30 bg-emerald-500/10'
      : runScore >= 5.5
      ? 'text-amber-700 dark:text-amber-300 border-amber-500/30 bg-amber-500/10'
      : 'text-red-700 dark:text-red-300 border-red-500/30 bg-red-500/10';

  const scoreStatusLabel =
    runScore === null ? 'Brak danych' : runScore >= 8 ? 'Świetne' : runScore >= 5.5 ? 'Akceptowalne' : 'Trudne';

  const goldenWindow = weather
    ? findBestRunningWindow(allHours, forecast?.forecastday || [], aqi, dayContext)
    : { badge: 'Analiza okna', text: 'Wyszukaj miasto lub włącz lokalizację, aby obliczyć okno treningowe.' };

  const gear = current
    ? getRunningGear(current.feelslike_c, current.precip_mm, current.wind_kph, current.is_day !== 0)
    : { top: '—', bot: '—', acc: '—' };

  // Reference effort for zones/predictions: race result > PB > conservative HR-based VO2max > logged runs.
  const runalyzeResult = calculateRunalyzeAnalysis(runs, profile, 90);
  const bestEffort = getBestEquivalentEffort(runs, records, profile, runalyzeResult.metrics.vo2maxLow);
  const trainingZones = calculateTrainingZones(profile, bestEffort);
  const predictorTargets: { name: string; d: number; key: keyof RunnerRecords }[] = [
    { name: '1 km', d: 1, key: 'd1k' },
    { name: '3 km', d: 3, key: 'd3k' },
    { name: '5 km', d: 5, key: 'd5k' },
    { name: '10 km', d: 10, key: 'd10k' },
    { name: 'Półmaraton', d: 21.097, key: 'd21k' },
    { name: 'Maraton', d: 42.195, key: 'd42k' },
  ];

  const activeShoes = shoes.filter((s) => !s.retired);
  const retiredShoes = shoes.filter((s) => s.retired);
  const displayedShoes = shoeTab === 'active' ? activeShoes : retiredShoes;

  const lastRun = runs.length > 0 ? runs[0] : null;
  const lastRunShoe = lastRun ? shoes.find((s) => s.id === lastRun.shoeId) : null;

  const raceTypeLabels: Record<string, string> = {
    asfalt: 'Asfalt',
    trail: 'Trail',
    mieszany: 'Mieszana',
    bieznia: 'Bieżnia',
  };

  const todayMidnight = new Date();
  todayMidnight.setHours(0, 0, 0, 0);

  const isDay = current ? current.is_day !== 0 : true;
  const condText = current ? translateWeatherCondition(current.condition.code, isDay, current.condition.text) : '';
  const dewAnalysis = getDewPointAnalysis(dp);
  const dewToneColor =
    dewAnalysis.tone === 'good'
      ? 'text-emerald-600 dark:text-emerald-400'
      : dewAnalysis.tone === 'ok'
      ? 'text-sky-600 dark:text-sky-400'
      : dewAnalysis.tone === 'warn'
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-red-600 dark:text-red-400';

  const paceAdj = current
    ? calculatePaceAdjustment(
        current.temp_c,
        current.wind_kph,
        dp,
        current.precip_mm,
        current.condition.code,
        current.condition.text,
        dayContext.chance,
        dayContext.totalMm
      )
    : 0;
  const baseEasySec = timeStringToSeconds(profile.easyPace || '05:30');
  const tip = current
    ? generateDetailedRunnerTip(
        condText,
        current.temp_c,
        current.wind_kph,
        current.precip_mm,
        dp,
        current.condition.code
      )
    : null;
  const hydrationPlan = current
    ? calculateHydrationPlan(current.temp_c, dp, current.wind_kph, profile.weight, hydrationMin, hydrationIntensity, {
        humidityPct: current.humidity,
        uv: current.uv,
        isDay,
      })
    : null;

  const adjustedEasySec = baseEasySec + Math.max(0, paceAdj);
  const quickOutfitSummary = current
    ? `Sugerowany strój: ${gear.top}, ${gear.bot}, dodatki: ${gear.acc}.`
    : 'Wczytaj pogodę, aby dobrać strój.';

  const SPORT_WIDGET_LABELS: Record<SportWidgetId, string> = {
    pace: 'Korekta Tempa EASY i Termoregulacja',
    hydration: 'Planer Nawodnienia i Elektrolitów',
    gear: 'Rekomendowany Strój na Bieg',
    mileage: 'Twój Kilometraż',
    training_plans: 'Plany treningowe',
    analysis: 'Analiza Treningów i Telemetria',
    bests: 'Najlepsze wyniki w roku',
    races_notes: 'Kalendarz Startowy i Notatnik',
    shoes: 'Twoje Buty i Przebieg Sprzętu',
    predictor: 'Prognoza Biegów i Rekordy (PB)',
    hr_zones: 'Strefy Tętna i Tempa Treningowe',
  };

  const renderSportWidget = (widgetId: SportWidgetId) => {
    switch (widgetId) {
      case 'pace': {
        if (!current || !tip) {
          if (!editLayoutMode) return null;
          return (
            <div className="meteo-card p-5 text-xs text-[var(--text-muted)]">
              <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                <Timer className="h-4 w-4 text-[var(--accent)]" />
                Korekta Tempa EASY i Termoregulacja
              </div>
              Wczytaj pogodę, aby zobaczyć korektę tempa i punkt rosy.
            </div>
          );
        }
        return (
          <div className="meteo-card panel-enter h-full p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <Timer className="h-4 w-4 text-[var(--accent)]" />
              Korekta Tempa EASY i Termoregulacja
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="meteo-subcard p-3">
                <div className="text-xs text-[var(--text-muted)]">Wpływ pogody na tempo</div>
                <div className="font-mono-num mt-1 text-base font-bold text-[var(--accent)]">
                  {paceAdj <= 0 ? '0 s/km (Ideał)' : `+${paceAdj} s/km`}
                </div>
                <div className="font-mono-num mt-0.5 text-xs text-[var(--text-secondary)]">
                  Docelowe Easy:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {secondsToTimeString(baseEasySec + Math.max(0, paceAdj))}/km
                  </strong>
                </div>
              </div>
              <div className="meteo-subcard p-3">
                <div className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
                  <Droplets className="h-3 w-3 text-[var(--accent)]" />
                  Punkt rosy ({dp.toFixed(1)}°C)
                </div>
                <div className={`mt-1 text-sm font-bold ${dewToneColor}`}>{dewAnalysis.status}</div>
                <div className="mt-0.5 line-clamp-2 text-xs text-[var(--text-muted)]">{dewAnalysis.desc}</div>
              </div>
            </div>

            <div className="meteo-subcard mt-3 p-3">
              <div className="text-xs font-semibold text-[var(--text-primary)]">Wskazówka na dziś: {tip.headline}</div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{tip.body}</p>
              <p className="mt-1.5 border-t border-[var(--border-subtle)] pt-1.5 text-xs text-[var(--text-muted)]">
                <strong className="text-[var(--text-secondary)]">Regeneracja:</strong> {tip.recovery}
              </p>
            </div>
          </div>
        );
      }

      case 'hydration': {
        if (!current || !hydrationPlan) {
          if (!editLayoutMode) return null;
          return (
            <div className="meteo-card p-5 text-xs text-[var(--text-muted)]">
              <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                <GlassWater className="h-4 w-4 text-[var(--accent)]" />
                Planer Nawodnienia i Elektrolitów
              </div>
              Wczytaj pogodę, aby obliczyć zapotrzebowanie na wodę i sód.
            </div>
          );
        }
        return (
          <div className="meteo-card panel-enter flex h-full flex-col justify-between p-5">
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                  <GlassWater className="h-4 w-4 text-[var(--accent)]" />
                  Planer Nawodnienia i Elektrolitów
                </h3>
                <span className="font-mono-num text-xs text-[var(--text-muted)]">Waga: {profile.weight || 75} kg</span>
              </div>

              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-0.5 text-xs">
                  {HYDRATION_DURATIONS.map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => setHydrationMin(min)}
                      className={`font-mono-num rounded-md px-2.5 py-1 font-semibold transition-colors whitespace-nowrap ${
                        hydrationMin === min
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {min}m
                    </button>
                  ))}
                </div>

                <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setHydrationIntensity('easy')}
                    className={`rounded-md px-2.5 py-1 font-semibold transition-colors whitespace-nowrap ${
                      hydrationIntensity === 'easy'
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Easy
                  </button>
                  <button
                    type="button"
                    onClick={() => setHydrationIntensity('tempo')}
                    className={`rounded-md px-2.5 py-1 font-semibold transition-colors whitespace-nowrap ${
                      hydrationIntensity === 'tempo'
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Tempo / Start
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="meteo-subcard p-3">
                  <div className="text-xs text-[var(--text-muted)]">Tempo pocenia</div>
                  <div className="font-mono-num mt-1 text-base font-bold text-[var(--accent)]">
                    {hydrationPlan.hourlyMl} ml/h
                  </div>
                </div>
                <div className="meteo-subcard p-3">
                  <div className="text-xs text-[var(--text-muted)]">Na cały bieg</div>
                  <div className="font-mono-num mt-1 text-base font-bold text-[var(--text-primary)]">
                    {hydrationPlan.totalMl} ml
                  </div>
                </div>
                <div className="meteo-subcard p-3">
                  <div className="text-xs text-[var(--text-muted)]">Sód (elektrolity)</div>
                  <div className="font-mono-num mt-1 text-base font-bold text-[var(--text-primary)]">
                    {hydrationPlan.sodiumMg} mg
                  </div>
                </div>
              </div>

              <div className="font-mono-num mt-2.5 flex flex-wrap gap-1.5">
                {hydrationPlan.weatherFactors.map((factor) => (
                  <span
                    key={factor}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]"
                  >
                    {factor}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-2.5 border-t border-[var(--border-subtle)] pt-2">
              <p className="text-xs font-medium text-[var(--text-primary)]">{hydrationPlan.carryAdvice}</p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{hydrationPlan.weatherImpactNote}</p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">{hydrationPlan.intensityNote}</p>
            </div>
          </div>
        );
      }

      case 'gear':
        return (
          <section className="meteo-card panel-enter p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                <Shirt className="h-4 w-4 text-[var(--accent)]" />
                Rekomendowany Strój na Bieg
              </h3>
              {current && (
                <span className="font-mono-num text-xs text-[var(--text-muted)]">
                  Odczuwalna {current.feelslike_c.toFixed(1)}°C · Wiatr {Math.round(current.wind_kph)} km/h
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="meteo-subcard p-3">
                <div className="text-xs font-medium text-[var(--text-muted)]">Góra stroju</div>
                <div className="mt-1 text-sm font-semibold text-[var(--text-primary)]">{gear.top}</div>
              </div>
              <div className="meteo-subcard p-3">
                <div className="text-xs font-medium text-[var(--text-muted)]">Dół stroju</div>
                <div className="mt-1 text-sm font-semibold text-[var(--text-primary)]">{gear.bot}</div>
              </div>
              <div className="meteo-subcard p-3">
                <div className="text-xs font-medium text-[var(--text-muted)]">Akcesoria i ochrona</div>
                <div className="mt-1 text-sm font-semibold text-[var(--text-primary)]">{gear.acc}</div>
              </div>
            </div>
          </section>
        );

      case 'mileage':
        return (
          <section className="meteo-card panel-enter p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <h3 className="text-base font-bold tracking-tight text-[var(--text-primary)]">Twój Kilometraż</h3>
              <span className="font-mono-num text-xs font-medium text-[var(--text-secondary)]">
                Śr. tempo tygodnia: <strong className="text-[var(--text-primary)]">{weeklyPace}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_190px]">
              <div className="flex min-w-0 flex-col gap-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="meteo-subcard p-3">
                    <div className="text-xs font-medium text-[var(--text-muted)]">Ten tydzień</div>
                    <div className="font-mono-num mt-1 text-xl font-bold text-[var(--accent)]">
                      {wKm.toFixed(1)} km
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {wCnt > 0 ? `${wCnt} ${wCnt === 1 ? 'bieg' : 'biegów'}` : 'Brak biegów'}
                    </div>
                  </div>

                  <div className="meteo-subcard p-3">
                    <div className="text-xs font-medium text-[var(--text-muted)]">Ten miesiąc</div>
                    <div className="font-mono-num mt-1 text-xl font-bold text-[var(--accent)]">
                      {mKm.toFixed(1)} km
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {mCnt > 0 ? `${mCnt} ${mCnt === 1 ? 'bieg' : 'biegów'}` : 'Brak biegów'}
                    </div>
                  </div>

                  <div className="meteo-subcard p-3">
                    <div className="text-xs font-medium text-[var(--text-muted)]">Ten rok</div>
                    <div className="font-mono-num mt-1 text-xl font-bold text-[var(--accent)]">
                      {yearTotal.toFixed(1)} km
                    </div>
                    <div className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                      {yCnt > 0 && yearBase > 0
                        ? `${yCnt} ${yCnt === 1 ? 'bieg' : 'biegów'} + ${yearBase.toFixed(0)} km bazowe`
                        : yCnt > 0
                        ? `${yCnt} ${yCnt === 1 ? 'bieg' : 'biegów'}`
                        : yearBase > 0
                        ? `${yearBase.toFixed(0)} km bazowe`
                        : 'Brak biegów'}
                    </div>
                  </div>
                </div>

                <MileageSparklineChart runs={runs} />
              </div>

              <div className="flex items-center justify-center meteo-subcard p-3">
                <RunTypeDonutChart runs={runs} baseYearlyKm={baseYearlyKm} />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2 text-xs text-[var(--text-secondary)]">
              {lastRun ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[var(--text-primary)]">Ostatni bieg:</span>
                  <span
                    className={`inline-block h-2 w-2 rounded-full ${RUN_TYPE_META[lastRun.type]?.dotClass || 'bg-emerald-500'}`}
                    aria-hidden="true"
                  />
                  <strong className="font-mono-num text-[var(--text-primary)]">
                    {Number(lastRun.km).toFixed(1)} km
                  </strong>
                  {lastRun.title && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[var(--text-primary)]">{lastRun.title}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">{lastRun.timeStr}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">{lastRun.date}</span>
                  {lastRunShoe && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{lastRunShoe.name}</span>
                    </>
                  )}
                  {lastRun.rpe && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num font-semibold text-[var(--accent)]">RPE {lastRun.rpe}/10</span>
                    </>
                  )}
                </div>
              ) : (
                <span>Ostatni bieg: brak zapisanych treningów</span>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenAddRun}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Dodaj bieg
              </button>
              <button
                type="button"
                onClick={onOpenImportActivities}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] whitespace-nowrap shrink-0"
              >
                <FileUp className="h-3.5 w-3.5 text-[var(--accent)]" />
                Importuj z pliku
              </button>
              <button
                type="button"
                onClick={onOpenHistory}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] whitespace-nowrap shrink-0"
              >
                <History className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                Historia biegów ({runs.length})
              </button>
              <button
                type="button"
                onClick={onOpenBaseKm}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] whitespace-nowrap shrink-0"
              >
                <Target className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                Startowy km roku
              </button>
            </div>
          </section>
        );

      case 'training_plans':
        return (
          <TrainingPlansSection
            plans={trainingPlans}
            profile={profile}
            runs={runs}
            records={records}
            runalyze={runalyzeResult.metrics}
            onCreatePlan={onCreateTrainingPlan}
            onToggleWorkout={onTogglePlanWorkout}
            onMoveWorkout={onMovePlanWorkout}
            onShiftStartDate={onShiftPlanStartDate}
            onDeletePlan={onDeleteTrainingPlan}
            onSavePlanToNotes={(formattedPlan) => {
              const currentNote = stickyText.trim();
              onStickyTextChange(currentNote ? `${currentNote}\n\n${formattedPlan}` : formattedPlan);
            }}
          />
        );

      case 'analysis':
        return (
          <section className="meteo-card panel-enter p-5 sm:p-6">
            <TrainingAnalysisPanel
              runs={runs}
              profile={profile}
              records={records}
              onOpenAddRun={onOpenAddRun}
              onOpenImport={onOpenImportActivities}
              onSaveProfile={onSaveProfile}
            />
          </section>
        );

      case 'bests':
        return (
          <section className="meteo-card panel-enter p-5 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                  <Trophy className="h-4 w-4 text-amber-500" />
                  Najlepsze wyniki w tym roku ({cy})
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Osiągnięcia z Twoich zapisanych treningów i startów w {cy} roku
                </p>
              </div>
              {longestTimeYearRun && (
                <span className="font-mono-num text-xs text-[var(--text-secondary)]">
                  Najdłuższy czas:{' '}
                  <strong className="text-[var(--text-primary)]">{longestTimeYearRun.timeStr}</strong>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="meteo-subcard p-3">
                <div className="text-xs font-medium text-[var(--text-muted)]">Najdłuższy bieg</div>
                <div className="font-mono-num mt-1 text-lg font-bold text-[var(--accent)]">
                  {longestYearRun ? `${Number(longestYearRun.km).toFixed(1)} km` : '—'}
                </div>
                <div className="font-mono-num mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                  {longestYearRun ? `${longestYearRun.timeStr} · ${longestYearRun.date}` : `Brak biegów w ${cy}`}
                </div>
              </div>

              <div className="meteo-subcard p-3">
                <div className="text-xs font-medium text-[var(--text-muted)]">Najszybsze tempo (≥ 1 km)</div>
                <div className="font-mono-num mt-1 text-lg font-bold text-[var(--accent)]">
                  {fastestPaceYearRun ? `${secondsToTimeString(fastestPaceYearRun.effectivePace)}/km` : '—'}
                </div>
                <div className="font-mono-num mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                  {fastestPaceYearRun
                    ? `${Number(fastestPaceYearRun.km).toFixed(1)} km · ${fastestPaceYearRun.date}`
                    : 'Dodaj bieg z czasem'}
                </div>
              </div>

              <div className="meteo-subcard p-3">
                <div className="text-xs font-medium text-[var(--text-muted)]">Najlepsze 5 km</div>
                <div className="font-mono-num mt-1 text-lg font-bold text-[var(--text-primary)]">
                  {best5kYearRun ? best5kYearRun.timeStr : '—'}
                </div>
                <div className="font-mono-num mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                  {best5kYearRun
                    ? `${secondsToTimeString(best5kYearRun.sec / best5kYearRun.km)}/km · ${best5kYearRun.date}`
                    : 'Brak dystansu ~5 km'}
                </div>
              </div>

              <div className="meteo-subcard p-3">
                <div className="text-xs font-medium text-[var(--text-muted)]">
                  {best10kYearRun || !bestHalfYearRun ? 'Najlepsze 10 km' : 'Najlepszy Półmaraton'}
                </div>
                <div className="font-mono-num mt-1 text-lg font-bold text-[var(--text-primary)]">
                  {best10kYearRun
                    ? best10kYearRun.timeStr
                    : bestHalfYearRun
                    ? bestHalfYearRun.timeStr
                    : '—'}
                </div>
                <div className="font-mono-num mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                  {best10kYearRun
                    ? `${secondsToTimeString(best10kYearRun.sec / best10kYearRun.km)}/km · ${best10kYearRun.date}`
                    : bestHalfYearRun
                    ? `${secondsToTimeString(bestHalfYearRun.sec / bestHalfYearRun.km)}/km · ${bestHalfYearRun.date}`
                    : 'Brak dystansu ~10 km'}
                </div>
              </div>
            </div>
          </section>
        );

      case 'races_notes':
        return (
          <section className="meteo-card panel-enter grid grid-cols-1 gap-5 p-5 sm:p-6 lg:grid-cols-[1.45fr_1fr]">
            <div className="flex flex-col">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                    <Calendar className="h-4 w-4 text-[var(--accent)]" />
                    Kalendarz Startowy
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">Zaplanowane zawody i cele</p>
                </div>
                <button
                  type="button"
                  onClick={onOpenAddRace}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Dodaj start
                </button>
              </div>

              {races.length === 0 ? (
                <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] p-5 text-center text-xs text-[var(--text-muted)]">
                  Brak zaplanowanych startów. Kliknij „Dodaj start”, aby zapisać zawody.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {races.map((r) => {
                    const rDate = parseRunDate(r.date);
                    let countdown = '';
                    if (rDate) {
                      rDate.setHours(0, 0, 0, 0);
                      const diff = Math.round((rDate.getTime() - todayMidnight.getTime()) / 86400000);
                      if (diff === 0) countdown = 'Dzisiaj';
                      else if (diff === 1) countdown = 'Jutro';
                      else if (diff > 1) countdown = `za ${diff} dni`;
                      else countdown = `${Math.abs(diff)} dni temu`;
                    }

                    return (
                      <div
                        key={r.id}
                        className="flex flex-col justify-between gap-2 meteo-subcard p-3 transition-colors hover:border-[var(--border-strong)]"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-sm font-semibold leading-snug text-[var(--text-primary)]">{r.name}</div>
                            <span className="font-mono-num shrink-0 text-xs font-semibold text-[var(--accent)]">
                              {countdown}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)]">
                            <span className="font-mono-num">{r.date}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num font-medium text-[var(--text-primary)]">{r.distKm} km</span>
                            <span aria-hidden="true">·</span>
                            <span>{raceTypeLabels[r.type] || r.type}</span>
                            {r.target && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-num text-[var(--accent)]">Cel {r.target}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2">
                          <button
                            type="button"
                            onClick={() => onToggleRacePaid(r.id)}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold transition-colors ${
                              r.paid
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                : 'bg-red-500/12 text-red-700 dark:text-red-300'
                            }`}
                            title="Kliknij, aby zmienić status opłaty"
                          >
                            {r.paid ? (
                              <>
                                <Check className="h-3 w-3" /> Opłacony
                              </>
                            ) : (
                              'Nieopłacony'
                            )}
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenEditRace(r)}
                              aria-label={`Edytuj ${r.name}`}
                              className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRequestDeleteRace(r.id)}
                              aria-label={`Usuń ${r.name}`}
                              className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Sticky Note */}
            <div className={`flex flex-col rounded-xl border p-3.5 transition-colors ${STICKY_COLOR_STYLES[stickyColor]}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Notatnik Biegacza</h3>
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    {stickyStatus === 'saving' ? 'Zapisywanie...' : 'Zapisano'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { c: 'yellow', bg: 'bg-amber-300 border-amber-500', label: 'Żółta' },
                      { c: 'mint', bg: 'bg-emerald-300 border-emerald-500', label: 'Miętowa' },
                      { c: 'blue', bg: 'bg-sky-300 border-sky-500', label: 'Błękitna' },
                      { c: 'pink', bg: 'bg-rose-300 border-rose-500', label: 'Różowa' },
                    ] as const
                  ).map((sw) => (
                    <button
                      key={sw.c}
                      type="button"
                      onClick={() => onStickyColorChange(sw.c)}
                      title={sw.label}
                      aria-label={`Kolor notatki: ${sw.label}`}
                      className={`h-4 w-4 rounded-full border ${sw.bg} ${
                        stickyColor === sw.c ? 'ring-2 ring-[var(--text-primary)] ring-offset-1' : ''
                      }`}
                    />
                  ))}
                  <button
                    type="button"
                    onClick={onRequestClearSticky}
                    title="Wyczyść notatkę"
                    aria-label="Wyczyść notatkę"
                    className="ml-1 rounded-md p-1 text-[var(--text-muted)] hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <textarea
                value={stickyText}
                onChange={(e) => onStickyTextChange(e.target.value)}
                placeholder="Szybkie notatki: cel na ten tydzień, pakiet startowy, badania, suplementy..."
                className="min-h-[110px] w-full flex-1 resize-y bg-transparent text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />

              <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2">
                <span className="text-xs font-medium text-[var(--text-muted)]">Tagi:</span>
                {['⚡ Elektrolity', '🧘 Rozciąganie', '💧 Nawodnienie', '🎯 Cel: PB'].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onAppendStickyTag(tag)}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2 py-0.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
                  >
                    + {tag.split(' ').slice(1).join(' ')}
                  </button>
                ))}
              </div>
            </div>
          </section>
        );

      case 'shoes':
        return (
          <section className="meteo-card panel-enter p-5 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                  <Footprints className="h-4 w-4 text-[var(--accent)]" />
                  Twoje Buty i Przebieg Sprzętu
                </h3>
                <p className="text-xs text-[var(--text-muted)]">Monitoruj zużycie pianki i cholewki</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenAddShoe}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Dodaj parę
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSettingsTab('gear')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] whitespace-nowrap shrink-0"
                >
                  <Settings className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  Zarządzaj
                </button>
              </div>
            </div>

            <div className="mb-3 inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-0.5">
              <button
                type="button"
                onClick={() => setShoeTab('active')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  shoeTab === 'active'
                    ? 'bg-[var(--surface-solid)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                W rotacji ({activeShoes.length})
              </button>
              <button
                type="button"
                onClick={() => setShoeTab('retired')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  shoeTab === 'retired'
                    ? 'bg-[var(--surface-solid)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Wycofane / Emerytura ({retiredShoes.length})
              </button>
            </div>

            {displayedShoes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-5 text-center text-xs text-[var(--text-muted)]">
                {shoeTab === 'active' ? 'Brak aktywnych par w rotacji.' : 'Brak wycofanych par.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {displayedShoes.map((s) => {
                  const km = getShoeMileage(s.id);
                  const pct = Math.min(100, Math.round((km / (s.maxKm || 800)) * 100));
                  const left = Math.max(0, (s.maxKm || 800) - km);
                  const barColor = s.retired
                    ? 'bg-[var(--text-muted)]'
                    : pct >= 85
                    ? 'bg-red-500'
                    : pct >= 60
                    ? 'bg-amber-500'
                    : 'bg-emerald-500';

                  return (
                    <div
                      key={s.id}
                      className={`flex flex-col gap-2.5 meteo-subcard p-3.5 ${
                        s.retired ? 'border-dashed opacity-75' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-[var(--text-primary)]">{s.name}</div>
                          <div className="text-xs text-[var(--text-muted)]">{s.surface}</div>
                        </div>
                        <span className="font-mono-num text-xs font-bold text-[var(--accent)]">
                          {s.retired ? 'Emerytura' : `${pct}%`}
                        </span>
                      </div>

                      <div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                          <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                        </div>
                        <div className="font-mono-num mt-1.5 flex items-center justify-between text-xs text-[var(--text-secondary)]">
                          <span>
                            {km.toFixed(1)} / {s.maxKm} km
                          </span>
                          <span className={left === 0 ? 'font-semibold text-red-600 dark:text-red-400' : ''}>
                            {s.retired ? 'Wycofane' : left > 0 ? `zostało ${left.toFixed(0)} km` : 'Zużyte'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-2 text-xs">
                        <button
                          type="button"
                          onClick={() => onOpenEditShoe(s)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
                        >
                          <Edit2 className="h-3 w-3" /> Edytuj
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleShoeRetire(s.id)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
                        >
                          {s.retired ? (
                            <>
                              <RotateCcw className="h-3 w-3" /> Przywróć
                            </>
                          ) : (
                            <>
                              <Archive className="h-3 w-3" /> Wycofaj
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );

      case 'predictor':
        return (
          <section className="meteo-card panel-enter p-5 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                  <Trophy className="h-4 w-4 text-[var(--accent)]" />
                  Prognoza Biegów i Twoje Rekordy (PB)
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  {bestEffort.source === 'race'
                    ? `Model Riegela na bazie wyniku startu (${bestEffort.label}). Strefy tempa też z niego wynikają.`
                    : bestEffort.source === 'pb'
                    ? `Model Riegela na bazie Twojego rekordu (${bestEffort.label}). Strefy tempa też z niego wynikają.`
                    : bestEffort.source === 'vo2'
                    ? `Ostrożne oszacowanie z VO2max z tętna (${bestEffort.label}, dolna granica zakresu). Wpisz rekord, aby uzyskać dokładniejsze strefy.`
                    : bestEffort.source === 'log'
                    ? 'Orientacyjnie z Twoich biegów z ostatnich 90 dni (brak wyniku startu i danych tętna). Wpisz rekord, aby uzyskać dokładniejsze strefy.'
                    : 'Prognoza orientacyjna na podstawie tempa Easy z profilu'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenSettingsTab('records')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] whitespace-nowrap shrink-0"
              >
                <Trophy className="h-3.5 w-3.5 text-amber-500" />
                Edytuj rekordy
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {predictorTargets.map((t) => {
                const predSec = Math.round(bestEffort.sec * Math.pow(t.d / bestEffort.distKm, riegelK(t.d)));
                const pbSec = timeStringToSeconds(records[t.key]);
                const hasPb = pbSec > 0;
                const pbFormatted = hasPb ? secondsToTimeString(pbSec, t.d > 10) : null;
                const predFormatted = secondsToTimeString(predSec, t.d > 10);
                const predPace = formatPace(predSec, t.d);

                return (
                  <div key={t.key} className="flex flex-col gap-2 meteo-subcard p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[var(--accent)]">{t.name}</span>
                      <span
                        className={`font-mono-num text-xs ${
                          hasPb ? 'font-semibold text-amber-600 dark:text-amber-400' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {hasPb ? `PB ${pbFormatted}` : 'brak PB'}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 rounded-lg bg-[var(--surface-muted)] px-2.5 py-1.5">
                      <span className="text-xs text-[var(--text-muted)]">Prognoza</span>
                      <div className="font-mono-num flex items-baseline gap-2">
                        <strong className="text-sm font-bold text-[var(--text-primary)]">{predFormatted}</strong>
                        <span className="text-xs text-[var(--text-secondary)]">{predPace}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );

      case 'hr_zones':
        return (
          <section className="meteo-card panel-enter p-5 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                  <HeartPulse className="h-4 w-4 text-[var(--accent)]" />
                  Strefy Tętna ({profile.customHrZones?.length === 5 ? 'Własne' : 'Karvonen'}) i Tempa Treningowe
                </h3>
                <p className="font-mono-num text-xs text-[var(--text-muted)]">
                  HR spoczynkowe {profile.hrRest || 55} bpm · HR max {profile.hrMax || 185} bpm
                  {profile.customHrZones?.length === 5 ? ' · progi ustawione ręcznie' : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {!editingZones ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftZones(
                        profile.customHrZones?.length === 5
                          ? profile.customHrZones.map((z) => ({ ...z }))
                          : calculateDefaultHrZones(profile.hrRest, profile.hrMax)
                      );
                      setEditingZones(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] whitespace-nowrap shrink-0"
                  >
                    <Edit2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                    Edytuj strefy HR
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const sanitized = draftZones.map((z) => {
                          const zMin = Math.max(40, Math.min(230, Math.round(z.hrMin || 100)));
                          const zMax = Math.max(zMin, Math.min(235, Math.round(z.hrMax || zMin + 10)));
                          return { id: z.id, hrMin: zMin, hrMax: zMax };
                        });
                        onSaveProfile({ ...profile, customHrZones: sanitized });
                        setEditingZones(false);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Zapisz strefy
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSaveProfile({ ...profile, customHrZones: undefined });
                        setEditingZones(false);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                      title="Przywróć automatyczne obliczenia wg wzoru Karvonena"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Karvonen
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingZones(false)}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                    >
                      Anuluj
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onOpenSettingsTab('profile')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] whitespace-nowrap shrink-0"
                >
                  <Settings className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  Profil
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {trainingZones.map((z, idx) => {
                const draft = draftZones[idx];
                return (
                  <div key={z.id} className="flex flex-col justify-between gap-2 meteo-subcard p-3">
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-mono-num text-xs font-bold text-[var(--accent)]">{z.id}</span>
                        <span className="font-mono-num text-xs text-[var(--text-muted)]">{z.pctLabel}</span>
                      </div>
                      <div className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">{z.name}</div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                        <div
                          className={`h-full rounded-full ${z.barClass}`}
                          style={{
                            width:
                              z.id === 'Z1'
                                ? '55%'
                                : z.id === 'Z2'
                                ? '68%'
                                : z.id === 'Z3'
                                ? '80%'
                                : z.id === 'Z4'
                                ? '90%'
                                : '100%',
                          }}
                        />
                      </div>
                    </div>

                    <div className="border-t border-[var(--border-subtle)] pt-2">
                      {editingZones && draft ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={40}
                            max={230}
                            value={draft.hrMin}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10) || 0;
                              setDraftZones((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, hrMin: val } : item))
                              );
                            }}
                            aria-label={`${z.id} minimum bpm`}
                            className="font-mono-num w-full rounded border border-[var(--border-strong)] bg-[var(--surface-solid)] px-1.5 py-1 text-center text-xs font-bold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                          />
                          <span className="text-xs text-[var(--text-muted)]">–</span>
                          <input
                            type="number"
                            min={40}
                            max={235}
                            value={draft.hrMax}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10) || 0;
                              setDraftZones((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, hrMax: val } : item))
                              );
                            }}
                            aria-label={`${z.id} maksimum bpm`}
                            className="font-mono-num w-full rounded border border-[var(--border-strong)] bg-[var(--surface-solid)] px-1.5 py-1 text-center text-xs font-bold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                          />
                        </div>
                      ) : (
                        <div className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                          {z.hrMin}–{z.hrMax} bpm
                        </div>
                      )}
                      <div className="font-mono-num mt-1 text-xs text-[var(--text-secondary)]">
                        Tempo: {z.paceLabel}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
    }
  };

  return (
    <div id="centrum" className="flex flex-col gap-3.5 sm:gap-4">
      {/* Top Centrum Biegacza Summary Banner */}
      <section id="centrum-biegacza" className="meteo-card panel-enter p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-xl">
              <RunnerIcon className="h-5 w-5 text-[var(--accent)]" />
              Centrum Biegacza{profile.name ? ` · Cześć, ${profile.name}` : ''}
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {goldenWindow.badge} — {goldenWindow.text}
            </p>
          </div>

          <div
            className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2 ${scoreTone}`}
            title="Indeks warunków do biegania (1–10)"
          >
            <span className="text-xs font-medium opacity-80">Indeks warunków</span>
            <span className="font-mono-num text-lg font-bold">
              {runScore !== null ? `${runScore.toFixed(1)}/10` : '--/10'}
            </span>
            <span className="text-xs font-semibold">· {scoreStatusLabel}</span>
          </div>
        </div>
      </section>

      <div className={mobileMode ? 'grid grid-cols-1 gap-3.5 md:grid-cols-2' : 'grid grid-cols-1 gap-4 lg:grid-cols-2'}>
        {widgetOrder.map((widgetId, idx) => {
          const content = renderSportWidget(widgetId);
          if (!content) return null;
          const spanClass =
            widgetId === 'pace' || widgetId === 'hydration' ? 'md:col-span-1 lg:col-span-1' : 'md:col-span-2 lg:col-span-2';
          return (
            <ReorderableBlock
              key={widgetId}
              id={widgetId}
              group="sport-widgets"
              label={SPORT_WIDGET_LABELS[widgetId]}
              index={idx}
              total={widgetOrder.length}
              editMode={editLayoutMode}
              onMove={(dir) => onChangeWidgetOrder?.(moveArrayItem(widgetOrder, idx, dir))}
              onDropReorder={(dragId, targetId) =>
                onChangeWidgetOrder?.(reorderArrayById(widgetOrder, dragId as SportWidgetId, targetId as SportWidgetId))
              }
              className={spanClass}
            >
              {content}
            </ReorderableBlock>
          );
        })}
      </div>
    </div>
  );
}
