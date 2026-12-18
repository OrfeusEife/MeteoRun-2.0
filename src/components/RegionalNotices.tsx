import { Car, Droplets, Info, type LucideIcon } from 'lucide-react';
import type { PolishAdminArea, RegionalAlert, RegionalAlertCategory } from '../types/meteo';
import {
  CATEGORY_LABELS,
  formatAlertDateTime,
  formatAlertTargetSummary,
  isAlertOngoing,
} from '../utils/rsoService';

interface RegionalNoticesProps {
  notices: RegionalAlert[];
  provinceName?: string;
  scopeLabel?: string;
  adminArea?: PolishAdminArea | null;
  nowTs?: number;
  className?: string;
}

const CATEGORY_ICON: Partial<Record<RegionalAlertCategory, LucideIcon>> = {
  water: Droplets,
  hydro: Droplets,
  road: Car,
};

function noticeStartMs(n: RegionalAlert): number {
  const t = Date.parse((n.validFrom || '').replace(' ', 'T'));
  return Number.isFinite(t) ? t : 0;
}

/**
 * Other RSO communiqués for the selected voivodeship: everything that is not a meteo or air-quality warning
 * (drinking water, hydrology, roads, general safety...). Deliberately separate from the warnings:
 * no counters, no severity badge, no notifications.
 */
export function RegionalNotices({
  notices,
  provinceName,
  scopeLabel,
  adminArea = null,
  nowTs = Date.now(),
  className = '',
}: RegionalNoticesProps) {
  if (notices.length === 0) return null;

  // RSO alarms first, then the most recently started.
  const sorted = [...notices].sort((a, b) => {
    if (!!a.isRsoAlarm !== !!b.isRsoAlarm) return a.isRsoAlarm ? -1 : 1;
    return noticeStartMs(b) - noticeStartMs(a);
  });

  return (
    <div className={`meteo-card panel-enter flex flex-col p-4 sm:p-5 ${className}`} data-testid="regional-notices">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
          <Info className="h-4 w-4 text-sky-500" />
          Inne komunikaty RSO
          <span className="font-mono-num rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-xs font-semibold text-[var(--text-muted)]">
            {sorted.length}
          </span>
        </h3>
        {(scopeLabel || provinceName) && (
          <span className="text-xs text-[var(--text-muted)]">
            {scopeLabel || `woj. ${provinceName!.toLowerCase()}`}
          </span>
        )}
      </div>

      <div className="thin-scroll max-h-[24rem] divide-y divide-[var(--border-subtle)] overflow-y-auto pr-1">
        {sorted.map((n) => {
          const ongoing = isAlertOngoing(n, nowTs);
          const Icon = CATEGORY_ICON[n.category] ?? Info;
          const targetSummary = formatAlertTargetSummary(n, adminArea);
          return (
            <div key={n.id} className="py-3 first:pt-0 last:pb-0 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2">
                  <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                  <div className="font-semibold text-[var(--text-primary)]">{n.title}</div>
                </div>
                <span className="shrink-0 rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-xs font-semibold text-[var(--text-muted)]">
                  {ongoing ? 'Obowiązuje' : 'Zapowiedź'}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
                <span className="rounded-md border border-[var(--border-subtle)] px-1.5 py-0.5">
                  {CATEGORY_LABELS[n.category]}
                </span>
                {n.isRsoAlarm && (
                  <span className="rounded-md border border-amber-500/40 px-1.5 py-0.5 text-amber-600">Alarm RSO</span>
                )}
              </div>
              {targetSummary && (
                <div className="mt-1 text-xs font-medium text-[var(--text-secondary)]">Obszar: {targetSummary}</div>
              )}
              {n.shortcut && <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">{n.shortcut}</p>}
              <div className="font-mono-num mt-1.5 flex flex-wrap gap-x-3 text-xs text-[var(--text-muted)]">
                <span>Od: {formatAlertDateTime(n.validFrom)}</span>
                <span>Do: {formatAlertDateTime(n.validTo)}</span>
              </div>
              {n.content && n.content !== n.shortcut && (
                <details className="mt-1.5 text-xs text-[var(--text-muted)]">
                  <summary className="cursor-pointer font-medium hover:text-[var(--text-primary)]">
                    Szczegóły komunikatu
                  </summary>
                  <div className="mt-1 whitespace-pre-line leading-relaxed text-[var(--text-secondary)]">{n.content}</div>
                </details>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
