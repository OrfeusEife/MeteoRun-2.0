/**
 * Informational hints derived from forecast models (Open-Meteo, WeatherAPI).
 * These are NOT warnings and deliberately have no 0-3 scale: the only official degree of danger
 * comes from IMGW communiqués, which are shown in the meteo warnings card.
 */

export type StormHintState = 'now' | 'possible' | 'conducive' | 'none';

export interface StormHint {
  state: StormHintState;
  text: string;
}

export function buildStormHint(input: {
  isNow: boolean;
  possible24h: boolean;
  conducive: boolean;
  nextWindowLabel: string | null;
}): StormHint {
  if (input.isNow) {
    return {
      state: 'now',
      text: 'Modele pokazują burzę lub wyładowania w okolicy teraz. Unikaj biegania w otwartym terenie i przy wysokich obiektach.',
    };
  }
  if (input.possible24h) {
    return {
      state: 'possible',
      text: `Modele wskazują możliwość burz w ciągu najbliższych 24 godzin${
        input.nextWindowLabel ? ` (najbliższe okno ok. ${input.nextWindowLabel})` : ''
      }. Zaplanuj bieg poza tym oknem.`,
    };
  }
  if (input.conducive) {
    return {
      state: 'conducive',
      text: 'Atmosfera sprzyja rozwojowi burz, ale modele nie pokazują wyładowań w najbliższych 24 godzinach.',
    };
  }
  return { state: 'none', text: 'Brak sygnału burzowego w prognozach modelowych na najbliższe 24 godziny.' };
}

export type SlipperyHintState = 'likely' | 'possible' | 'none';

export interface SlipperyHint {
  state: SlipperyHintState;
  text: string;
}

const fmtTemp = (t: number) => `${t.toFixed(1).replace('.', ',')} °C`;

export function buildSlipperyHint(input: { minTemp24h: number | null; hasWetFreeze: boolean }): SlipperyHint | null {
  const { minTemp24h: min, hasWetFreeze } = input;
  if (min === null || !Number.isFinite(min)) return null;
  if (min <= 0.5 && hasWetFreeze) {
    return {
      state: 'likely',
      text: `Temperatura spadnie do ${fmtTemp(min)} przy wilgotnej nawierzchni: możliwe oblodzenie chodników i mostów. Skróć krok i wybierz buty z dobrą przyczepnością.`,
    };
  }
  if (min <= 2) {
    return {
      state: 'possible',
      text: `Temperatura spadnie do ${fmtTemp(min)}: lokalnie możliwy szron i śliskie miejsca, zwłaszcza rano i po zmroku.`,
    };
  }
  return { state: 'none', text: `Brak ryzyka oblodzenia w prognozie na 24 godziny (minimum ${fmtTemp(min)}).` };
}
