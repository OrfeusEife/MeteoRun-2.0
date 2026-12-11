# MeteoRun 2.0

Prognoza pogody i centrum treningowe dla biegaczy (PWA): indeks warunków, korekta tempa,
kilometraż, kalendarz startów, zużycie butów, import aktywności (FIT/GPX), ostrzeżenia IMGW/RSO.

## Uruchomienie lokalnie

```bash
bun install        # lub npm install
bun run dev        # http://localhost:3000
```

## Architektura

Aplikacja nie zawiera kluczy API. Zapytania do WeatherAPI oraz źródeł ostrzeżeń
(TVP RSO, IMGW) idą przez proxy na Cloudflare Workers (`/worker`):

| Endpoint | Źródło |
|---|---|
| `GET /search?q=` | WeatherAPI `search.json` |
| `GET /forecast?q=` | WeatherAPI `forecast.json` |
| `GET /rso` | TVP RSO (JSON) |
| `GET /imgw` | IMGW – ostrzeżenia meteo |

Adres proxy jest w `src/constants/weather.ts` (`WEATHER_PROXY_BASE`).
Prognoza na dni wykraczające poza plan WeatherAPI jest dopełniana z Open-Meteo (bez klucza).

Zapytanie `q=auto:ip` (lokalizacja z sieci, gdy GPS jest niedostępny) Worker zamienia na adres IP
odwiedzającego, a taka odpowiedź nie trafia do wspólnego cache'u.

## Wdrożenie proxy

```bash
cd worker
npm install
npx wrangler secret put WEATHER_API_KEY   # klucz WeatherAPI
# w wrangler.toml ustaw ALLOWED_ORIGINS (domeny, z których działa aplikacja)
npx wrangler deploy
```

Kod w `worker/` odpowiada wersji działającej na produkcji, więc `wrangler deploy` jest bezpieczne.
Origin spoza `ALLOWED_ORIGINS` dostaje odpowiedź 403.

Lokalnie: `npx wrangler dev` (klucz w `worker/.dev.vars`: `WEATHER_API_KEY=...`), a w aplikacji
`WEATHER_PROXY_BASE` w `src/constants/weather.ts` ustaw tymczasowo na `http://localhost:8787`.

## Bezpieczeństwo

Aplikacja nie zawiera żadnych kluczy API. Klucz WeatherAPI jest sekretem Cloudflare Workera
(`WEATHER_API_KEY`) i nie trafia do przeglądarki ani do repozytorium.

Wcześniejsze wersje repozytorium zawierały klucz WeatherAPI w kodzie, więc pozostał on w historii gita.
Ten klucz został unieważniony i wygenerowano nowy.
