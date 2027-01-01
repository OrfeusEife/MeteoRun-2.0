export type RunType = 'easy' | 'tempo' | 'race';
export type ShoeSurface = 'Asfalt' | 'Trail' | 'Mieszane' | 'Startowe';
export type RaceSurface = 'asfalt' | 'trail' | 'mieszany' | 'bieznia';
export type StickyColor = 'yellow' | 'mint' | 'blue' | 'pink';
export type IconSetMode =
  | 'local'
  | 'google'
  | 'meteocons'
  | 'meteocons-line'
  | 'yrno'
  | 'tomorrow'
  | 'makin'
  | 'api';
export type LayoutMode = 'classic' | 'weather-first' | 'sidebar-left' | 'stacked' | 'compact';
export type SurfaceStyle = 'modern' | 'aero' | 'bento' | 'hud' | 'segment' | 'minimal';
export type MobileViewMode = 'auto' | 'always' | 'off';
export type MobileTabId = 'weather' | 'sport' | 'warnings';
export type StartSectionId = 'weather' | 'sport';
export type TextScaleId = 'standard' | 'large' | 'xlarge';

export type MainSectionId = 'sport' | 'weather' | 'warnings';

export type SportWidgetId =
  | 'pace'
  | 'hydration'
  | 'gear'
  | 'mileage'
  | 'training_plans'
  | 'analysis'
  | 'bests'
  | 'races_notes'
  | 'shoes'
  | 'predictor'
  | 'hr_zones';

export type WeatherMainWidgetId = 'hero' | 'hourly' | 'daily' | 'telemetry_grid';

export type WeatherTelemetryWidgetId =
  | 'wind_rose'
  | 'pressure'
  | 'day_length'
  | 'air_quality'
  | 'moon'
  | 'uv'
  | 'visibility'
  | 'precip_chart'
  | 'temp_chart';

export type WarningsWidgetId = 'rso_map' | 'meteo_alerts' | 'air_quality' | 'model_hints';

export interface DashboardOrderConfig {
  sections?: MainSectionId[] | null;
  sportWidgets: SportWidgetId[];
  weatherMainWidgets: WeatherMainWidgetId[];
  weatherTelemetryWidgets: WeatherTelemetryWidgetId[];
  warningsWidgets: WarningsWidgetId[];
}

export type ThemeId = 'auto' | 'light' | 'dark' | 'amoled';

export interface ThemeOption {
  name: string;
  value: ThemeId;
  emoji: string;
  isDark: boolean;
}

export type HrZoneId = 'Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5';

export interface CustomHrZone {
  id: HrZoneId;
  hrMin: number;
  hrMax: number;
}

export interface RunnerProfile {
  name: string;
  gender: 'M' | 'K';
  weight: number;
  height: number;
  hrRest: number;
  hrMax: number;
  easyPace: string;
  customHrZones?: CustomHrZone[];
}

export interface RunnerRecords {
  d1k: string;
  d3k: string;
  d5k: string;
  d10k: string;
  d21k: string;
  d42k: string;
}

export interface RunnerShoe {
  id: string;
  name: string;
  surface: ShoeSurface | string;
  initialKm: number;
  maxKm: number;
  retired: boolean;
}

export interface RunnerRace {
  id: string;
  name: string;
  date: string;
  distKm: number;
  type: RaceSurface | string;
  paid: boolean;
  target: string;
}

export type ActivitySource = 'manual' | 'gpx' | 'tcx' | 'fit' | 'csv';

export interface LapSplit {
  kmMarker: number;
  sec: number;
  paceSec: number;
  avgHr?: number;
  elevationGain?: number;
  elevationLoss?: number;
}

export interface TrackPoint {
  lat: number;
  lon: number;
  ele?: number;
  hr?: number;
  timeMs?: number;
  distKm?: number;
}

export interface HrSample {
  sec: number;
  km?: number;
  hr: number;
  ele?: number;
}

export interface RunnerRun {
  id: string;
  km: number;
  timeStr: string;
  sec: number;
  paceSec: number;
  date: string;
  type: RunType;
  shoeId: string;
  title?: string;
  rpe?: number;
  notes?: string;
  avgHr?: number;
  maxHr?: number;
  elevGainM?: number;
  avgCadence?: number;
  calories?: number;
  source?: ActivitySource;
  importHash?: string;
  splits?: LapSplit[];
  trackPoints?: TrackPoint[];
  hrSamples?: HrSample[];
}

export interface ParsedActivityCandidate {
  tempId: string;
  fileName: string;
  title: string;
  date: string;
  km: number;
  timeStr: string;
  sec: number;
  paceSec: number;
  type: RunType;
  sportRaw?: string;
  isRunningSport: boolean;
  avgHr?: number;
  maxHr?: number;
  elevGainM?: number;
  avgCadence?: number;
  calories?: number;
  source: ActivitySource;
  importHash: string;
  isDuplicate: boolean;
  splits?: LapSplit[];
  trackPoints?: TrackPoint[];
  hrSamples?: HrSample[];
}

export type BaseYearlyKm = Record<number, number>;

export interface WeatherCondition {
  code: number;
  text: string;
  icon: string;
}

export interface WeatherAirQuality {
  pm2_5?: number;
  pm10?: number;
  'us-epa-index'?: number;
}

export interface WeatherHour {
  time: string;
  temp_c: number;
  feelslike_c: number;
  wind_kph: number;
  wind_degree?: number;
  gust_kph?: number;
  pressure_mb?: number;
  precip_mm: number;
  chance_of_rain?: number;
  humidity: number;
  dewpoint_c?: number;
  is_day: number;
  condition: WeatherCondition;
}

export interface WeatherAstro {
  sunrise: string;
  sunset: string;
  moonrise: string;
  moonset: string;
  moon_phase: string;
  /** Procent oświetlenia tarczy księżyca (0-100); wyliczane, gdy dostawca nie podaje. */
  moon_illumination?: number;
  /** Dzień synodycznego cyklu księżyca (1-30); wyliczane. */
  moon_cycle_day?: number;
}

export interface WeatherForecastDay {
  date: string;
  day: {
    maxtemp_c: number;
    mintemp_c: number;
    maxwind_kph: number;
    totalprecip_mm: number;
    daily_chance_of_rain?: number;
    condition: WeatherCondition;
  };
  astro: WeatherAstro;
  hour: WeatherHour[];
}

export interface WeatherAlert {
  headline?: string;
  event?: string;
  severity?: string;
  areas?: string;
  area?: string;
  desc?: string;
  note?: string;
  instruction?: string;
  effective?: string;
  expires?: string;
}

export interface WeatherApiResponse {
  location: {
    name: string;
    region: string;
    country: string;
    lat?: number;
    lon?: number;
    tz_id: string;
    localtime?: string;
  };
  current: {
    temp_c: number;
    feelslike_c: number;
    wind_kph: number;
    wind_degree?: number;
    gust_kph?: number;
    pressure_mb: number;
    precip_mm: number;
    humidity: number;
    cloud?: number;
    vis_km?: number;
    dewpoint_c?: number;
    uv: number;
    is_day: number;
    condition: WeatherCondition;
    air_quality?: WeatherAirQuality;
  };
  forecast: {
    forecastday: WeatherForecastDay[];
  };
  alerts?: {
    alert?: WeatherAlert[];
  };
  /** Id dostawcy, który zwrócił dane (patrz utils/weatherProviders.ts). */
  provider?: string;
}

export interface BackupPayload {
  app: 'MeteoRun';
  version: number;
  exportedAt: string;
  data: {
    profile?: RunnerProfile;
    records?: RunnerRecords;
    shoes?: RunnerShoe[];
    races?: RunnerRace[];
    runs?: RunnerRun[];
    trainingPlans?: LocalTrainingPlan[];
    baseKm?: BaseYearlyKm;
    sticky?: {
      text: string;
      color: StickyColor;
    };
    preferences?: {
      theme?: ThemeId;
      iconSet?: IconSetMode;
      layout?: LayoutMode;
      surfaceStyle?: SurfaceStyle;
      mobileView?: MobileViewMode;
      startSection?: StartSectionId;
      textScale?: TextScaleId;
      bgAnim?: string;
      lastCity?: string;
      orderConfig?: DashboardOrderConfig;
    };
  };
}

export type VoivodeshipId =
  | 'dolnoslaskie'
  | 'kujawsko-pomorskie'
  | 'lubelskie'
  | 'lubuskie'
  | 'lodzkie'
  | 'malopolskie'
  | 'mazowieckie'
  | 'opolskie'
  | 'podkarpackie'
  | 'podlaskie'
  | 'pomorskie'
  | 'slaskie'
  | 'swietokrzyskie'
  | 'warminsko-mazurskie'
  | 'wielkopolskie'
  | 'zachodniopomorskie';

export type RegionalAlertSeverity = 'high' | 'medium' | 'low' | 'info';

export type RegionalAlertCategory = 'meteo' | 'hydro' | 'air' | 'road' | 'general' | 'water' | 'security';

export type WarningScopeLevel = 'gmina' | 'powiat' | 'voivodeship';

export interface PolishAdminArea {
  voivodeshipId: VoivodeshipId;
  voivodeshipName: string;
  powiatName: string;
  gminaName: string;
  teryt4: string;
  teryt6: string;
  source: 'uldk' | 'fallback';
}

export interface RegionalAlert {
  id: string;
  source: 'RSO' | 'IMGW-Meteo' | 'IMGW-Hydro' | 'RSO + IMGW';
  category: RegionalAlertCategory;
  title: string;
  shortcut: string;
  content: string;
  severity: RegionalAlertSeverity;
  degree?: number;
  isRsoAlarm?: boolean;
  provinces: VoivodeshipId[];
  terytCodes?: string[];
  targetCounties?: string[];
  /** Powiat names grouped by the voivodeship they were listed under ('*' = not attributed). Needed because powiat names repeat across voivodeships (e.g. tomaszowski). */
  targetCountiesByProvince?: Record<string, string[]>;
  targetMunicipalities?: string[];
  latitude?: number;
  longitude?: number;
  validFrom: string;
  validTo: string;
  probability?: string;
  office?: string;
  riverName?: string;
  locationName?: string;
}

export interface RegionalWarningsState {
  alerts: RegionalAlert[];
  /** Other RSO communiqués (water, hydrology, roads, general...). Kept apart from alerts so they never affect counters, badges or notifications. */
  notices: RegionalAlert[];
  loading: boolean;
  fetchedAt: string | null;
  rsoLoaded: boolean;
  imgwLoaded: boolean;
  error: string | null;
}

export type NotificationCategory = 'alert' | 'workout' | 'gear' | 'system' | 'ai';

export interface AppNotification {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  severity?: 'info' | 'success' | 'warn' | 'danger';
  targetTab?: MobileTabId;
}

export type PlanSurface = 'road' | 'trail' | 'mixed';
export type PlanGoalType = 'race' | 'base' | 'recovery' | 'detraining' | 'illness_return' | 'injury_return';

export interface PlannedWorkout {
  id: string;
  dayLabel: string;
  date?: string;
  title: string;
  detail: string;
  zoneTag: string;
  targetKm?: number;
  targetElevM?: number;
  completed?: boolean;
}

export interface PlannedWeek {
  weekNumber: number;
  phaseName: string;
  startDate?: string;
  endDate?: string;
  isRecoveryWeek?: boolean;
  totalKm: number;
  totalElevM?: number;
  workouts: PlannedWorkout[];
}

export interface LocalTrainingPlan {
  id: string;
  createdAt: string;
  startDate?: string;
  goalType?: PlanGoalType;
  surface: PlanSurface;
  distanceKm: number;
  distanceLabel: string;
  weeksCount: number;
  daysPerWeek: number;
  targetTimeStr: string;
  targetPaceLabel: string;
  targetElevationM?: number | null;
  assessmentSummary: string;
  gearAdvice: string;
  weeks: PlannedWeek[];
}


