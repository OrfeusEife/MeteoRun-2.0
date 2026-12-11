import { CloudLightning, ExternalLink, Snowflake } from 'lucide-react';
import type { SlipperyHint, StormHint } from '../utils/modelHints';

interface ModelHintsCardProps {
  storm: StormHint;
  slippery: SlipperyHint | null;
  /** True when an official IMGW/WeatherAPI storm warning exists (shown in the warnings card). */
  officialStormWarning: boolean;
  lightningMapsUrl?: string;
}

const STATE_LABEL: Record<string, string> = {
  now: 'Teraz',
  possible: 'Możliwe',
  conducive: 'Sprzyjające warunki',
  likely: 'Możliwe oblodzenie',
  none: 'Brak sygnału',
};

const chipClass = (state: string) =>
  state === 'now' || state === 'likely'
    ? 'border-amber-500/45 bg-amber-500/10 text-amber-700 dark:text-amber-300'
    : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-muted)]';

/**
 * Informational model hints for runners. Intentionally has no warning scale and no colour-coded levels:
 * official danger levels come only from IMGW (see the meteo warnings card).
 */
export function ModelHintsCard({ storm, slippery, officialStormWarning, lightningMapsUrl }: ModelHintsCardProps) {
  return (
    <div className="meteo-card panel-enter flex flex-col justify-between p-4 sm:p-5" data-testid="model-hints">
      <div className="space-y-4">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
              <CloudLightning className="h-4 w-4 text-[var(--text-muted)]" />
              Burze (prognoza modelowa)
            </h3>
            <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${chipClass(storm.state)}`}>
              {STATE_LABEL[storm.state === 'possible' ? 'possible' : storm.state]}
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">{storm.text}</p>
          {officialStormWarning && (
            <p className="mt-1.5 text-xs font-medium text-[var(--text-primary)]">
              Obowiązuje oficjalne ostrzeżenie dotyczące burz. Szczegóły w karcie ostrzeżeń meteo.
            </p>
          )}
          {lightningMapsUrl && (
            <a
              href={lightningMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              Mapa wyładowań (LightningMaps) <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>

        {slippery && (
          <div className="border-t border-[var(--border-subtle)] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                <Snowflake className="h-4 w-4 text-[var(--text-muted)]" />
                Śliska nawierzchnia (24h)
              </h3>
              <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${chipClass(slippery.state)}`}>
                {slippery.state === 'possible' ? 'Możliwy szron' : STATE_LABEL[slippery.state]}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">{slippery.text}</p>
          </div>
        )}
      </div>

      <p className="mt-4 text-xs leading-relaxed text-[var(--text-muted)]">
        Informacje z modeli prognostycznych (Open-Meteo, WeatherAPI), nie ostrzeżenia. Oficjalny stopień zagrożenia
        podaje wyłącznie IMGW.
      </p>
    </div>
  );
}
