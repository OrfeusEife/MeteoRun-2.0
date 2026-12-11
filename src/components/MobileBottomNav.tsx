import { AlertTriangle, CloudSun } from 'lucide-react';
import type { MobileTabId } from '../types/meteo';
import { RunnerIcon } from './RunnerIcon';

interface MobileBottomNavProps {
  activeTab: MobileTabId;
  onSelectTab: (tab: MobileTabId) => void;
  alertCount?: number;
  hasSevereAlert?: boolean;
}

export function MobileBottomNav({
  activeTab,
  onSelectTab,
  alertCount = 0,
  hasSevereAlert = false,
}: MobileBottomNavProps) {
  const items: {
    id: MobileTabId;
    label: string;
    renderIcon: (className: string) => React.ReactNode;
    badge?: number;
  }[] = [
    {
      id: 'weather',
      label: 'Pogoda',
      renderIcon: (cls) => <CloudSun className={cls} />,
    },
    {
      id: 'sport',
      label: 'Biegacz',
      renderIcon: (cls) => <RunnerIcon className={cls} />,
    },
    {
      id: 'warnings',
      label: 'Ostrzeżenia',
      renderIcon: (cls) => <AlertTriangle className={cls} />,
      badge: alertCount > 0 ? alertCount : undefined,
    },
  ];

  return (
    <nav
      aria-label="Nawigacja sekcji"
      className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] px-3 pt-1.5 shadow-[0_-6px_24px_rgba(15,23,42,0.08)]"
    >
      <div className="mx-auto grid max-w-xl grid-cols-3 gap-1.5">
        {items.map(({ id, label, renderIcon, badge }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-h-[50px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-xs font-semibold transition-all touch-manipulation ${
                isActive
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                {renderIcon(`h-5 w-5 transition-transform ${isActive ? 'scale-105' : ''}`)}
                {badge !== undefined && (
                  <>
                    <span
                      className={`absolute -top-1.5 -right-2.5 h-4 w-4 rounded-full animate-ping opacity-75 ${
                        hasSevereAlert ? 'bg-red-500' : 'bg-amber-500'
                      }`}
                    />
                    <span
                      className={`font-mono-num absolute -top-1.5 -right-2.5 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1 text-xs leading-none font-bold text-white shadow-xs ${
                        hasSevereAlert ? 'bg-red-500' : 'bg-amber-500'
                      }`}
                    >
                      {badge > 9 ? '9+' : badge}
                    </span>
                  </>
                )}
              </span>
              <span className="leading-none">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
