import { ShieldAlert, ShieldCheck } from 'lucide-react';
import type { PolishAdminArea, RegionalAlert } from '../types/meteo';
import {
  formatAlertDateTime,
  formatAlertTargetSummary,
  isAlertOngoing,
  isSecurityAllClear,
} from '../utils/rsoService';

interface SecurityAlertsProps {
  alerts: RegionalAlert[];
  provinceName?: string;
  scopeLabel?: string;
  adminArea?: PolishAdminArea | null;
  nowTs?: number;
  className?: string;
}

function startMs(a: RegionalAlert): number {
  const t = Date.parse((a.validFrom || '').replace(' ', 'T'));
  return Number.isFinite(t) ? t : 0;
}

/**
 * Security / civil-protection communiqués from RSO/RCB (e.g. air attacks on Ukraine near the border, scrambled aircraft).
 * Deliberately separate from meteo warnings: not counted in the warnings badge and never mixed with air quality.
 */
export function SecurityAlerts({
  alerts,
  provinceName,
  scopeLabel,
  adminArea = null,
  nowTs = Date.now(),
  className = '',
}: SecurityAlertsProps) {
  if (alerts.length === 0) return null;

  const rows = alerts.map((a) => ({ a, allClear: isSecurityAllClear(a), ongoing: isAlertOngoing(a, nowTs) }));
  rows.sort((x, y) => {
    if (x.allClear !== y.allClear) return x.allClear ? 1 : -1; // active threats first
    return startMs(y.a) - startMs(x.a);
  });
  const hasActiveThreat = rows.some((r) => !r.allClear && r.ongoing);

  return (
    <div
      className={`meteo-card panel-enter flex flex-col p-4 sm:p-5 ${
        hasActiveThreat ? 'border border-red-500/45' : ''
      } ${className}`}
      data-testid="security-alerts"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
          {hasActiveThreat ? (
            <ShieldAlert className="h-4 w-4 text-red-500" />
          ) : (
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
          )}
          Alerty bezpieczeństwa (RCB)
          <span className="font-mono-num rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-xs font-semibold text-[var(--text-muted)]">
            {rows.length}
          </span>
        </h3>
        {(scopeLabel || provinceName) && (
          <span className="text-xs text-[var(--text-muted)]">
            {scopeLabel || `woj. ${provinceName!.toLowerCase()}`}
          </span>
        )}
      </div>

      <div className="thin-scroll max-h-[26rem] divide-y divide-[var(--border-subtle)] overflow-y-auto pr-1">
        {rows.map(({ a, allClear, ongoing }) => {
          const targetSummary = formatAlertTargetSummary(a, adminArea);
          return (
            <div key={a.id} className="py-3 text-xs first:pt-0 last:pb-0">
              <div className="flex items-start justify-between gap-2">
                <div className="font-semibold text-[var(--text-primary)]">{a.title}</div>
                <span
                  className={`shrink-0 rounded-md border px-1.5 py-0.5 text-xs font-semibold ${
                    allClear
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : ongoing
                      ? 'border-red-500/45 bg-red-500/10 text-red-700 dark:text-red-300'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-muted)]'
                  }`}
                >
                  {allClear ? 'Odwołanie' : ongoing ? 'Trwa teraz' : 'Zapowiedź'}
                </span>
              </div>
              {targetSummary && (
                <div className="mt-1 text-xs font-medium text-[var(--text-secondary)]">Obszar: {targetSummary}</div>
              )}
              {a.shortcut && <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">{a.shortcut}</p>}
              <div className="font-mono-num mt-1.5 flex flex-wrap gap-x-3 text-xs text-[var(--text-muted)]">
                <span>Od: {formatAlertDateTime(a.validFrom)}</span>
                <span>Do: {formatAlertDateTime(a.validTo)}</span>
              </div>
              {a.content && a.content !== a.shortcut && (
                <details className="mt-1.5 text-xs text-[var(--text-muted)]">
                  <summary className="cursor-pointer font-medium hover:text-[var(--text-primary)]">
                    Szczegóły komunikatu
                  </summary>
                  <div className="mt-1 whitespace-pre-line leading-relaxed text-[var(--text-secondary)]">{a.content}</div>
                </details>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
