import type {
  DashboardOrderConfig,
  LayoutMode,
  MainSectionId,
  SportWidgetId,
  WarningsWidgetId,
  WeatherMainWidgetId,
  WeatherTelemetryWidgetId,
} from '../types/meteo';

export const DEFAULT_SECTION_ORDER_BY_LAYOUT: Record<LayoutMode, MainSectionId[]> = {
  classic: ['sport', 'weather', 'warnings'],
  'weather-first': ['weather', 'warnings', 'sport'],
  'sidebar-left': ['warnings', 'weather', 'sport'],
  stacked: ['weather', 'sport', 'warnings'],
  compact: ['weather', 'warnings', 'sport'],
};

export const DEFAULT_SPORT_WIDGET_ORDER: SportWidgetId[] = [
  'pace',
  'hydration',
  'gear',
  'mileage',
  'training_plans',
  'analysis',
  'bests',
  'races_notes',
  'shoes',
  'predictor',
  'hr_zones',
];

export const DEFAULT_WEATHER_MAIN_ORDER: WeatherMainWidgetId[] = [
  'hero',
  'hourly',
  'daily',
  'telemetry_grid',
];

export const DEFAULT_WEATHER_TELEMETRY_ORDER: WeatherTelemetryWidgetId[] = [
  'wind_rose',
  'pressure',
  'day_length',
  'air_quality',
  'moon',
  'uv',
  'visibility',
  'precip_chart',
  'temp_chart',
];

export const DEFAULT_WARNINGS_WIDGET_ORDER: WarningsWidgetId[] = [
  'rso_map',
  'meteo_alerts',
  'air_quality',
  'model_hints',
];

export const DEFAULT_ORDER_CONFIG: DashboardOrderConfig = {
  sections: null,
  sportWidgets: DEFAULT_SPORT_WIDGET_ORDER,
  weatherMainWidgets: DEFAULT_WEATHER_MAIN_ORDER,
  weatherTelemetryWidgets: DEFAULT_WEATHER_TELEMETRY_ORDER,
  warningsWidgets: DEFAULT_WARNINGS_WIDGET_ORDER,
};

function mergeOrder<T extends string>(saved: unknown, defaults: readonly T[]): T[] {
  if (!Array.isArray(saved)) return [...defaults];
  const validSet = new Set<string>(defaults);
  const unique = saved.filter((id): id is T => typeof id === 'string' && validSet.has(id));
  const deduped = Array.from(new Set(unique));
  for (const def of defaults) {
    if (!deduped.includes(def)) deduped.push(def);
  }
  return deduped;
}

export function normalizeOrderConfig(raw?: Partial<DashboardOrderConfig> | null): DashboardOrderConfig {
  const allSections: MainSectionId[] = ['sport', 'weather', 'warnings'];
  const sections =
    Array.isArray(raw?.sections) && raw.sections.length > 0
      ? mergeOrder<MainSectionId>(raw.sections, allSections)
      : null;

  return {
    sections,
    sportWidgets: mergeOrder(raw?.sportWidgets, DEFAULT_SPORT_WIDGET_ORDER),
    weatherMainWidgets: mergeOrder(raw?.weatherMainWidgets, DEFAULT_WEATHER_MAIN_ORDER),
    weatherTelemetryWidgets: mergeOrder(raw?.weatherTelemetryWidgets, DEFAULT_WEATHER_TELEMETRY_ORDER),
    warningsWidgets: mergeOrder(raw?.warningsWidgets, DEFAULT_WARNINGS_WIDGET_ORDER),
  };
}

export function moveArrayItem<T>(list: readonly T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) {
    return [...list];
  }
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

export function reorderArrayById<T>(list: readonly T[], draggedId: T, targetId: T): T[] {
  if (draggedId === targetId) return [...list];
  const fromIdx = list.indexOf(draggedId);
  const toIdx = list.indexOf(targetId);
  if (fromIdx < 0 || toIdx < 0) return [...list];
  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}
