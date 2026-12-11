import type { AppNotification } from '../types/meteo';

export type NotificationSoundPreset = 'chime' | 'radar' | 'bell' | 'alert' | 'soft' | 'custom';

export interface NotificationSoundOption {
  id: Exclude<NotificationSoundPreset, 'custom'>;
  label: string;
  desc: string;
}

export const NOTIFICATION_SOUND_OPTIONS: NotificationSoundOption[] = [
  { id: 'chime', label: 'Dzwonek', desc: 'Klasyczny akord' },
  { id: 'radar', label: 'Radar meteo', desc: 'Podwójny impuls' },
  { id: 'bell', label: 'Gong', desc: 'Czysty ton dzwonu' },
  { id: 'alert', label: 'Alarm', desc: 'Wyraźny sygnał' },
  { id: 'soft', label: 'Subtelny', desc: 'Cichy miękki ton' },
];

const SOUND_PREF_KEY = 'meteoNotifySound';
const SOUND_PRESET_KEY = 'meteoNotifySoundPreset';
const CUSTOM_AUDIO_KEY = 'meteoNotifyCustomAudio';
const MAX_CUSTOM_AUDIO_BYTES = 500 * 1024;

interface StoredCustomAudio {
  name: string;
  dataUrl: string;
}

let sharedAudioCtx: AudioContext | null = null;
let lastChimeAt = 0;
let pendingAlertSeverity: AppNotification['severity'] | null = null;
let pendingAlertAt = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    try {
      sharedAudioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

export function isNotificationSoundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_PREF_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function getNotificationSoundPreset(): NotificationSoundPreset {
  try {
    const raw = localStorage.getItem(SOUND_PRESET_KEY);
    if (
      raw === 'chime' ||
      raw === 'radar' ||
      raw === 'bell' ||
      raw === 'alert' ||
      raw === 'soft' ||
      raw === 'custom'
    ) {
      if (raw === 'custom' && !getCustomNotificationAudio()) return 'chime';
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'chime';
}

export function setNotificationSoundPreset(preset: NotificationSoundPreset): void {
  try {
    localStorage.setItem(SOUND_PRESET_KEY, preset);
  } catch {
    // ignore storage errors
  }
}

export function getCustomNotificationAudio(): StoredCustomAudio | null {
  try {
    const raw = localStorage.getItem(CUSTOM_AUDIO_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredCustomAudio>;
    if (typeof parsed.dataUrl === 'string' && parsed.dataUrl.startsWith('data:audio/')) {
      return {
        name: typeof parsed.name === 'string' && parsed.name ? parsed.name : 'Własny dźwięk',
        dataUrl: parsed.dataUrl,
      };
    }
  } catch {
    // ignore parse/storage errors
  }
  return null;
}

export function clearCustomNotificationAudio(): void {
  try {
    localStorage.removeItem(CUSTOM_AUDIO_KEY);
    if (localStorage.getItem(SOUND_PRESET_KEY) === 'custom') {
      localStorage.setItem(SOUND_PRESET_KEY, 'chime');
    }
  } catch {
    // ignore storage errors
  }
}

export function saveCustomNotificationAudio(
  file: File
): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  if (!file) return Promise.resolve({ ok: false, error: 'Nie wybrano pliku.' });
  if (file.size > MAX_CUSTOM_AUDIO_BYTES) {
    return Promise.resolve({
      ok: false,
      error: 'Plik audio jest za duży (maks. 500 KB — wybierz krótki dźwięk powiadomienia).',
    });
  }
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve({ ok: false, error: 'Nie udało się odczytać pliku audio.' });
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result.startsWith('data:audio/') && !result.startsWith('data:application/ogg')) {
        resolve({ ok: false, error: 'Wybierz plik dźwiękowy (MP3, WAV, OGG lub M4A).' });
        return;
      }
      try {
        localStorage.setItem(
          CUSTOM_AUDIO_KEY,
          JSON.stringify({ name: file.name || 'Własny dźwięk', dataUrl: result })
        );
        localStorage.setItem(SOUND_PRESET_KEY, 'custom');
        resolve({ ok: true, name: file.name || 'Własny dźwięk' });
      } catch {
        resolve({ ok: false, error: 'Brak miejsca w pamięci przeglądarki na zapisanie tego dźwięku.' });
      }
    };
    reader.readAsDataURL(file);
  });
}

function triggerPresetTones(
  ctx: AudioContext,
  preset: Exclude<NotificationSoundPreset, 'custom'>,
  severity: AppNotification['severity']
): void {
  try {
    const start = ctx.currentTime;
    const isUrgent = severity === 'danger' || severity === 'warn';

    if (preset === 'radar') {
      const notes = isUrgent ? [880, 1174.66, 880, 1174.66] : [698.46, 932.33];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = start + idx * 0.1;
        const dur = 0.08;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.085, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      });
      return;
    }

    if (preset === 'bell') {
      const base = isUrgent ? 783.99 : 659.25;
      [1, 2].forEach((mult, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base * mult, start);
        const peak = idx === 0 ? 0.095 : 0.032;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(peak, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.58);
      });
      return;
    }

    if (preset === 'alert') {
      const seq = isUrgent ? [987.77, 783.99, 987.77] : [783.99, 659.25];
      seq.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = start + idx * 0.13;
        const dur = 0.11;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.11, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      });
      return;
    }

    if (preset === 'soft') {
      const seq = isUrgent ? [523.25, 659.25] : [440, 554.37];
      seq.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = start + idx * 0.09;
        const dur = 0.14;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.04, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      });
      return;
    }

    // Default: 'chime'
    const tones = isUrgent
      ? [783.99, 987.77, 1174.66] // G5 -> B5 -> D6
      : severity === 'success'
      ? [659.25, 830.61, 987.77] // E5 -> G#5 -> B5
      : [587.33, 739.99, 880.0]; // D5 -> F#5 -> A5

    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const toneStart = start + idx * 0.08;
      const toneDuration = idx === tones.length - 1 ? 0.22 : 0.12;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, toneStart);

      gain.gain.setValueAtTime(0.0001, toneStart);
      gain.gain.exponentialRampToValueAtTime(0.08, toneStart + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, toneStart + toneDuration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(toneStart);
      osc.stop(toneStart + toneDuration + 0.02);
    });
  } catch {
    // ignore Web Audio errors
  }
}

function playSelectedAudio(severity: AppNotification['severity']): void {
  const preset = getNotificationSoundPreset();
  if (preset === 'custom') {
    const custom = getCustomNotificationAudio();
    if (custom && typeof Audio !== 'undefined') {
      try {
        const audio = new Audio(custom.dataUrl);
        audio.volume = 0.65;
        void audio.play().catch(() => {
          pendingAlertSeverity = severity;
          pendingAlertAt = Date.now();
        });
        return;
      } catch {
        // fallback below
      }
    }
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  const fallbackPreset: Exclude<NotificationSoundPreset, 'custom'> = preset === 'custom' ? 'chime' : preset;
  if (ctx.state === 'suspended') {
    pendingAlertSeverity = severity;
    pendingAlertAt = Date.now();
    void ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running') {
          pendingAlertSeverity = null;
          lastChimeAt = Date.now();
          triggerPresetTones(ctx, fallbackPreset, severity);
        }
      })
      .catch(() => {});
  } else {
    pendingAlertSeverity = null;
    lastChimeAt = Date.now();
    triggerPresetTones(ctx, fallbackPreset, severity);
  }
}

export function primeNotificationAudio(): void {
  const ctx = getAudioContext();
  const flushPending = () => {
    if (pendingAlertSeverity && Date.now() - pendingAlertAt < 120000 && isNotificationSoundEnabled()) {
      const sev = pendingAlertSeverity;
      pendingAlertSeverity = null;
      lastChimeAt = Date.now();
      playSelectedAudio(sev);
    }
  };

  if (ctx && ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(flushPending)
      .catch(() => {});
  } else {
    flushPending();
  }
}

export function playNotificationChime(
  severity: AppNotification['severity'] = 'info',
  options?: { force?: boolean }
): void {
  if (!options?.force && !isNotificationSoundEnabled()) return;

  const nowMs = Date.now();
  if (!options?.force && nowMs - lastChimeAt < 800) return;

  playSelectedAudio(severity);
}
