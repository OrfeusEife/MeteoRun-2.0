import { useEffect, useState } from 'react';
import { Edit2, Trash2, X } from 'lucide-react';
import { RUN_TYPE_META } from '../constants/weather';
import type { BaseYearlyKm, RunType, RunnerRace, RunnerRun, RunnerShoe } from '../types/meteo';
import { localDateStr, parseRunDate, secondsToTimeString, timeStringToSeconds } from '../utils/runnerMath';

interface ModalFrameProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
}

function ModalFrame({ open, onClose, title, children, maxWidth = 'max-w-md' }: ModalFrameProps) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-5 text-[var(--text-primary)] shadow-xl`}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[var(--text-primary)]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij okno"
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const inputCls =
  'w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none';
const labelCls = 'mb-1 block text-xs font-semibold text-[var(--text-secondary)]';

// ═══════════ RUN MODAL ═══════════
interface RunModalProps {
  open: boolean;
  editingRun: RunnerRun | null;
  shoes: RunnerShoe[];
  runs: RunnerRun[];
  onClose: () => void;
  onSave: (run: Omit<RunnerRun, 'id'>, editId?: string) => void;
  onNotify: (msg: string) => void;
}

export function RunModal({ open, editingRun, shoes, runs, onClose, onSave, onNotify }: RunModalProps) {
  const [title, setTitle] = useState('');
  const [kmStr, setKmStr] = useState('');
  const [timeStr, setTimeStr] = useState('');
  const [type, setType] = useState<RunType>('easy');
  const [shoeId, setShoeId] = useState('');
  const [date, setDate] = useState(localDateStr(new Date()));
  const [rpe, setRpe] = useState<number | undefined>(undefined);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingRun) {
      setTitle(editingRun.title || '');
      setKmStr(String(editingRun.km));
      setTimeStr(editingRun.timeStr || secondsToTimeString(editingRun.sec));
      setType(editingRun.type || 'easy');
      setShoeId(editingRun.shoeId || '');
      setDate(editingRun.date || localDateStr(new Date()));
      setRpe(editingRun.rpe);
      setNotes(editingRun.notes || '');
    } else {
      setTitle('');
      setKmStr('');
      setTimeStr('');
      setType('easy');
      setShoeId('');
      setDate(localDateStr(new Date()));
      setRpe(undefined);
      setNotes('');
    }
  }, [open, editingRun]);

  const getShoeMileage = (s: RunnerShoe) =>
    (Number(s.initialKm) || 0) +
    runs.filter((r) => r.shoeId === s.id).reduce((acc, r) => acc + (Number(r.km) || 0), 0);

  const activeShoes = shoes.filter((s) => !s.retired);
  const retiredShoes = shoes.filter((s) => s.retired);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const km = parseFloat(kmStr.replace(',', '.').trim());
    if (isNaN(km) || km <= 0) {
      onNotify('Podaj prawidłowy dystans biegu!');
      return;
    }
    const sec = timeStringToSeconds(timeStr.trim());
    const paceSec = sec > 0 && km > 0 ? Math.round(sec / km) : 0;
    const trimmedTitle = title.trim();
    const trimmedNotes = notes.trim();
    onSave(
      {
        title: trimmedTitle || undefined,
        km: Math.round(km * 100) / 100,
        timeStr: timeStr.trim() || (sec > 0 ? secondsToTimeString(sec) : '--:--'),
        sec: sec || 0,
        paceSec,
        date: date || localDateStr(new Date()),
        type,
        shoeId,
        rpe,
        notes: trimmedNotes || undefined,
      },
      editingRun?.id
    );
    onClose();
  };

  return (
    <ModalFrame open={open} onClose={onClose} title={editingRun ? 'Edytuj bieg' : 'Dodaj ukończony bieg'}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div>
          <label className={labelCls}>Nazwa biegu (opcjonalnie)</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="np. Rozbieganie poranne, Parkrun, Long Run"
            className={inputCls}
            autoFocus
          />
        </div>
        <div>
          <label className={labelCls}>Dystans (km)</label>
          <input
            type="text"
            inputMode="decimal"
            value={kmStr}
            onChange={(e) => setKmStr(e.target.value)}
            placeholder="np. 10.5 lub 10,5"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Czas biegu</label>
          <input
            type="text"
            value={timeStr}
            onChange={(e) => setTimeStr(e.target.value)}
            placeholder="MM:SS lub GG:MM:SS"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Typ biegu</label>
          <select value={type} onChange={(e) => setType(e.target.value as RunType)} className={inputCls}>
            <option value="easy">Spokojny (Easy)</option>
            <option value="tempo">Tempowy / Progowy</option>
            <option value="race">Start / Test na maksa</option>
          </select>
        </div>
        <div>
          <label className={labelCls}>Użyte buty</label>
          <select value={shoeId} onChange={(e) => setShoeId(e.target.value)} className={inputCls}>
            <option value="">-- Bez przypisanych butów --</option>
            {activeShoes.length > 0 && (
              <optgroup label="W rotacji (aktywne)">
                {activeShoes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({getShoeMileage(s).toFixed(1)} / {s.maxKm} km)
                  </option>
                ))}
              </optgroup>
            )}
            {retiredShoes.length > 0 && (
              <optgroup label="Wycofane / Emerytura">
                {retiredShoes.map((s) => (
                  <option key={s.id} value={s.id}>
                    [Wycofane] {s.name} ({getShoeMileage(s).toFixed(1)} km)
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
        <div>
          <label className={labelCls}>Data treningu</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">Odczuwany wysiłek — RPE (1–10)</label>
            <span className="font-mono-num text-xs text-[var(--text-muted)]">
              {rpe ? (rpe <= 3 ? 'Lekki' : rpe <= 6 ? 'Umiarkowany' : rpe <= 8 ? 'Ciężki' : 'Maksymalny') : 'Opcjonalnie'}
            </span>
          </div>
          <div className="grid grid-cols-11 gap-1">
            <button
              type="button"
              onClick={() => setRpe(undefined)}
              className={`rounded-md border py-1 text-xs font-semibold transition-colors ${
                rpe === undefined
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
              title="Brak oceny RPE"
            >
              —
            </button>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setRpe(val)}
                className={`font-mono-num rounded-md border py-1 text-xs font-bold transition-colors ${
                  rpe === val
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                }`}
              >
                {val}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className={labelCls}>Notatka po biegu (opcjonalnie)</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Samopoczucie, nawierzchnia, pogoda, żel..."
            className={`${inputCls} resize-y`}
          />
        </div>

        <div className="mt-2 flex gap-2.5">
          <button
            type="submit"
            className="flex-1 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
          >
            Zapisz bieg
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)]"
          >
            Anuluj
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

// ═══════════ SHOE MODAL ═══════════
interface ShoeModalProps {
  open: boolean;
  editingShoe: RunnerShoe | null;
  onClose: () => void;
  onSave: (shoe: Omit<RunnerShoe, 'id'>, editId?: string) => void;
  onNotify: (msg: string) => void;
}

export function ShoeModal({ open, editingShoe, onClose, onSave, onNotify }: ShoeModalProps) {
  const [name, setName] = useState('');
  const [surface, setSurface] = useState('Asfalt');
  const [retired, setRetired] = useState(false);
  const [maxKm, setMaxKm] = useState('800');
  const [initialKm, setInitialKm] = useState('0');

  useEffect(() => {
    if (!open) return;
    if (editingShoe) {
      setName(editingShoe.name);
      setSurface(editingShoe.surface || 'Asfalt');
      setRetired(!!editingShoe.retired);
      setMaxKm(String(editingShoe.maxKm || 800));
      setInitialKm(String(editingShoe.initialKm || 0));
    } else {
      setName('');
      setSurface('Asfalt');
      setRetired(false);
      setMaxKm('800');
      setInitialKm('0');
    }
  }, [open, editingShoe]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onNotify('Podaj nazwę lub model buta!');
      return;
    }
    onSave(
      {
        name: name.trim(),
        surface,
        retired,
        maxKm: parseFloat(maxKm) || 800,
        initialKm: parseFloat(initialKm) || 0,
      },
      editingShoe?.id
    );
    onClose();
  };

  return (
    <ModalFrame open={open} onClose={onClose} title={editingShoe ? 'Edytuj parę butów' : 'Dodaj parę butów'}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div>
          <label className={labelCls}>Model / Nazwa buta</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="np. Nike Pegasus 40"
            className={inputCls}
            autoFocus
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Przeznaczenie</label>
            <select value={surface} onChange={(e) => setSurface(e.target.value)} className={inputCls}>
              <option value="Asfalt">Asfalt / Szosa</option>
              <option value="Trail">Trail / Teren</option>
              <option value="Mieszane">Mieszane / Uniwersalne</option>
              <option value="Startowe">Startowe / Karbon</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Status</label>
            <select
              value={retired ? 'retired' : 'active'}
              onChange={(e) => setRetired(e.target.value === 'retired')}
              className={inputCls}
            >
              <option value="active">W rotacji (aktywne)</option>
              <option value="retired">Wycofane (emerytura)</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Limit żywotności (km)</label>
            <input
              type="number"
              min="100"
              max="2500"
              value={maxKm}
              onChange={(e) => setMaxKm(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Przebieg pocz. (km)</label>
            <input
              type="number"
              min="0"
              step="0.5"
              value={initialKm}
              onChange={(e) => setInitialKm(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          Przebieg początkowy to kilometry pokonane w tych butach przed dodaniem ich do MeteoRun.
        </p>

        <div className="mt-1 flex gap-2.5">
          <button
            type="submit"
            className="flex-1 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
          >
            Zapisz buty
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)]"
          >
            Anuluj
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

// ═══════════ RACE MODAL ═══════════
interface RaceModalProps {
  open: boolean;
  editingRace: RunnerRace | null;
  onClose: () => void;
  onSave: (race: Omit<RunnerRace, 'id'>, editId?: string) => void;
  onNotify: (msg: string) => void;
}

export function RaceModal({ open, editingRace, onClose, onSave, onNotify }: RaceModalProps) {
  const [name, setName] = useState('');
  const [preset, setPreset] = useState('10');
  const [customKm, setCustomKm] = useState('10');
  const [type, setType] = useState('asfalt');
  const [paid, setPaid] = useState(true);
  const [date, setDate] = useState(localDateStr(new Date()));
  const [target, setTarget] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingRace) {
      setName(editingRace.name);
      const presets = ['5', '10', '21.097', '42.195'];
      if (presets.includes(String(editingRace.distKm))) {
        setPreset(String(editingRace.distKm));
        setCustomKm(String(editingRace.distKm));
      } else {
        setPreset('custom');
        setCustomKm(String(editingRace.distKm));
      }
      setType(editingRace.type || 'asfalt');
      setPaid(!!editingRace.paid);
      setDate(editingRace.date || localDateStr(new Date()));
      setTarget(editingRace.target || '');
    } else {
      setName('');
      setPreset('10');
      setCustomKm('10');
      setType('asfalt');
      setPaid(true);
      setDate(localDateStr(new Date()));
      setTarget('');
    }
  }, [open, editingRace]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onNotify('Podaj nazwę zawodów!');
      return;
    }
    const distKm = parseFloat(preset === 'custom' ? customKm : preset) || 5;
    onSave(
      {
        name: name.trim(),
        distKm,
        type,
        paid,
        date: date || localDateStr(new Date()),
        target: target.trim(),
      },
      editingRace?.id
    );
    onClose();
  };

  return (
    <ModalFrame open={open} onClose={onClose} title={editingRace ? 'Edytuj zawody' : 'Zaplanuj start w zawodach'}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div>
          <label className={labelCls}>Nazwa imprezy / biegu</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="np. Półmaraton Warszawski"
            className={inputCls}
            autoFocus
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Dystans</label>
            <select
              value={preset}
              onChange={(e) => {
                setPreset(e.target.value);
                if (e.target.value !== 'custom') setCustomKm(e.target.value);
              }}
              className={inputCls}
            >
              <option value="5">5 km</option>
              <option value="10">10 km</option>
              <option value="21.097">Półmaraton (21.1 km)</option>
              <option value="42.195">Maraton (42.2 km)</option>
              <option value="custom">Inny dystans...</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Wpisz km</label>
            <input
              type="number"
              step="0.1"
              min="0.1"
              disabled={preset !== 'custom'}
              value={customKm}
              onChange={(e) => setCustomKm(e.target.value)}
              className={`${inputCls} disabled:opacity-60`}
            />
          </div>
          <div>
            <label className={labelCls}>Typ trasy</label>
            <select value={type} onChange={(e) => setType(e.target.value)} className={inputCls}>
              <option value="asfalt">Asfalt / Szosa</option>
              <option value="trail">Trail / Teren</option>
              <option value="mieszany">Trasa mieszana</option>
              <option value="bieznia">Bieżnia LA</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Status opłaty</label>
            <select
              value={paid ? 'paid' : 'unpaid'}
              onChange={(e) => setPaid(e.target.value === 'paid')}
              className={inputCls}
            >
              <option value="paid">Opłacony</option>
              <option value="unpaid">Do opłacenia</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Data startu</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Cel czasowy (opcjonalnie)</label>
            <input
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="np. sub 45:00"
              className={inputCls}
            />
          </div>
        </div>

        <div className="mt-2 flex gap-2.5">
          <button
            type="submit"
            className="flex-1 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
          >
            Zapisz zawody
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)]"
          >
            Anuluj
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

// ═══════════ HISTORY MODAL ═══════════
interface HistoryModalProps {
  open: boolean;
  runs: RunnerRun[];
  shoes: RunnerShoe[];
  onClose: () => void;
  onEditRun: (run: RunnerRun) => void;
  onRequestDeleteRun: (id: string) => void;
}

export function HistoryModal({
  open,
  runs,
  shoes,
  onClose,
  onEditRun,
  onRequestDeleteRun,
}: HistoryModalProps) {
  return (
    <ModalFrame open={open} onClose={onClose} title="Historia Twoich Biegów" maxWidth="max-w-lg">
      {runs.length === 0 ? (
        <div className="py-8 text-center text-sm text-[var(--text-muted)]">Brak zapisanych biegów.</div>
      ) : (
        <div className="thin-scroll flex max-h-[60vh] flex-col gap-2 overflow-y-auto pr-1">
          {runs.map((r) => {
            const km = (Number(r.km) || 0).toFixed(2);
            const pace = r.paceSec > 0 ? `${secondsToTimeString(r.paceSec)}/km` : '';
            const meta = RUN_TYPE_META[r.type] || RUN_TYPE_META.easy;
            const shoe = shoes.find((s) => s.id === r.shoeId);

            return (
              <div
                key={r.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`inline-block h-2 w-2 rounded-full ${meta.dotClass}`} title={meta.label} />
                    <strong className="font-mono-num text-[var(--text-primary)]">{km} km</strong>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num text-[var(--text-secondary)]">{r.timeStr || '--:--'}</span>
                    {pace && <span className="font-mono-num text-xs text-[var(--text-muted)]">({pace})</span>}
                    {r.title && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate text-xs font-medium text-[var(--text-secondary)]">{r.title}</span>
                      </>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <span className="font-mono-num">{r.date || 'Brak daty'}</span>
                    <span>· {meta.label}</span>
                    {r.avgHr && <span className="font-mono-num">· ♥ {r.avgHr} bpm</span>}
                    {r.elevGainM !== undefined && r.elevGainM > 0 && (
                      <span className="font-mono-num">· ↗ +{r.elevGainM} m</span>
                    )}
                    {r.avgCadence && <span className="font-mono-num">· {r.avgCadence} spm</span>}
                    {r.rpe && <span className="font-mono-num font-semibold text-[var(--accent)]">· RPE {r.rpe}/10</span>}
                    {shoe && <span>· {shoe.name}</span>}
                    {r.source && r.source !== 'manual' && (
                      <span className="uppercase">· {r.source}</span>
                    )}
                  </div>
                  {r.notes && (
                    <p className="mt-1 line-clamp-2 text-xs italic text-[var(--text-secondary)]">{r.notes}</p>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onEditRun(r)}
                    aria-label="Edytuj bieg"
                    className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-solid)] hover:text-[var(--text-primary)]"
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteRun(r.id)}
                    aria-label="Usuń bieg"
                    className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </ModalFrame>
  );
}

// ═══════════ BASE KM MODAL ═══════════
interface BaseKmModalProps {
  open: boolean;
  baseYearlyKm: BaseYearlyKm;
  runs: RunnerRun[];
  onClose: () => void;
  onSave: (year: number, value: number) => void;
  onNotify: (msg: string) => void;
}

export function BaseKmModal({ open, baseYearlyKm, runs, onClose, onSave, onNotify }: BaseKmModalProps) {
  const cy = new Date().getFullYear();
  const [yearStr, setYearStr] = useState(String(cy));
  const [valStr, setValStr] = useState(String(baseYearlyKm[cy] || 0));

  useEffect(() => {
    if (!open) return;
    const curr = new Date().getFullYear();
    setYearStr(String(curr));
    setValStr(String(baseYearlyKm[curr] || 0));
  }, [open, baseYearlyKm]);

  const parsedYear = parseInt(yearStr, 10);
  const parsedVal = parseFloat(valStr.replace(',', '.')) || 0;
  const runsKm = !isNaN(parsedYear)
    ? runs
        .filter((r) => {
          const d = parseRunDate(r.date);
          return d && d.getFullYear() === parsedYear;
        })
        .reduce((acc, r) => acc + (Number(r.km) || 0), 0)
    : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isNaN(parsedYear) || parsedYear < 2000 || parsedYear > 2100) {
      onNotify('Podaj prawidłowy rok (2000–2100)!');
      return;
    }
    if (parsedVal < 0) {
      onNotify('Kilometraż nie może być ujemny!');
      return;
    }
    onSave(parsedYear, parsedVal);
    onClose();
  };

  return (
    <ModalFrame open={open} onClose={onClose} title="Startowy kilometraż roku">
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          Dodaj kilometry przebiegnięte w tym roku przed rozpoczęciem korzystania z aplikacji — zostaną doliczone do
          rocznego kilometrażu. Wpisz 0, aby wyczyścić wartość.
        </p>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Rok</label>
            <input
              type="number"
              min="2000"
              max="2100"
              value={yearStr}
              onChange={(e) => {
                setYearStr(e.target.value);
                const y = parseInt(e.target.value, 10);
                if (!isNaN(y) && baseYearlyKm[y] !== undefined) {
                  setValStr(String(baseYearlyKm[y]));
                }
              }}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Bazowy kilometraż (km)</label>
            <input
              type="number"
              min="0"
              step="0.1"
              value={valStr}
              onChange={(e) => setValStr(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
          {isNaN(parsedYear) ? (
            'Podaj prawidłowy rok.'
          ) : (
            <>
              <div>
                Biegi w aplikacji ({parsedYear}):{' '}
                <strong className="font-mono-num text-[var(--text-primary)]">{runsKm.toFixed(1)} km</strong>
              </div>
              <div>
                Bazowy kilometraż:{' '}
                <strong className="font-mono-num text-[var(--text-primary)]">{parsedVal.toFixed(1)} km</strong>
              </div>
              <div className="mt-1 border-t border-[var(--border-subtle)] pt-1 font-semibold text-[var(--accent)]">
                Razem rok {parsedYear}:{' '}
                <span className="font-mono-num">{(runsKm + parsedVal).toFixed(1)} km</span>
              </div>
            </>
          )}
        </div>

        <div className="mt-1 flex gap-2.5">
          <button
            type="submit"
            className="flex-1 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
          >
            Zapisz
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)]"
          >
            Anuluj
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

// ═══════════ CONFIRM MODAL ═══════════
interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Potwierdź',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  return (
    <ModalFrame open={open} onClose={onCancel} title={title} maxWidth="max-w-sm">
      <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--text-secondary)]">{message}</p>
      <div className="mt-5 flex gap-2.5">
        <button
          type="button"
          onClick={onConfirm}
          className={`flex-1 rounded-lg px-4 py-2 text-sm font-semibold text-white ${
            destructive ? 'bg-red-600 hover:bg-red-700' : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)]'
          }`}
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)]"
        >
          Anuluj
        </button>
      </div>
    </ModalFrame>
  );
}
