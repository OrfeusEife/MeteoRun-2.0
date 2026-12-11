import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, FileUp, Loader2, Upload, X } from 'lucide-react';
import type { ParsedActivityCandidate, RunType, RunnerRun, RunnerShoe } from '../types/meteo';
import { type FileParseFailure, findMatchingRun, parseActivityFiles } from '../utils/activityParser';
import { secondsToTimeString } from '../utils/runnerMath';

export interface ActivityTelemetryUpdate {
  existingRunId: string;
  data: Partial<Omit<RunnerRun, 'id'>>;
}

interface ActivityImportModalProps {
  open: boolean;
  runs: RunnerRun[];
  shoes: RunnerShoe[];
  onClose: () => void;
  onImport: (newRuns: Omit<RunnerRun, 'id'>[], updates?: ActivityTelemetryUpdate[]) => void;
  onNotify: (msg: string) => void;
}

interface ReviewItem {
  candidate: ParsedActivityCandidate;
  selected: boolean;
  type: RunType;
  title: string;
  enrichRunId?: string;
}

function candidateHasTelemetry(c: ParsedActivityCandidate): boolean {
  return Boolean(c.splits?.length || c.trackPoints?.length || c.hrSamples?.length);
}

function runHasTelemetry(r: RunnerRun | undefined): boolean {
  if (!r) return false;
  return Boolean(r.splits?.length || r.trackPoints?.length || r.hrSamples?.length);
}

export function ActivityImportModal({
  open,
  runs,
  shoes,
  onClose,
  onImport,
  onNotify,
}: ActivityImportModalProps) {
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [failures, setFailures] = useState<FileParseFailure[]>([]);
  const [defaultShoeId, setDefaultShoeId] = useState('');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setItems([]);
      setFailures([]);
      setDragging(false);
      setParsing(false);
      setDefaultShoeId('');
      setSkipDuplicates(true);
    }
  }, [open]);

  if (!open) return null;

  const processFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList || []);
    if (arr.length === 0) return;

    setParsing(true);
    try {
      const res = await parseActivityFiles(arr, runs);
      setFailures(res.failures);
      setItems(
        res.candidates.map((c) => {
          const matched = findMatchingRun(c, runs);
          const canEnrich = Boolean(matched && !runHasTelemetry(matched) && candidateHasTelemetry(c));
          return {
            candidate: c,
            selected: c.isRunningSport && (canEnrich || !skipDuplicates || !c.isDuplicate),
            type: matched?.type || c.type,
            title: matched?.title || c.title || '',
            enrichRunId: canEnrich ? matched?.id : undefined,
          };
        })
      );
      if (res.candidates.length === 0 && res.failures.length > 0) {
        onNotify(res.failures[0].error);
      }
    } finally {
      setParsing(false);
    }
  };

  const handleToggleSkipDuplicates = (nextSkip: boolean) => {
    setSkipDuplicates(nextSkip);
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        selected:
          it.enrichRunId
            ? it.candidate.isRunningSport
            : nextSkip && it.candidate.isDuplicate
            ? false
            : it.candidate.isRunningSport
            ? true
            : it.selected,
      }))
    );
  };

  const selectedItems = items.filter((it) => it.selected);
  const dupCount = items.filter((it) => it.candidate.isDuplicate && !it.enrichRunId).length;
  const enrichCount = items.filter((it) => Boolean(it.enrichRunId)).length;
  const nonRunCount = items.filter((it) => !it.candidate.isRunningSport).length;

  const activeShoes = shoes.filter((s) => !s.retired);
  const retiredShoes = shoes.filter((s) => s.retired);

  const handleConfirmImport = () => {
    if (selectedItems.length === 0) {
      onNotify('Zaznacz co najmniej jedną aktywność do zaimportowania.');
      return;
    }

    const newRuns: Omit<RunnerRun, 'id'>[] = [];
    const updates: ActivityTelemetryUpdate[] = [];

    for (const { candidate, type, title, enrichRunId } of selectedItems) {
      const resolvedTitle = title.trim() || candidate.title;
      const telemetryFields = {
        splits: candidate.splits,
        trackPoints: candidate.trackPoints,
        hrSamples: candidate.hrSamples,
      };

      if (enrichRunId) {
        updates.push({
          existingRunId: enrichRunId,
          data: {
            title: resolvedTitle,
            avgHr: candidate.avgHr,
            maxHr: candidate.maxHr,
            elevGainM: candidate.elevGainM,
            avgCadence: candidate.avgCadence,
            calories: candidate.calories,
            source: candidate.source,
            importHash: candidate.importHash,
            ...telemetryFields,
          },
        });
      } else {
        newRuns.push({
          km: candidate.km,
          timeStr: candidate.timeStr,
          sec: candidate.sec,
          paceSec: candidate.paceSec,
          date: candidate.date,
          type,
          shoeId: defaultShoeId,
          title: resolvedTitle,
          avgHr: candidate.avgHr,
          maxHr: candidate.maxHr,
          elevGainM: candidate.elevGainM,
          avgCadence: candidate.avgCadence,
          calories: candidate.calories,
          source: candidate.source,
          importHash: candidate.importHash,
          ...telemetryFields,
        });
      }
    }

    onImport(newRuns, updates);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Importuj aktywności z plików"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-5 text-[var(--text-primary)] shadow-xl">
        {/* Header */}
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)]">Importuj aktywności z plików</h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Garmin Connect, Strava, Suunto — obsługiwane formaty: GPX, TCX, FIT oraz CSV. Przetwarzanie odbywa się
              lokalnie w przeglądarce.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij okno importu"
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files) void processFiles(e.dataTransfer.files);
          }}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors ${
            dragging
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
              : 'border-[var(--border-strong)] bg-[var(--surface-muted)]'
          }`}
        >
          {parsing ? (
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--accent)]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Odczytywanie plików aktywności...
            </div>
          ) : (
            <>
              <Upload className="mb-2 h-6 w-6 text-[var(--accent)]" />
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                Upuść pliki .GPX, .TCX, .FIT lub .CSV tutaj
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Możesz wybrać jeden trening lub wiele plików naraz (np. eksport historii ze Stravy lub Garmina)
              </p>
              <label className="relative mt-3 inline-flex cursor-pointer items-center gap-1.5 overflow-hidden rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] whitespace-nowrap active:scale-[0.98]">
                <FileUp className="h-3.5 w-3.5" />
                <span>Wybierz pliki z dysku</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  onChange={(e) => {
                    if (e.target.files) void processFiles(e.target.files);
                    e.target.value = '';
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </label>
              <p className="mt-2 max-w-md text-xs leading-snug text-[var(--text-muted)]">
                Na zainstalowanej aplikacji (PWA): jeśli system nie otwiera folderu z plikami .FIT/.GPX, nadaj
                przeglądarce / aplikacji uprawnienie do <strong>Plików i multimediów</strong> w ustawieniach telefonu.
              </p>
            </>
          )}
        </div>

        {/* Parse errors */}
        {failures.length > 0 && (
          <div className="mt-3 rounded-xl border border-red-500/30 bg-red-500/8 p-3 text-xs">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-red-600 dark:text-red-400">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              Błąd odczytu ({failures.length})
            </div>
            <ul className="space-y-0.5 text-[var(--text-secondary)]">
              {failures.map((f, i) => (
                <li key={`${f.fileName}_${i}`} className="truncate">
                  <strong className="text-[var(--text-primary)]">{f.fileName}:</strong> {f.error}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Parsed Review List */}
        {items.length > 0 && (
          <div className="mt-4 flex min-h-0 flex-1 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)]">
                <span>
                  Rozpoznano: <strong className="font-mono-num text-[var(--text-primary)]">{items.length}</strong>
                </span>
                {enrichCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      Do uzupełnienia (HR/mapa): <strong className="font-mono-num">{enrichCount}</strong>
                    </span>
                  </>
                )}
                {dupCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-600 dark:text-amber-400">
                      Duplikaty: <strong className="font-mono-num">{dupCount}</strong>
                    </span>
                  </>
                )}
                {nonRunCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--text-muted)]">
                      Inne sporty (odznaczone): <strong className="font-mono-num">{nonRunCount}</strong>
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {dupCount > 0 && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => handleToggleSkipDuplicates(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    Pomiń duplikaty
                  </label>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) =>
                      prev.map((it) => ({
                        ...it,
                        selected: selectedItems.length < items.length,
                      }))
                    )
                  }
                  className="font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                >
                  {selectedItems.length < items.length ? 'Zaznacz wszystkie' : 'Odznacz wszystkie'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">
                Przypisz buty do importowanych treningów (opcjonalnie):
              </label>
              <select
                value={defaultShoeId}
                onChange={(e) => setDefaultShoeId(e.target.value)}
                className="min-w-[200px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="">-- Bez przypisanych butów --</option>
                {activeShoes.length > 0 && (
                  <optgroup label="W rotacji">
                    {activeShoes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {retiredShoes.length > 0 && (
                  <optgroup label="Wycofane">
                    {retiredShoes.map((s) => (
                      <option key={s.id} value={s.id}>
                        [Wycofane] {s.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div className="thin-scroll flex max-h-[38vh] flex-col gap-1.5 overflow-y-auto pr-1">
              {items.map((it, idx) => {
                const c = it.candidate;
                const paceStr = c.paceSec > 0 ? `${secondsToTimeString(c.paceSec)}/km` : '--:--/km';

                return (
                  <div
                    key={c.tempId}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors sm:flex-nowrap ${
                      it.selected
                        ? 'border-[var(--border-strong)] bg-[var(--surface-muted)]'
                        : 'border-[var(--border-subtle)] bg-transparent opacity-65'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={it.selected}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((row, rIdx) => (rIdx === idx ? { ...row, selected: e.target.checked } : row))
                          )
                        }
                        aria-label={`Zaznacz ${it.title || c.title}`}
                        className="mt-2 cursor-pointer accent-[var(--accent)]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="text"
                            value={it.title}
                            onChange={(e) =>
                              setItems((prev) =>
                                prev.map((row, rIdx) => (rIdx === idx ? { ...row, title: e.target.value } : row))
                              )
                            }
                            placeholder="Nazwa biegu (np. Rozbieganie, Long Run)"
                            aria-label="Nazwa biegu"
                            className="min-w-[160px] flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2 py-1 text-xs font-semibold text-[var(--text-primary)] placeholder:font-normal placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                          />
                          {it.enrichRunId ? (
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                              · Uzupełni międzyczasy / HR / mapę
                            </span>
                          ) : (
                            c.isDuplicate && (
                              <span className="font-semibold text-amber-600 dark:text-amber-400">· Już istnieje</span>
                            )
                          )}
                          {!c.isRunningSport && c.sportRaw && (
                            <span className="text-[var(--text-muted)]">· Sport: {c.sportRaw}</span>
                          )}
                        </div>
                        <div className="font-mono-num mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                          <span>{c.date}</span>
                          <span aria-hidden="true">·</span>
                          <strong className="text-[var(--text-primary)]">{c.km.toFixed(2)} km</strong>
                          <span aria-hidden="true">·</span>
                          <span>{c.timeStr}</span>
                          <span aria-hidden="true">·</span>
                          <span>{paceStr}</span>
                          {c.avgHr && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>♥ {c.avgHr} bpm</span>
                            </>
                          )}
                          {c.elevGainM !== undefined && c.elevGainM > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>↗ +{c.elevGainM} m</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="uppercase text-[var(--text-muted)]">{c.source}</span>
                        </div>
                      </div>
                    </div>

                    <select
                      value={it.type}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, rIdx) => (rIdx === idx ? { ...row, type: e.target.value as RunType } : row))
                        )
                      }
                      aria-label={`Typ biegu dla ${c.title}`}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2 py-1 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    >
                      <option value="easy">Easy</option>
                      <option value="tempo">Tempo</option>
                      <option value="race">Start</option>
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="mt-4 flex items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          >
            Anuluj
          </button>
          <button
            type="button"
            disabled={selectedItems.length === 0}
            onClick={handleConfirmImport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            Importuj zaznaczone ({selectedItems.length})
          </button>
        </div>
      </div>
    </div>
  );
}
