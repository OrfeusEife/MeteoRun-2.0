export type RunType = 'easy' | 'tempo' | 'race';
export type ShoeSurface = 'Asfalt' | 'Trail' | 'Mieszane' | 'Startowe';
export type RaceSurface = 'asfalt' | 'trail' | 'mieszany' | 'bieznia';
export type StickyColor = 'yellow' | 'mint' | 'blue' | 'pink';
export type IconSetMode = 'local' | 'api';

export type ThemeId =
  | 'auto'
  | 'light'
  | 'dark'
  | 'matrix'
  | 'hubba-bubba'
  | 'forest'
  | 'space'
  | 'desert'
  | 'rainy-day'
  | 'spring'
  | 'summer'
  | 'autumn'
  | 'winter'
  | 'christmas'
  | 'easter'
  | 'birthday'
  | 'disco'
  | 'ocean'
  | 'sunset'
  | 'neon'
  | 'retro'
  | 'galaxy'
  | 'candy'
  | 'monochrome'
  | 'amber';

export interface ThemeOption {
  name: string;
  value: ThemeId;
  emoji: string;
  isDark: boolean;
}

export interface RunnerProfile {
  name: string;
  gender: 'M' | 'K';
  weight: number;
  height: number;
  hrRest: number;
  hrMax: number;
  easyPace: string;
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

export interface RunnerRun {
  id: string;
  km: number;
  timeStr: string;
  sec: number;
  paceSec: number;
  date: string;
  type: RunType;
  shoeId: string;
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
  precip_mm: number;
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
    baseKm?: BaseYearlyKm;
    sticky?: {
      text: string;
      color: StickyColor;
    };
    preferences?: {
      theme?: ThemeId;
      iconSet?: IconSetMode;
      bgAnim?: string;
      lastCity?: string;
    };
  };
}
