import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ShieldAlert, Wind } from 'lucide-react';
import { VOIVODESHIP_BY_ID } from '../constants/polandMap';
import { ALERT_SEVERITY_PL } from '../constants/weather';
import type {
  PolishAdminArea,
  RegionalAlertSeverity,
  RegionalWarningsState,
  WarningScopeLevel,
  WarningsWidgetId,
  WeatherAlert,
  WeatherApiResponse,
} from '../types/meteo';
import {
  getCachedAlertTranslation,
  looksPolishText,
  translateAlertTextLocalPl,
  translateAlertToPolish,
} from '../utils/alertTranslator';
import { DEFAULT_WARNINGS_WIDGET_ORDER, moveArrayItem, reorderArrayById } from '../utils/layoutOrder';
import {
  SEVERITY_LABELS,
  SEVERITY_RANK,
  filterAlertsByScope,
  formatAlertDateTime,
  formatAlertTargetSummary,
  formatPowiatDisplay,
  isAlertOngoing,
  isNoticeCurrent,
  resolveLocationVoivodeship,
} from '../utils/rsoService';
import { alertMatchesLocation, getSmogWarning, translateAlertHeadlinePl } from '../utils/runnerMath';
import {
  buildLightningMapsUrl,
  fetchConvectiveStormTelemetry,
  type ConvectiveStormTelemetry,
} from '../utils/stormService';
import { AlertHazardBadge, mapWeatherApiSeverity } from './AlertHazardBadge';
import { PolandRsoMapWidget } from './PolandRsoMapWidget';
import { RegionalNotices } from './RegionalNotices';
import { SecurityAlerts } from './SecurityAlerts';
import { ModelHintsCard } from './ModelHintsCard';
import { buildSlipperyHint, buildStormHint } from '../utils/modelHints';
import { ReorderableBlock } from './ReorderableBlock';

interface WarningsSectionProps {
  weather: WeatherApiResponse | null;
  rsoState: RegionalWarningsState;
  onRefreshRso: () => void;
  stormTelemetry?: ConvectiveStormTelemetry | null;
  activeWarningsCount?: number;
  upcomingWarningsCount?: number;
  hasSevereWarning?: boolean;
  adminArea?: PolishAdminArea | null;
  warningScope?: WarningScopeLevel;
  onChangeWarningScope?: (scope: WarningScopeLevel) => void;
  verticalSidebar?: boolean;
  mobileMode?: boolean;
  widgetOrder?: WarningsWidgetId[];
  editLayoutMode?: boolean;
  onChangeWidgetOrder?: (next: WarningsWidgetId[]) => void;
}

const WARNINGS_WIDGET_LABELS: Record<WarningsWidgetId, string> = {
  rso_map: 'Mapa ostrzeżeń RSO / IMGW',
  meteo_alerts: 'Komunikaty i Ostrzeżenia Meteo',
  air_quality: 'Jakość powietrza (model)',
  model_hints: 'Burze i śliska nawierzchnia (prognoza modelowa)',
};

const WARNING_SCOPE_OPTIONS: { id: WarningScopeLevel; label: string; title: string }[] = [
  { id: 'gmina', label: 'Gmina', title: 'Ostrzeżenia dla Twojej gminy, miasta i powiatu' },
  { id: 'powiat', label: 'Powiat', title: 'Ostrzeżenia dla całego Twojego powiatu' },
  { id: 'voivodeship', label: 'Województwo', title: 'Wszystkie ostrzeżenia w całym województwie' },
];

export function WarningsSection({
  weather,
  rsoState,
  onRefreshRso,
  stormTelemetry: stormTelemetryProp,
  activeWarningsCount,
  upcomingWarningsCount,
  hasSevereWarning,
  adminArea = null,
  warningScope = 'gmina',
  onChangeWarningScope,
  verticalSidebar = false,
  mobileMode = false,
  widgetOrder = DEFAULT_WARNINGS_WIDGET_ORDER,
  editLayoutMode = false,
  onChangeWidgetOrder,
}: WarningsSectionProps) {
  const location = weather?.location;
  const current = weather?.current;
  const forecast = weather?.forecast;
  const alerts = weather?.alerts;

  const countryNorm = String(location?.country || '').toLowerCase().trim();
  const isPoland = !countryNorm || countryNorm.includes('poland') || countryNorm.includes('polska');

  const currentLocationProvince = useMemo(
    () => (isPoland && location ? resolveLocationVoivodeship(location) : null),
    [isPoland, location]
  );

  const now = new Date();
  const allHours = [
    ...(forecast?.forecastday?.[0]?.hour || []),
    ...(forecast?.forecastday?.[1]?.hour || []),
  ];
  const next24 = allHours.filter((h) => new Date(h.time) >= now).slice(0, 24);
  const frostSamples = [
    ...(current
      ? [
          {
            temp_c: current.temp_c,
            feelslike_c: current.feelslike_c,
            precip_mm: current.precip_mm,
            humidity: current.humidity,
            conditionText: current.condition?.text || '',
          },
        ]
      : []),
    ...next24.map((h) => ({
      temp_c: h.temp_c,
      feelslike_c: h.feelslike_c,
      precip_mm: h.precip_mm,
      humidity: h.humidity,
      conditionText: h.condition?.text || '',
    })),
  ];
  const minTemp24h =
    frostSamples.length > 0 ? Math.min(...frostSamples.map((s) => s.temp_c)) : null;
  const minFeels24h =
    frostSamples.length > 0 ? Math.min(...frostSamples.map((s) => s.feelslike_c)) : null;
  const hasWetFreeze = frostSamples.some(
    (s) =>
      s.temp_c <= 1 &&
      (s.precip_mm >= 0.1 ||
        s.humidity >= 88 ||
        /śnieg|deszcz|mżawk|marzn|rain|snow|sleet|drizzle|fog|mgł/i.test(s.conditionText))
  );

  const [localStormTelemetry, setLocalStormTelemetry] = useState<ConvectiveStormTelemetry | null>(null);
  const locLat = location?.lat;
  const locLon = location?.lon;
  const stormTelemetry = stormTelemetryProp !== undefined ? stormTelemetryProp : localStormTelemetry;

  useEffect(() => {
    if (stormTelemetryProp !== undefined) return;
    if (typeof locLat !== 'number' || typeof locLon !== 'number') {
      setLocalStormTelemetry(null);
      return;
    }
    const controller = new AbortController();
    void fetchConvectiveStormTelemetry(locLat, locLon, controller.signal).then((res) => {
      if (!controller.signal.aborted) {
        setLocalStormTelemetry(res);
      }
    });
    return () => controller.abort();
  }, [locLat, locLon, stormTelemetryProp]);

  const aqi = current?.air_quality?.['us-epa-index'] || 1;
  const pm25 = current?.air_quality?.pm2_5;
  const pm10 = current?.air_quality?.pm10;

  const rawAlertList = alerts?.alert || [];
  const relevantAlerts: WeatherAlert[] = useMemo(
    () =>
      location
        ? rawAlertList.filter((a) => {
            const m = alertMatchesLocation(a, location);
            return m === true || m === null;
          })
        : rawAlertList,
    [rawAlertList, location]
  );

  const [translatedMap, setTranslatedMap] = useState<Record<string, string>>({});

  useEffect(() => {
    const textsToTranslate = new Set<string>();
    for (const a of relevantAlerts) {
      const candidates = [a.event, a.headline, a.desc, a.note, a.instruction];
      for (const txt of candidates) {
        const clean = String(txt || '').trim();
        if (clean && !looksPolishText(clean)) {
          textsToTranslate.add(clean);
        }
      }
    }
    if (textsToTranslate.size === 0) return;

    let cancelled = false;
    const immediate: Record<string, string> = {};
    const toFetch: string[] = [];

    for (const text of textsToTranslate) {
      const cached = getCachedAlertTranslation(text);
      if (cached) immediate[text] = cached;
      else toFetch.push(text);
    }

    if (Object.keys(immediate).length > 0) {
      setTranslatedMap((prev) => ({ ...prev, ...immediate }));
    }

    if (toFetch.length === 0) return;

    void Promise.all(
      toFetch.map(async (orig) => {
        const tr = await translateAlertToPolish(orig);
        return [orig, tr] as const;
      })
    ).then((entries) => {
      if (cancelled) return;
      setTranslatedMap((prev) => {
        const next = { ...prev };
        for (const [orig, tr] of entries) {
          if (tr) next[orig] = tr;
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [relevantAlerts]);

  const filteredRsoAlerts = useMemo(() => {
    if (!isPoland || !currentLocationProvince) return [];
    return filterAlertsByScope(rsoState.alerts, {
      provinceId: currentLocationProvince,
      adminArea,
      scope: warningScope,
      userCoords: location ? { lat: location.lat, lon: location.lon } : undefined,
      userCityName: location?.name,
      dedupeByPhenomenon: true,
    });
  }, [rsoState.alerts, currentLocationProvince, isPoland, adminArea, warningScope, location]);

  const voivodeshipAlertsCount = useMemo(() => {
    if (!isPoland || !currentLocationProvince) return 0;
    return filterAlertsByScope(rsoState.alerts, {
      provinceId: currentLocationProvince,
      adminArea,
      scope: 'voivodeship',
      userCoords: location ? { lat: location.lat, lon: location.lon } : undefined,
      userCityName: location?.name,
      dedupeByPhenomenon: true,
    }).length;
  }, [rsoState.alerts, currentLocationProvince, isPoland, adminArea, location]);

  const hasRegionalAirAlert = isPoland && filteredRsoAlerts.some((a) => a.category === 'air');
  const smogAlert = getSmogWarning(aqi, pm25, pm10);

  const regionalSevTone = (sev: RegionalAlertSeverity) => {
    if (sev === 'high') {
      return 'border-red-500/40 bg-red-500/12 text-red-700 dark:text-red-300';
    }
    if (sev === 'medium') {
      return 'border-orange-500/40 bg-orange-500/12 text-orange-700 dark:text-orange-300';
    }
    if (sev === 'low') {
      return 'border-yellow-500/55 bg-yellow-400/20 text-yellow-800 dark:border-yellow-400/45 dark:bg-yellow-400/15 dark:text-yellow-300';
    }
    return 'border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-300';
  };

  const sevTone = (sev: string) => {
    if (sev === 'severe' || sev === 'extreme') {
      return 'border-red-500/40 bg-red-500/12 text-red-700 dark:text-red-300';
    }
    if (sev === 'moderate') {
      return 'border-orange-500/40 bg-orange-500/12 text-orange-700 dark:text-orange-300';
    }
    if (sev === 'minor') {
      return 'border-yellow-500/55 bg-yellow-400/20 text-yellow-800 dark:border-yellow-400/45 dark:bg-yellow-400/15 dark:text-yellow-300';
    }
    return 'border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-300';
  };

  const nowTs = now.getTime();

  // Other RSO communiqués (water, hydrology, roads...): shown in their own card, never counted as warnings.
  const provinceNotices = useMemo(() => {
    if (!isPoland || !currentLocationProvince) return [];
    const currentOnly = (rsoState.notices || []).filter((n) => isNoticeCurrent(n, nowTs));
    return filterAlertsByScope(currentOnly, {
      provinceId: currentLocationProvince,
      adminArea,
      scope: warningScope,
      userCoords: location ? { lat: location.lat, lon: location.lon } : undefined,
      userCityName: location?.name,
      dedupeByPhenomenon: false,
    });
  }, [rsoState.notices, currentLocationProvince, isPoland, nowTs, adminArea, warningScope, location]);
  // Security communiqués (RCB) get their own prominent card; everything else stays in "other notices".
  const securityAlerts = useMemo(() => provinceNotices.filter((n) => n.category === 'security'), [provinceNotices]);
  const otherNotices = useMemo(() => provinceNotices.filter((n) => n.category !== 'security'), [provinceNotices]);
  const ongoingWeatherAlertsCount = !isPoland
    ? relevantAlerts.filter((a) => {
        const effMs = a.effective ? new Date(a.effective).getTime() : NaN;
        const expMs = a.expires ? new Date(a.expires).getTime() : NaN;
        if (Number.isFinite(effMs) && effMs > nowTs) return false;
        if (Number.isFinite(expMs) && expMs < nowTs) return false;
        return true;
      }).length
    : 0;
  const upcomingWeatherAlertsCount = !isPoland
    ? relevantAlerts.filter((a) => {
        const effMs = a.effective ? new Date(a.effective).getTime() : NaN;
        return Number.isFinite(effMs) && effMs > nowTs;
      }).length
    : 0;

  const totalDisplayedAlerts = isPoland ? filteredRsoAlerts.length : relevantAlerts.length;
  const ongoingRsoCount = isPoland ? filteredRsoAlerts.filter((a) => isAlertOngoing(a, nowTs)).length : 0;
  const upcomingRsoCount = isPoland ? filteredRsoAlerts.length - ongoingRsoCount : upcomingWeatherAlertsCount;
  const ongoingDisplayedAlerts = isPoland ? ongoingRsoCount : ongoingWeatherAlertsCount;

  const THUNDER_CODES = [1087, 1273, 1276, 1279, 1282];
  const hasWeatherApiStormNow = !!(
    current &&
    (THUNDER_CODES.includes(current.condition?.code) ||
      /burz|thunder|lightning|wyładowa/i.test(current.condition?.text || ''))
  );
  const hasWeatherApiStorm24h = next24.some(
    (h) =>
      THUNDER_CODES.includes(h.condition?.code) ||
      /burz|thunder|lightning|wyładowa/i.test(h.condition?.text || '')
  );
  const hasImgwRsoStorm = filteredRsoAlerts.some((a) =>
    /burz|nawałnic|wyładowa|trąb/i.test(`${a.title} ${a.shortcut} ${a.content}`)
  );
  const hasWeatherApiAlertStorm = relevantAlerts.some((a) =>
    /thunder|storm|lightning|burz/i.test(`${a.event || ''} ${a.headline || ''} ${a.desc || ''}`)
  );
  const hasOpenMeteoStorm = !!(
    stormTelemetry &&
    (stormTelemetry.isStormNow ||
      stormTelemetry.hasWmoStorm24h ||
      stormTelemetry.hasUnlockedConvection24h ||
      stormTelemetry.convectiveRisk === 'high')
  );
  const isConvectiveModerate = !!(
    !hasWeatherApiStormNow &&
    !hasWeatherApiStorm24h &&
    !hasImgwRsoStorm &&
    !hasWeatherApiAlertStorm &&
    !hasOpenMeteoStorm &&
    stormTelemetry?.convectiveRisk === 'moderate'
  );
  const isConvectiveCapped = !!(
    !hasWeatherApiStormNow &&
    !hasWeatherApiStorm24h &&
    !hasImgwRsoStorm &&
    !hasWeatherApiAlertStorm &&
    !hasOpenMeteoStorm &&
    !isConvectiveModerate &&
    stormTelemetry?.isCapped
  );

  const stormHint = buildStormHint({
    isNow: !!(stormTelemetry?.isStormNow || hasWeatherApiStormNow),
    possible24h: hasOpenMeteoStorm || hasWeatherApiStorm24h,
    conducive: isConvectiveModerate,
    nextWindowLabel: stormTelemetry?.nextStormTimeIso
      ? new Date(stormTelemetry.nextStormTimeIso).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
      : null,
  });
  const slipperyHint = buildSlipperyHint({ minTemp24h, hasWetFreeze });

  const lightningMapsUrl = buildLightningMapsUrl(locLat, locLon);
  const extraWeatherAlertSeverity = useMemo<RegionalAlertSeverity | null>(() => {
    if (isPoland) return null;
    let highest: RegionalAlertSeverity | null = null;
    for (const a of relevantAlerts) {
      const expMs = a.expires ? new Date(a.expires).getTime() : NaN;
      if (Number.isFinite(expMs) && expMs < nowTs) continue;
      const mapped = mapWeatherApiSeverity(a.severity);
      if (!highest || SEVERITY_RANK[mapped] > SEVERITY_RANK[highest]) {
        highest = mapped;
      }
    }
    return highest;
  }, [isPoland, relevantAlerts, nowTs]);

  const scopedSeverity = useMemo<RegionalAlertSeverity | null>(() => {
    let highest: RegionalAlertSeverity | null = null;
    for (const a of filteredRsoAlerts) {
      if (!highest || SEVERITY_RANK[a.severity] > SEVERITY_RANK[highest]) {
        highest = a.severity;
      }
    }
    return highest;
  }, [filteredRsoAlerts]);

  const activeScopeBreadcrumb = useMemo(() => {
    if (!currentLocationProvince) return location ? location.name : 'Lokalizacja';
    const parts = [`Woj. ${VOIVODESHIP_BY_ID[currentLocationProvince].displayName}`];
    if (adminArea?.powiatName) parts.push(formatPowiatDisplay(adminArea.powiatName));
    if (adminArea?.gminaName) parts.push(`gm. ${adminArea.gminaName}`);
    return parts.join(' · ');
  }, [currentLocationProvince, adminArea, location]);

  const activeScopeShortLabel = useMemo(() => {
    if (!currentLocationProvince) return undefined;
    if (warningScope === 'gmina' && adminArea?.gminaName) {
      return `gm. ${adminArea.gminaName}`;
    }
    if (warningScope === 'powiat' && adminArea?.powiatName) {
      return formatPowiatDisplay(adminArea.powiatName);
    }
    return `woj. ${VOIVODESHIP_BY_ID[currentLocationProvince].displayName.toLowerCase()}`;
  }, [currentLocationProvince, warningScope, adminArea]);

  const rsoMapCard = (
    <PolandRsoMapWidget
      rsoState={rsoState}
      currentLocationProvince={currentLocationProvince}
      currentLocationCoords={location ? { lat: location.lat, lon: location.lon } : undefined}
      adminArea={adminArea}
      warningScope={warningScope}
      scopedAlertsCount={isPoland ? filteredRsoAlerts.length : undefined}
      scopedSeverity={isPoland ? scopedSeverity : undefined}
      extraAlertSeverity={extraWeatherAlertSeverity}
      onRefresh={onRefreshRso}
    />
  );

  const meteoAlertsCard = (
    <div className="meteo-card panel-enter flex flex-col p-4 sm:p-5">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
          <AlertTriangle className="h-4 w-4 text-amber-500" />
          Ostrzeżenia Meteo
        </h3>
        <span className="font-mono-num text-xs font-bold text-[var(--accent)]">
          {rsoState.loading
            ? '...'
            : ongoingDisplayedAlerts > 0 && upcomingRsoCount > 0
            ? `${ongoingDisplayedAlerts} aktywne · +${upcomingRsoCount} wkrótce`
            : upcomingRsoCount > 0 && ongoingDisplayedAlerts === 0
            ? `${upcomingRsoCount} wkrótce`
            : `${ongoingDisplayedAlerts} aktywne`}
        </span>
      </div>

      {/* Active region indicator + source metadata */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2 text-xs">
        <span className="font-semibold text-[var(--text-primary)]">{activeScopeBreadcrumb}</span>

        <span className="text-[var(--text-muted)]">
          {[rsoState.rsoLoaded ? 'RSO' : null, rsoState.imgwLoaded ? 'IMGW' : null, 'WeatherAPI']
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>

      {rsoState.loading && totalDisplayedAlerts === 0 ? (
        <div className="py-4 text-center text-xs text-[var(--text-muted)]">
          Pobieranie komunikatów RSO i IMGW-PIB...
        </div>
      ) : totalDisplayedAlerts === 0 ? (
        <div className="text-xs leading-relaxed text-[var(--text-secondary)]">
          {rsoState.error ? (
            rsoState.error
          ) : currentLocationProvince ? (
            warningScope === 'gmina' ? (
              `Brak aktywnych ostrzeżeń RSO i IMGW dla ${
                adminArea?.gminaName ? `gminy ${adminArea.gminaName}` : 'Twojej gminy'
              }.`
            ) : warningScope === 'powiat' ? (
              `Brak aktywnych ostrzeżeń RSO i IMGW dla ${
                adminArea?.powiatName ? formatPowiatDisplay(adminArea.powiatName) : 'Twojego powiatu'
              }.`
            ) : (
              `Brak aktywnych ostrzeżeń RSO, IMGW i meteo dla woj. ${VOIVODESHIP_BY_ID[currentLocationProvince].displayName.toLowerCase()}.`
            )
          ) : (
            'Brak aktywnych ostrzeżeń dla wybranej lokalizacji.'
          )}
          {isPoland && currentLocationProvince && warningScope !== 'voivodeship' && voivodeshipAlertsCount > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
              <span>
                W innych częściach woj. {VOIVODESHIP_BY_ID[currentLocationProvince].displayName.toLowerCase()} obowiązuje{' '}
                <strong className="font-mono-num text-[var(--text-primary)]">{voivodeshipAlertsCount}</strong>{' '}
                {voivodeshipAlertsCount === 1
                  ? 'ostrzeżenie'
                  : voivodeshipAlertsCount < 5
                  ? 'ostrzeżenia'
                  : 'ostrzeżeń'}
                .
              </span>
              {onChangeWarningScope && (
                <button
                  type="button"
                  onClick={() => onChangeWarningScope('voivodeship')}
                  className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  Pokaż całe województwo
                </button>
              )}
            </div>
          )}
          {rawAlertList.length > 0 && relevantAlerts.length === 0 && (
            <div className="mt-1 text-xs text-[var(--text-muted)]">
              (Alerty WeatherAPI z innych regionów zostały odfiltrowane)
            </div>
          )}
        </div>
      ) : (
        <div className="thin-scroll max-h-[30rem] divide-y divide-[var(--border-subtle)] overflow-y-auto pr-1">
          {isPoland ? (
            filteredRsoAlerts.map((alert) => {
              const provNames = alert.provinces
                .map((p) => VOIVODESHIP_BY_ID[p]?.displayName || p)
                .slice(0, 4)
                .join(', ');
              const extraProvs = alert.provinces.length > 4 ? ` +${alert.provinces.length - 4}` : '';
              const ongoing = isAlertOngoing(alert);
              const targetSummary = formatAlertTargetSummary(alert, adminArea);

              return (
                <div key={alert.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0 text-xs">
                  <div className="pt-0.5">
                    <AlertHazardBadge
                      text={`${alert.title} ${alert.shortcut} ${alert.content}`}
                      category={alert.category}
                      severity={alert.severity}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-[var(--text-primary)]">{alert.title}</div>
                      <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-xs font-bold ${regionalSevTone(alert.severity)}`}>
                        {SEVERITY_LABELS[alert.severity]}
                      </span>
                    </div>

                    <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                      <span className={ongoing ? 'font-semibold text-[var(--text-primary)]' : ''}>
                        {ongoing ? 'Trwa teraz' : 'Zbliża się'}
                      </span>
                      {alert.probability ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono-num">{alert.probability}%</span>
                        </>
                      ) : null}
                    </div>

                    <div className="mt-1 text-xs font-medium text-[var(--text-secondary)]">
                      Obszar: {provNames}
                      {extraProvs}
                      {targetSummary ? ` · ${targetSummary}` : ''}
                    </div>

                    {alert.shortcut && (
                      <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">{alert.shortcut}</p>
                    )}

                    <div className="font-mono-num mt-1.5 flex flex-wrap gap-x-3 text-xs text-[var(--text-muted)]">
                      <span>Od: {formatAlertDateTime(alert.validFrom)}</span>
                      <span>Do: {formatAlertDateTime(alert.validTo)}</span>
                    </div>

                    {alert.content && alert.content !== alert.shortcut && (
                      <details className="mt-1.5 text-xs text-[var(--text-muted)]">
                        <summary className="cursor-pointer font-medium hover:text-[var(--text-primary)]">
                          Szczegóły komunikatu
                        </summary>
                        <div className="mt-1 whitespace-pre-line leading-relaxed text-[var(--text-secondary)]">
                          {alert.content}
                        </div>
                      </details>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            relevantAlerts.map((a, idx) => {
              const sev = (a.severity || '').toLowerCase();
              const sevPl = ALERT_SEVERITY_PL[sev] || (sev === 'unknown' ? 'ostrzeżenie' : a.severity || 'alert');
              const origTitle = String(a.event || a.headline || '').trim();
              const origDesc = String(a.desc || a.note || '').trim();
              const origInstr = String(a.instruction || '').trim();

              const title = origTitle
                ? translatedMap[origTitle] || translateAlertHeadlinePl(translateAlertTextLocalPl(origTitle))
                : 'Ostrzeżenie';
              const desc = origDesc ? translatedMap[origDesc] || translateAlertTextLocalPl(origDesc) : '';
              const instr = origInstr ? translatedMap[origInstr] || translateAlertTextLocalPl(origInstr) : '';

              const eff = a.effective
                ? new Date(a.effective).toLocaleString('pl-PL', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '—';
              const exp = a.expires
                ? new Date(a.expires).toLocaleString('pl-PL', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '—';

              return (
                <div key={`wa-${idx}`} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0 text-xs">
                  <div className="pt-0.5">
                    <AlertHazardBadge
                      text={`${title} ${origTitle} ${desc} ${origDesc}`}
                      severity={mapWeatherApiSeverity(sev)}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-[var(--text-primary)]">{title}</div>
                      <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-xs font-bold ${sevTone(sev)}`}>{sevPl}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                      WeatherAPI{a.areas ? ` · ${a.areas}` : ''}
                    </div>
                    {desc && <p className="mt-1 whitespace-pre-line text-[var(--text-secondary)]">{desc}</p>}
                    {instr && <p className="mt-1 italic text-[var(--text-muted)]">{instr}</p>}
                    <div className="font-mono-num mt-1.5 flex flex-wrap gap-x-3 text-xs text-[var(--text-muted)]">
                      <span>Od: {eff}</span>
                      <span>Do: {exp}</span>
                    </div>
                    {(origDesc || origTitle) && (
                      <details className="mt-1.5 text-xs text-[var(--text-muted)]">
                        <summary className="cursor-pointer hover:text-[var(--text-primary)]">Pokaż oryginał</summary>
                        <div className="mt-1 whitespace-pre-line italic">
                          {origTitle}
                          {origDesc ? `\n${origDesc}` : ''}
                        </div>
                      </details>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );

  const airQualityCard = (
    <div className="meteo-card panel-enter flex flex-col justify-between p-4 sm:p-5">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
            <Wind className={`h-4 w-4 ${smogAlert.isElevated ? smogAlert.toneClass : 'text-[var(--text-muted)]'}`} />
            Jakość powietrza (model)
          </h3>
          <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${smogAlert.badgeBgClass}`}>
            {smogAlert.titleStatus}
          </span>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
          {smogAlert.message}
        </p>

        {hasRegionalAirAlert && (
          <p className="mt-2 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
            Obowiązuje oficjalny komunikat RSO/GIOŚ dotyczący jakości powietrza — szczegóły w karcie ostrzeżeń meteo.
          </p>
        )}

        <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[var(--text-secondary)]">Odczyt chwilowy (model)</span>
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">
              PM2.5: {pm25 !== undefined ? `${pm25.toFixed(1)}` : '—'} · PM10:{' '}
              {pm10 !== undefined ? `${pm10.toFixed(1)}` : '—'} µg/m³
            </span>
          </div>
          <div className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
            {smogAlert.pm10RefLabel}
          </div>
          <div className="font-mono-num mt-1 text-xs text-[var(--text-muted)]">
            Progi odniesienia PM10 (średnia 24h wg prawa): 50 dopuszcz. · 100 inform. · 150 alarmowy µg/m³
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-1.5 border-t border-[var(--border-subtle)] pt-2 text-xs text-[var(--text-muted)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            Ocena:{' '}
            <strong className="text-[var(--text-primary)]">
              {smogAlert.qualityLabel}
            </strong>
          </span>
          <span className="font-mono-num">US EPA {aqi}/6 (pyły i O₃)</span>
        </div>
        <p className="leading-relaxed">
          Szacunek modelowy (odczyt chwilowy). Oficjalne ostrzeżenia smogowe wydają wyłącznie RSO i GIOŚ.
        </p>
      </div>
    </div>
  );

  const hintsCard = (
    <ModelHintsCard
      storm={stormHint}
      slippery={slipperyHint}
      officialStormWarning={hasImgwRsoStorm || hasWeatherApiAlertStorm}
      lightningMapsUrl={lightningMapsUrl}
    />
  );

  const warningCards: Record<WarningsWidgetId, React.ReactNode> = {
    rso_map: rsoMapCard,
    meteo_alerts: meteoAlertsCard,
    air_quality: airQualityCard,
    model_hints: hintsCard,
  };

  const fallbackActiveCount = totalDisplayedAlerts;
  const resolvedActiveCount = activeWarningsCount ?? fallbackActiveCount;
  const resolvedUpcomingCount = upcomingWarningsCount ?? upcomingRsoCount;
  const resolvedSevere =
    hasSevereWarning ??
    (isPoland
      ? filteredRsoAlerts.some((a) => a.severity === 'high' || a.severity === 'medium')
      : relevantAlerts.some((a) => /severe|extreme/i.test(a.severity || '')));

  return (
    <section id="ostrzezenia" className="flex flex-col gap-3.5 sm:gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-[var(--text-primary)]">
            <ShieldAlert
              className={`h-4 w-4 ${
                resolvedActiveCount > 0 ? (resolvedSevere ? 'text-red-500' : 'text-amber-500') : 'text-amber-500'
              }`}
            />
            {mobileMode ? 'Ostrzeżenia i Zagrożenia' : 'Sekcja: Ostrzeżenia i Zagrożenia'}
          </h2>
          <span
            className={`font-mono-num inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-bold ${
              rsoState.loading && resolvedActiveCount === 0
                ? 'bg-[var(--surface-muted)] text-[var(--text-muted)]'
                : resolvedActiveCount > 0
                ? resolvedSevere
                  ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {resolvedActiveCount > 0 && (
              <span
                className={`h-1.5 w-1.5 rounded-full ${resolvedSevere ? 'bg-red-500' : 'bg-amber-500'} animate-pulse`}
              />
            )}
            {rsoState.loading && resolvedActiveCount === 0
              ? 'Sprawdzanie...'
              : resolvedActiveCount === 0
              ? '0 ostrzeżeń'
              : `${resolvedActiveCount} ${
                  resolvedActiveCount === 1
                    ? (ongoingRsoCount > 0 || !isPoland ? 'aktywne' : 'wystawione (wkrótce)')
                    : resolvedActiveCount >= 2 && resolvedActiveCount <= 4
                    ? (ongoingRsoCount === resolvedActiveCount ? 'aktywne' : 'ostrzeżenia')
                    : (ongoingRsoCount === resolvedActiveCount ? 'aktywnych' : 'ostrzeżeń')
                }`}
          </span>
          {resolvedUpcomingCount > 0 && ongoingRsoCount > 0 && (
            <span className="font-mono-num rounded-md bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text-muted)]">
              +{resolvedUpcomingCount} wkrótce
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isPoland && onChangeWarningScope && (
            <div
              role="group"
              aria-label="Dokładność obszaru ostrzeżeń"
              className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-0.5"
            >
              {WARNING_SCOPE_OPTIONS.map((opt) => {
                const active = warningScope === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.title}
                    onClick={() => onChangeWarningScope(opt.id)}
                    aria-pressed={active}
                    className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}
          {!mobileMode && !verticalSidebar && !onChangeWarningScope && (
            <span className="text-xs text-[var(--text-muted)]">
              Komunikaty RSO i IMGW-PIB (poza Polską: WeatherAPI) oraz ocena modelowa powietrza, burz i nawierzchni
            </span>
          )}
        </div>
      </div>

      <SecurityAlerts
        alerts={securityAlerts}
        provinceName={currentLocationProvince ? VOIVODESHIP_BY_ID[currentLocationProvince]?.displayName : undefined}
        scopeLabel={activeScopeShortLabel}
        adminArea={adminArea}
        nowTs={nowTs}
      />

      {verticalSidebar ? (
        <div className="flex flex-col gap-4">
          {widgetOrder.map((wid, idx) => (
            <ReorderableBlock
              key={wid}
              id={wid}
              group="warnings-widgets"
              label={WARNINGS_WIDGET_LABELS[wid]}
              index={idx}
              total={widgetOrder.length}
              editMode={editLayoutMode}
              onMove={(dir) => onChangeWidgetOrder?.(moveArrayItem(widgetOrder, idx, dir))}
              onDropReorder={(dragId, targetId) =>
                onChangeWidgetOrder?.(reorderArrayById(widgetOrder, dragId as WarningsWidgetId, targetId as WarningsWidgetId))
              }
            >
              {warningCards[wid]}
            </ReorderableBlock>
          ))}
          <RegionalNotices
            notices={otherNotices}
            provinceName={currentLocationProvince ? VOIVODESHIP_BY_ID[currentLocationProvince]?.displayName : undefined}
            scopeLabel={activeScopeShortLabel}
            adminArea={adminArea}
            nowTs={nowTs}
          />
        </div>
      ) : (
        <div
          className={
            mobileMode
              ? 'grid grid-cols-1 items-stretch gap-3.5 sm:grid-cols-2'
              : 'grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 lg:grid-cols-3'
          }
        >
          {widgetOrder.map((wid, idx) => {
            const spanClass = mobileMode
              ? wid === 'meteo_alerts' || wid === 'rso_map'
                ? 'sm:col-span-2'
                : ''
              : wid === 'meteo_alerts'
              ? 'md:col-span-2 lg:col-span-2'
              : '';
            return (
              <ReorderableBlock
                key={wid}
                id={wid}
                group="warnings-widgets"
                label={WARNINGS_WIDGET_LABELS[wid]}
                index={idx}
                total={widgetOrder.length}
                editMode={editLayoutMode}
                onMove={(dir) => onChangeWidgetOrder?.(moveArrayItem(widgetOrder, idx, dir))}
                onDropReorder={(dragId, targetId) =>
                  onChangeWidgetOrder?.(
                    reorderArrayById(widgetOrder, dragId as WarningsWidgetId, targetId as WarningsWidgetId)
                  )
                }
                className={spanClass}
              >
                {warningCards[wid]}
              </ReorderableBlock>
            );
          })}
          <RegionalNotices
            notices={otherNotices}
            provinceName={currentLocationProvince ? VOIVODESHIP_BY_ID[currentLocationProvince]?.displayName : undefined}
            scopeLabel={activeScopeShortLabel}
            adminArea={adminArea}
            nowTs={nowTs}
            className={mobileMode ? 'sm:col-span-2' : 'md:col-span-2 lg:col-span-1'}
          />
        </div>
      )}
    </section>
  );
}
