import { useMemo } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  POLAND_MAP_VIEWBOX,
  POLAND_VOIVODESHIPS,
  VOIVODESHIP_BY_ID,
  latLonToPolandMapPoint,
} from '../constants/polandMap';
import type {
  PolishAdminArea,
  RegionalAlertSeverity,
  RegionalWarningsState,
  VoivodeshipId,
  WarningScopeLevel,
} from '../types/meteo';
import {
  SEVERITY_LABELS,
  SEVERITY_RANK,
  formatPowiatDisplay,
  summarizeAlertsByProvince,
} from '../utils/rsoService';

interface PolandRsoMapWidgetProps {
  rsoState: RegionalWarningsState;
  currentLocationProvince: VoivodeshipId | null;
  currentLocationCoords?: { lat?: number; lon?: number };
  adminArea?: PolishAdminArea | null;
  warningScope?: WarningScopeLevel;
  scopedAlertsCount?: number;
  scopedSeverity?: RegionalAlertSeverity | null;
  extraAlertSeverity?: RegionalAlertSeverity | null;
  onRefresh: () => void;
}

function pickHigherSeverity(
  a: RegionalAlertSeverity | null | undefined,
  b: RegionalAlertSeverity | null | undefined
): RegionalAlertSeverity | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return SEVERITY_RANK[b] > SEVERITY_RANK[a] ? b : a;
}

function getProvinceFill(sev: RegionalAlertSeverity | null, isCurrent: boolean): string {
  if (!isCurrent) return '#ffffff';
  switch (sev) {
    case 'high':
      return 'rgba(220, 38, 38, 0.80)';
    case 'medium':
      return 'rgba(249, 115, 22, 0.78)';
    case 'low':
      return 'rgba(250, 204, 21, 0.82)';
    case 'info':
      return 'rgba(14, 165, 233, 0.60)';
    default:
      return 'rgba(2, 132, 199, 0.22)';
  }
}

function getProvinceStroke(sev: RegionalAlertSeverity | null, isCurrent: boolean): string {
  if (!isCurrent) return 'rgba(15, 23, 42, 0.22)';
  switch (sev) {
    case 'high':
      return '#dc2626';
    case 'medium':
      return '#ea580c';
    case 'low':
      return '#ca8a04';
    case 'info':
      return '#0284c7';
    default:
      return 'var(--accent)';
  }
}

function getSeverityBadgeClasses(sev: RegionalAlertSeverity | null): string {
  switch (sev) {
    case 'high':
      return 'border-red-500/40 bg-red-500/15 text-red-600 dark:text-red-400';
    case 'medium':
      return 'border-orange-500/40 bg-orange-500/15 text-orange-600 dark:text-orange-400';
    case 'low':
      return 'border-yellow-500/55 bg-yellow-400/20 text-yellow-800 dark:border-yellow-400/45 dark:bg-yellow-400/15 dark:text-yellow-300';
    case 'info':
      return 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300';
    default:
      return 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-secondary)]';
  }
}

export function PolandRsoMapWidget({
  rsoState,
  currentLocationProvince,
  currentLocationCoords,
  adminArea = null,
  warningScope = 'gmina',
  scopedAlertsCount,
  scopedSeverity = null,
  extraAlertSeverity = null,
  onRefresh,
}: PolandRsoMapWidgetProps) {
  const summaryByProvince = useMemo(() => summarizeAlertsByProvince(rsoState.alerts), [rsoState.alerts]);

  const cityMapPoint = useMemo(() => {
    if (
      currentLocationProvince &&
      typeof currentLocationCoords?.lat === 'number' &&
      typeof currentLocationCoords?.lon === 'number'
    ) {
      return latLonToPolandMapPoint(currentLocationCoords.lat, currentLocationCoords.lon);
    }
    return null;
  }, [currentLocationProvince, currentLocationCoords?.lat, currentLocationCoords?.lon]);

  const currentMeta = currentLocationProvince ? VOIVODESHIP_BY_ID[currentLocationProvince] : null;
  const currentSummary = currentLocationProvince ? summaryByProvince[currentLocationProvince] : null;
  const usesScopedStats = scopedAlertsCount !== undefined && currentLocationProvince !== null;
  const effectiveCount = usesScopedStats ? scopedAlertsCount : currentSummary?.count || 0;
  const effectiveCurrentSeverity = useMemo(() => {
    if (usesScopedStats) {
      return pickHigherSeverity(scopedAlertsCount > 0 ? scopedSeverity : null, extraAlertSeverity);
    }
    const rsoMax = currentSummary && currentSummary.count > 0 ? currentSummary.maxSeverity : null;
    return pickHigherSeverity(rsoMax, extraAlertSeverity);
  }, [usesScopedStats, scopedAlertsCount, scopedSeverity, currentSummary, extraAlertSeverity]);

  const regionDisplay = useMemo(() => {
    if (!currentMeta) return null;
    if (warningScope === 'gmina' && adminArea?.gminaName) {
      return `gm. ${adminArea.gminaName}`;
    }
    if (warningScope === 'powiat' && adminArea?.powiatName) {
      return formatPowiatDisplay(adminArea.powiatName);
    }
    return currentMeta.displayName;
  }, [currentMeta, warningScope, adminArea]);

  const regionTooltip = useMemo(() => {
    if (!currentMeta) return undefined;
    const parts = [`woj. ${currentMeta.displayName.toLowerCase()}`];
    if (adminArea?.powiatName) parts.push(formatPowiatDisplay(adminArea.powiatName));
    if (adminArea?.gminaName) parts.push(`gm. ${adminArea.gminaName}`);
    return parts.join(' · ');
  }, [currentMeta, adminArea]);

  const orderedProvinces = useMemo(() => {
    if (!currentLocationProvince) return POLAND_VOIVODESHIPS;
    return [
      ...POLAND_VOIVODESHIPS.filter((v) => v.id !== currentLocationProvince),
      ...POLAND_VOIVODESHIPS.filter((v) => v.id === currentLocationProvince),
    ];
  }, [currentLocationProvince]);

  const currentPinFill = effectiveCurrentSeverity
    ? getProvinceStroke(effectiveCurrentSeverity, true)
    : 'var(--accent)';

  return (
    <div className="meteo-card flex flex-col justify-between p-4">
      {/* Header */}
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Mapa ostrzeżeń RSO</h3>
          {rsoState.loading && (
            <p className="text-xs text-[var(--text-muted)]">Aktualizacja komunikatów...</p>
          )}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={rsoState.loading}
          title="Odśwież komunikaty RSO i IMGW"
          aria-label="Odśwież komunikaty RSO i IMGW"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${rsoState.loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Automatic active region readout */}
      <div className="mb-2 flex min-h-[22px] items-center justify-between gap-2 text-xs">
        {currentMeta && currentSummary ? (
          <>
            <span className="truncate font-semibold text-[var(--text-primary)]" title={regionTooltip}>
              Obszar: <span className="text-[var(--accent)]">{regionDisplay || currentMeta.displayName}</span>
            </span>
            <span
              className={`font-mono-num shrink-0 rounded-md border px-1.5 py-0.5 text-xs font-bold ${getSeverityBadgeClasses(
                effectiveCurrentSeverity
              )}`}
            >
              {effectiveCount > 0 || effectiveCurrentSeverity
                ? `${Math.max(effectiveCount, effectiveCurrentSeverity ? 1 : 0)} akt. · ${
                    effectiveCurrentSeverity ? SEVERITY_LABELS[effectiveCurrentSeverity] : ''
                  }`
                : 'Brak alertów'}
            </span>
          </>
        ) : (
          <span className="text-xs text-[var(--text-muted)]">
            Aktywny region dopasowywany automatycznie do lokalizacji.
          </span>
        )}
      </div>

      {/* Display-only SVG Map (auto-highlighted current province by warning degree, clean white other provinces) */}
      <div className="meteo-subcard relative overflow-hidden bg-slate-100/75 p-2 dark:bg-slate-900/45">
        <svg
          viewBox={POLAND_MAP_VIEWBOX}
          className="mx-auto block h-auto max-h-[245px] w-full select-none"
          role="img"
          aria-label={
            currentMeta
              ? `Mapa Polski — aktywnie podświetlone woj. ${currentMeta.displayName}`
              : 'Mapa województw Polski'
          }
        >
          {orderedProvinces.map((v) => {
            const isCurrent = currentLocationProvince === v.id;
            const sev = isCurrent ? effectiveCurrentSeverity : null;
            const fill = getProvinceFill(sev, isCurrent);
            const stroke = getProvinceStroke(sev, isCurrent);

            return (
              <path
                key={v.id}
                d={v.path}
                fill={fill}
                stroke={stroke}
                strokeWidth={isCurrent ? 2.6 : 1}
                strokeLinejoin="round"
              >
                {isCurrent && (
                  <title>
                    {effectiveCurrentSeverity
                      ? `${regionDisplay || v.displayName}: ${Math.max(effectiveCount, 1)} akt. (${SEVERITY_LABELS[effectiveCurrentSeverity]})`
                      : `${regionDisplay || v.displayName}: brak alertów`}
                  </title>
                )}
              </path>
            );
          })}

          {/* Exact pin for current city / GPS coordinates inside Poland */}
          {cityMapPoint && (
            <g pointerEvents="none">
              <circle
                cx={cityMapPoint.x}
                cy={cityMapPoint.y}
                r={5.5}
                fill={currentPinFill}
                stroke="#ffffff"
                strokeWidth={2}
              />
            </g>
          )}
        </svg>
      </div>

      {/* Warning degree legend */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs font-medium text-[var(--text-muted)]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs border border-yellow-600/50 bg-yellow-400" />
            1°
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs border border-orange-600/50 bg-orange-500" />
            2°
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs border border-red-700/50 bg-red-600" />
            3°
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs border border-sky-700/40 bg-sky-500" />
            Info
          </span>
        </div>
        {currentMeta && (
          <span className="inline-flex items-center gap-1">
            <span
              className="h-2 w-2 rounded-full border border-white"
              style={{ backgroundColor: currentPinFill }}
            />
            {warningScope === 'gmina' && adminArea?.gminaName
              ? 'Twoja gmina'
              : warningScope === 'powiat' && adminArea?.powiatName
              ? 'Twój powiat'
              : 'Twoje woj.'}
          </span>
        )}
      </div>
    </div>
  );
}
