import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCheck,
  Footprints,
  Info,
  Music,
  Play,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AppNotification, MobileTabId, NotificationCategory } from '../types/meteo';
import {
  NOTIFICATION_SOUND_OPTIONS,
  clearCustomNotificationAudio,
  getCustomNotificationAudio,
  getNotificationSoundPreset,
  playNotificationChime,
  saveCustomNotificationAudio,
  setNotificationSoundPreset,
  type NotificationSoundPreset,
} from '../utils/notificationSound';

interface NotificationCenterProps {
  notifications: AppNotification[];
  isMobileUi?: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onMarkAllRead: () => void;
  onMarkRead: (id: string) => void;
  onClearAll: () => void;
  onNavigateTab: (tab: MobileTabId) => void;
}

type FilterMode = 'all' | 'alerts' | 'workouts';

function formatRelTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Przed chwilą';
  if (diffMin < 60) return `${diffMin} min temu`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} godz. temu`;
  return new Date(iso).toLocaleDateString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function categoryIcon(cat: NotificationCategory, severity?: AppNotification['severity']) {
  if (cat === 'alert') {
    const tone =
      severity === 'danger'
        ? 'text-red-500'
        : severity === 'warn'
        ? 'text-amber-500'
        : 'text-sky-500';
    return <AlertTriangle className={`h-4 w-4 shrink-0 ${tone}`} />;
  }
  if (cat === 'workout') return <Activity className="h-4 w-4 shrink-0 text-emerald-500" />;
  if (cat === 'gear') return <Footprints className="h-4 w-4 shrink-0 text-[var(--accent)]" />;
  if (cat === 'ai') return <Sparkles className="h-4 w-4 shrink-0 text-violet-500" />;
  return <Info className="h-4 w-4 shrink-0 text-[var(--accent)]" />;
}

export function NotificationCenter({
  notifications,
  isMobileUi = false,
  soundEnabled,
  onToggleSound,
  onMarkAllRead,
  onMarkRead,
  onClearAll,
  onNavigateTab,
}: NotificationCenterProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [soundPickerOpen, setSoundPickerOpen] = useState(false);
  const [soundPreset, setSoundPresetState] = useState<NotificationSoundPreset>(() => getNotificationSoundPreset());
  const [customAudioName, setCustomAudioName] = useState<string | null>(() => getCustomNotificationAudio()?.name || null);
  const [soundUploadError, setSoundUploadError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);
  const hasUrgentUnread = useMemo(
    () => notifications.some((n) => !n.read && (n.severity === 'danger' || n.severity === 'warn')),
    [notifications]
  );

  const visibleItems = useMemo(() => {
    if (filter === 'alerts') return notifications.filter((n) => n.category === 'alert');
    if (filter === 'workouts') {
      return notifications.filter((n) => n.category === 'workout' || n.category === 'gear' || n.category === 'ai');
    }
    return notifications;
  }, [notifications, filter]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Powiadomienia${unreadCount > 0 ? ` (${unreadCount} nieprzeczytane)` : ''}`}
        aria-expanded={open}
        className={`relative inline-flex cursor-pointer items-center justify-center rounded-lg border transition-colors ${
          open
            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
            : hasUrgentUnread
            ? 'border-red-500/60 bg-red-500/10 text-red-600 dark:text-red-400 hover:border-red-500'
            : unreadCount > 0
            ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--accent)] hover:border-[var(--accent)]'
            : 'border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-primary)] hover:border-[var(--accent)]'
        } ${isMobileUi ? 'h-9 w-9 p-0' : 'h-8.5 w-8.5 p-0 sm:h-9 sm:w-9'}`}
        title="Centrum powiadomień"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <>
            <span
              className={`absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full animate-ping opacity-75 ${
                hasUrgentUnread ? 'bg-red-500' : 'bg-[var(--accent)]'
              }`}
            />
            <span
              className={`font-mono-num absolute -top-1.5 -right-1.5 inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1 text-xs leading-none font-bold text-white shadow-xs ${
                hasUrgentUnread ? 'bg-red-500' : 'bg-[var(--accent)]'
              }`}
            >
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          </>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Powiadomienia"
          className={`z-50 mt-2 flex flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-solid)] text-[var(--text-primary)] shadow-2xl ${
            isMobileUi
              ? 'fixed inset-x-3 top-14 max-h-[75vh]'
              : 'absolute right-0 top-full w-[380px] max-h-[72vh]'
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[var(--accent)]" />
              <span className="text-sm font-bold">Powiadomienia</span>
              {unreadCount > 0 && (
                <span className="font-mono-num rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-xs font-bold text-[var(--accent)]">
                  {unreadCount} nowe
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSoundPickerOpen((v) => !v)}
                aria-expanded={soundPickerOpen}
                title="Zmień dźwięk powiadomienia"
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold transition-colors ${
                  soundPickerOpen
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Music className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Melodia</span>
              </button>
              <button
                type="button"
                onClick={onToggleSound}
                aria-pressed={soundEnabled}
                aria-label={soundEnabled ? 'Wycisz dźwięk powiadomień' : 'Włącz dźwięk powiadomień'}
                title={soundEnabled ? 'Dźwięk powiadomień włączony (kliknij, aby wyciszyć)' : 'Dźwięk powiadomień wyciszony (kliknij, aby włączyć)'}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold transition-colors ${
                  soundEnabled
                    ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span>{soundEnabled ? 'Dźwięk' : 'Wyciszono'}</span>
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Zamknij powiadomienia"
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {soundPickerOpen && (
            <div className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)]/70 px-3.5 py-2.5 text-xs">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  Wybierz dźwięk powiadomienia
                </span>
                <button
                  type="button"
                  onClick={() => playNotificationChime('warn', { force: true })}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2 py-0.5 text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)]"
                >
                  <Play className="h-2.5 w-2.5" />
                  Testuj
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {NOTIFICATION_SOUND_OPTIONS.map((opt) => {
                  const active = soundPreset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSoundUploadError(null);
                        setNotificationSoundPreset(opt.id);
                        setSoundPresetState(opt.id);
                        if (!soundEnabled) onToggleSound();
                        playNotificationChime('warn', { force: true });
                      }}
                      title={opt.desc}
                      className={`rounded-lg border px-2 py-1 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border-subtle)] pt-2">
                <label className="relative inline-flex cursor-pointer items-center gap-1.5 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]">
                  <Upload className="h-3 w-3 text-[var(--accent)]" />
                  <span>{customAudioName ? `Zmień plik (${customAudioName})` : 'Własny dźwięk (MP3/WAV)'}</span>
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      const res = await saveCustomNotificationAudio(file);
                      if (res.ok) {
                        setSoundUploadError(null);
                        setCustomAudioName(res.name);
                        setSoundPresetState('custom');
                        if (!soundEnabled) onToggleSound();
                        playNotificationChime('warn', { force: true });
                      } else {
                        setSoundUploadError('error' in res ? res.error : 'Nie udało się zapisać pliku audio.');
                      }
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>

                {customAudioName && (
                  <div className="flex items-center gap-1">
                    {soundPreset !== 'custom' && (
                      <button
                        type="button"
                        onClick={() => {
                          setNotificationSoundPreset('custom');
                          setSoundPresetState('custom');
                          if (!soundEnabled) onToggleSound();
                          playNotificationChime('warn', { force: true });
                        }}
                        className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-bold text-[var(--accent)]"
                      >
                        Użyj własnego
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        clearCustomNotificationAudio();
                        setCustomAudioName(null);
                        setSoundPresetState('chime');
                        setSoundUploadError(null);
                      }}
                      className="rounded-md p-1 text-[var(--text-muted)] hover:text-red-500"
                      title="Usuń własny dźwięk"
                      aria-label="Usuń własny dźwięk"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
              {soundUploadError && <div className="mt-1 text-xs text-red-500">{soundUploadError}</div>}
            </div>
          )}

          {/* Filter & Quick Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2">
            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-0.5 text-xs">
              {(
                [
                  { id: 'all', label: 'Wszystkie' },
                  { id: 'alerts', label: 'Ostrzeżenia' },
                  { id: 'workouts', label: 'Treningi' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-md px-2 py-1 font-semibold transition-colors whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--surface-solid)]"
                  title="Oznacz wszystkie jako przeczytane"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Przeczytane
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAll}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--surface-solid)] hover:text-red-500"
                  title="Wyczyść powiadomienia"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* List */}
          <div className="thin-scroll flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto">
            {visibleItems.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                Brak powiadomień w tej kategorii. Tutaj pojawią się alerty pogodowe, importy treningów i zdarzenia w aplikacji.
              </div>
            ) : (
              visibleItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onMarkRead(item.id);
                    if (item.targetTab) {
                      onNavigateTab(item.targetTab);
                    }
                    setOpen(false);
                  }}
                  className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-muted)] ${
                    item.read ? 'opacity-80' : 'bg-[var(--accent-soft)]/35'
                  }`}
                >
                  <div className="mt-0.5">{categoryIcon(item.category, item.severity)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold text-[var(--text-primary)]">{item.title}</span>
                      {!item.read && <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]" />}
                    </div>
                    <p className="mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">{item.message}</p>
                    <div className="font-mono-num mt-1 text-xs text-[var(--text-muted)]">
                      {formatRelTime(item.createdAt)}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
